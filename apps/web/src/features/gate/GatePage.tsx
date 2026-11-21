import type { AppointmentResponse } from '@yardslot/shared';
import { useState } from 'react';
import { ApiError } from '../../api/client';
import {
  type StatusAction,
  useAppointmentAction,
  useAppointmentList,
  useGateCheckIn,
  useStaffYard,
} from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { Badge, StatusBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { SegmentedControl } from '../../components/ui/Choice';
import { Modal } from '../../components/ui/Dialog';
import { Alert, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { useToast } from '../../components/ui/toast-context';
import { useNow } from '../../hooks/useNow';
import { pl } from '../../i18n/pl';
import { formatDateLong, formatTime, todayLocal } from '../../lib/time';
import styles from './GatePage.module.scss';
import { canRemoveVehicle } from '../dispatcher/panel-state';
import { RemoveVehicleModal } from '../dispatcher/RemoveVehicleModal';
import { CHECK_IN_CODE, QrScanner } from './QrScanner';

const t = pl.gate;
const MINUTE = 60_000;
type Filter = 'waiting' | 'onYard' | 'all';

const normalize = (value: string) => value.replace(/[\s-]+/g, '').toUpperCase();

/**
 * Widok bramy (mobile-first, duże cele dotyku – praca w rękawiczkach): dzisiejsze awizacje według
 * godziny, wyszukiwarka, wjazd kodem (wpisanym lub zeskanowanym z QR), wyjazd, „nie przyjechał”.
 */
export function GatePage() {
  const yard = useStaffYard();
  const tz = yard.data?.timezone;
  const tolerance = yard.data?.rules.lateToleranceMinutes ?? 30;
  const today = todayLocal(tz);
  const now = useNow();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('waiting');
  const [search, setSearch] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [noShow, setNoShow] = useState<AppointmentResponse | null>(null);
  const [removing, setRemoving] = useState<AppointmentResponse | null>(null);

  const list = useAppointmentList({
    from: today,
    to: today,
    status: ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW'],
    sort: 'startAt',
    order: 'asc',
    page: 1,
    pageSize: 100,
  });
  const checkIn = useGateCheckIn();
  const action = useAppointmentAction();

  const items = list.data?.items ?? [];
  const counts = {
    waiting: items.filter((a) => a.status === 'CONFIRMED').length,
    onYard: items.filter((a) => a.status === 'CHECKED_IN').length,
    all: items.length,
  };
  const q = normalize(search);
  const visible = items
    .filter((a) =>
      filter === 'waiting'
        ? a.status === 'CONFIRMED'
        : filter === 'onYard'
          ? a.status === 'CHECKED_IN'
          : true,
    )
    .filter(
      (a) =>
        !q ||
        [a.truckPlate, a.trailerPlate ?? '', a.referenceNumber, a.checkInCode].some((v) =>
          normalize(v).includes(q),
        ),
    );

  const submitCode = (raw: string) => {
    const value = normalize(raw);
    if (!CHECK_IN_CODE.test(value)) {
      setCodeError(t.codeInvalid);
      return;
    }
    setCodeError(null);
    checkIn.mutate(value, {
      onSuccess: (appt) => {
        setCode('');
        toast.show({
          title: t.checkedIn(appt.truckPlate),
          description: appt.arrivedLate ? t.arrivedLate : appt.referenceNumber,
          ...(appt.arrivedLate && { tone: 'warning' as const }),
        });
      },
      onError: (error) =>
        setCodeError(error instanceof ApiError ? error.message : pl.errors.generic),
    });
  };

  const onDetected = (value: string) => {
    setScanning(false);
    setCode(value);
    submitCode(value);
  };

  const run = (appt: AppointmentResponse, kind: StatusAction, reason?: string) =>
    action.mutate(
      { id: appt.id, action: kind, ...(reason && { reason }) },
      {
        onSuccess: () => {
          setNoShow(null);
          toast.show({ title: pl.appointment.done[kind], description: appt.truckPlate });
        },
        onError: (error) => toast.show({ tone: 'danger', title: error.message }),
      },
    );

  return (
    <div className={styles.page}>
      <PageHeader title={t.title} description={formatDateLong(today)} />

      <section className={styles.codeBox} aria-labelledby="gate-code-title">
        <h2 id="gate-code-title" className={styles.codeTitle}>
          {t.codeTitle}
        </h2>
        <form
          className={styles.codeForm}
          onSubmit={(e) => {
            e.preventDefault();
            submitCode(code);
          }}
          noValidate
        >
          <Field label={t.codeLabel} error={codeError} className={styles.codeField}>
            <Input
              mono
              className={styles.codeInput}
              value={code}
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </Field>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            iconStart="check"
            loading={checkIn.isPending}
          >
            {t.checkIn}
          </Button>
          <Button size="lg" iconStart="scan" onClick={() => setScanning(true)}>
            {t.scan}
          </Button>
        </form>
      </section>

      <div className={styles.toolbar}>
        <Field label={t.search} className={styles.search}>
          <Input
            type="search"
            value={search}
            placeholder={t.searchPlaceholder}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Field>
        <SegmentedControl
          className={styles.filters}
          fullWidth
          legend={t.filter}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'waiting', label: t.filters.waiting(counts.waiting), icon: 'hourglass' },
            { value: 'onYard', label: t.filters.onYard(counts.onYard), icon: 'truck' },
            { value: 'all', label: t.filters.all(counts.all), icon: 'viewList' },
          ]}
        />
      </div>

      {list.isError && <Alert tone="danger" role="alert" title={list.error.message} />}
      {list.isPending ? (
        <div className={styles.list}>
          <Skeleton height="140px" />
          <Skeleton height="140px" />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState icon="truck" title={q ? pl.dispatcher.noResults : t.empty} />
      ) : (
        <ul className={styles.list}>
          {visible.map((a) => {
            const late =
              a.status === 'CONFIRMED' && now > Date.parse(a.startAt) + tolerance * MINUTE;
            return (
              <li
                key={a.id}
                className={styles.card}
                data-status={a.status}
                data-late={late || undefined}
              >
                <div className={styles.cardHead}>
                  <span className={styles.time}>
                    {formatTime(a.startAt, tz)}–{formatTime(a.endAt, tz)}
                  </span>
                  <StatusBadge status={a.status} />
                </div>
                <p className={styles.plate}>
                  {a.truckPlate}
                  {a.trailerPlate && <span className={styles.trailer}> / {a.trailerPlate}</span>}
                </p>
                <p className={styles.meta}>
                  <span>{a.carrierCompany?.name ?? a.companyName}</span>
                  <span>{pl.format.vehicles(a.vehicleCount)}</span>
                  <span>{pl.appointmentType[a.type]}</span>
                  <span className={styles.ref}>{a.referenceNumber}</span>
                </p>
                {(late || a.arrivedLate) && (
                  <Badge tone="warning" icon="clockX" className={styles.lateBadge}>
                    {late ? t.late : t.arrivedLate}
                  </Badge>
                )}
                <div className={styles.actions}>
                  {a.status === 'CONFIRMED' && (
                    <Button
                      variant="primary"
                      size="lg"
                      iconStart="check"
                      loading={action.isPending && action.variables.id === a.id}
                      onClick={() => run(a, 'check-in')}
                    >
                      {t.checkIn}
                    </Button>
                  )}
                  {a.status === 'CHECKED_IN' && (
                    <Button
                      variant="primary"
                      size="lg"
                      iconStart="flag"
                      loading={action.isPending && action.variables.id === a.id}
                      onClick={() => run(a, 'check-out')}
                    >
                      {t.checkOut}
                    </Button>
                  )}
                  {a.status === 'CHECKED_IN' && canRemoveVehicle(a) && (
                    <Button size="lg" iconStart="car" onClick={() => setRemoving(a)}>
                      {pl.removeVehicle.action}
                    </Button>
                  )}
                  {late && (
                    <Button size="lg" iconStart="clockX" onClick={() => setNoShow(a)}>
                      {t.noShow}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {removing && (
        <RemoveVehicleModal appointment={removing} open onClose={() => setRemoving(null)} />
      )}
      <QrScanner open={scanning} onClose={() => setScanning(false)} onDetected={onDetected} />
      <Modal
        open={noShow !== null}
        onClose={() => setNoShow(null)}
        size="sm"
        title={noShow ? t.noShowConfirm(noShow.truckPlate) : ''}
        description={t.noShowHint}
        footer={
          <>
            <Button onClick={() => setNoShow(null)}>{pl.manage.keep}</Button>
            <Button
              variant="danger"
              loading={action.isPending}
              onClick={() => noShow && run(noShow, 'no-show')}
            >
              {t.noShow}
            </Button>
          </>
        }
      />
    </div>
  );
}
