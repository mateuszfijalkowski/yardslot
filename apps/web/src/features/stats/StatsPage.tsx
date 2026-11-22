import { useSearchParams } from 'react-router';
import { useStats, useYardInfo } from '../../api/queries';
import { PageHeader } from '../../components/layout/PageHeader';
import { SegmentedControl } from '../../components/ui/Choice';
import { Alert, Card, EmptyState, Skeleton } from '../../components/ui/Feedback';
import { Field, Input } from '../../components/ui/Field';
import { pl } from '../../i18n/pl';
import { formatTime, todayLocal } from '../../lib/time';
import {
  DailyTypeChart,
  HorizontalBars,
  OccupancyHeatmap,
  PunctualityChart,
  StatTile,
} from './charts';
import { formatNumber, leadTimeLabel, presetOf, presetRange, type StatsPreset } from './stats-data';
import styles from './Stats.module.scss';

const t = pl.stats;
const PRESETS: StatsPreset[] = ['last7', 'last30', 'last90', 'next14'];

/**
 * Panel statystyk: kafelki liczb, awizacje dziennie wg typu, mapa obłożenia,
 * punktualność, top przewoźnicy, wyprzedzenie rezerwacji. Zakres w adresie (`od`, `do`) –
 * filtr w jednym wierszu nad wykresami; każdy wykres ma też tabelę danych.
 */
export function StatsPage() {
  const yard = useYardInfo();
  const tz = yard.data?.timezone;
  const today = todayLocal(tz);
  const [params, setParams] = useSearchParams();
  const fallback = presetRange('last30', today);
  const from = params.get('od') ?? fallback.from;
  const to = params.get('do') ?? fallback.to;
  const stats = useStats(from, to);
  const data = stats.data;

  const setRange = (next: { from: string; to: string }) => {
    const p = new URLSearchParams(params);
    p.set('od', next.from);
    p.set('do', next.to);
    setParams(p, { replace: true });
  };

  return (
    <div className={styles.page}>
      <PageHeader title={t.title} description={t.lead} />

      <div className={styles.filters} role="group" aria-label={t.range}>
        <SegmentedControl
          className={styles.presets}
          fullWidth
          legend={t.range}
          value={presetOf(from, to, today) ?? ''}
          onChange={(preset) => setRange(presetRange(preset as StatsPreset, today))}
          options={PRESETS.map((p) => ({ value: p, label: t.presets[p] }))}
        />
        <div className={styles.dates}>
          <Field label={t.from}>
            <Input
              type="date"
              value={from}
              max={to}
              onChange={(e) => e.target.value && setRange({ from: e.target.value, to })}
            />
          </Field>
          <Field label={t.to}>
            <Input
              type="date"
              value={to}
              min={from}
              onChange={(e) => e.target.value && setRange({ from, to: e.target.value })}
            />
          </Field>
        </div>
      </div>

      {stats.isError && <Alert tone="danger" role="alert" title={stats.error.message} />}

      {!data ? (
        stats.isPending && <Skeleton height="30rem" />
      ) : (
        <>
          <div className={styles.tiles}>
            <StatTile
              icon="calendar"
              label={t.kpi.appointments}
              value={formatNumber(data.totals.appointments)}
            />
            <StatTile
              icon="car"
              label={t.kpi.vehicles}
              value={formatNumber(data.totals.vehicles)}
            />
            <StatTile
              icon="truck"
              label={t.kpi.avgVehicles}
              value={data.totals.avgVehicles.toLocaleString('pl-PL', { maximumFractionDigits: 2 })}
            />
            <StatTile
              icon="ban"
              label={t.kpi.cancelled}
              value={formatNumber(data.totals.cancelled)}
            />
            <StatTile
              icon="xCircle"
              label={t.kpi.rejected}
              value={formatNumber(data.totals.rejected)}
            />
          </div>

          {data.totals.appointments === 0 && data.punctuality.noShow === 0 ? (
            <EmptyState icon="chart" title={t.empty} />
          ) : (
            <div className={styles.charts}>
              <Card title={t.dailyTitle} className={styles.wide}>
                <DailyTypeChart daily={data.daily} />
              </Card>
              <Card title={t.occupancyTitle} className={styles.wide}>
                <p className={styles.hint}>{t.occupancyHint}</p>
                <OccupancyHeatmap cells={data.occupancy} />
              </Card>
              <Card title={t.punctualityTitle}>
                <p className={styles.hint}>{t.punctualityHint}</p>
                <PunctualityChart data={data.punctuality} />
              </Card>
              <Card title={t.leadTimeTitle}>
                <p className={styles.hint}>{t.leadTimeHint}</p>
                <HorizontalBars
                  caption={t.leadTimeTitle}
                  labelHead={t.leadTimeTitle}
                  rows={data.leadTime.map((b) => ({
                    key: b.bucket,
                    label: leadTimeLabel(b.bucket),
                    value: b.count,
                  }))}
                />
              </Card>
              <Card title={t.topCarriersTitle} className={styles.wide}>
                <HorizontalBars
                  caption={t.topCarriersTitle}
                  labelHead={t.carrier}
                  rows={data.topCarriers.map((c) => ({
                    key: c.id,
                    label: c.name,
                    value: c.appointments,
                    detail: pl.format.vehicles(c.vehicles),
                  }))}
                />
              </Card>
            </div>
          )}
          <p className={styles.meta}>{t.generatedAt(formatTime(data.generatedAt, tz))}</p>
        </>
      )}
    </div>
  );
}
