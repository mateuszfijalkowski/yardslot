import { AppointmentStatus, OccupancyLevel } from '@yardslot/shared';
import { useMemo, useState } from 'react';
import { type CalendarView, YardCalendar } from '../components/calendar/YardCalendar';
import { Icon } from '../components/icons/Icon';
import {
  type IconSet,
  IconSetContext,
  readStoredIconSet,
  storeIconSet,
} from '../components/icons/icon-set';
import { ICON_NAMES } from '../components/icons/names';
import { Badge, OccupancyBadge, StatusBadge } from '../components/ui/Badge';
import { Button, IconButton } from '../components/ui/Button';
import { Checkbox, RadioGroup, SegmentedControl } from '../components/ui/Choice';
import { type Column, DataTable, Pagination, type SortState } from '../components/ui/DataTable';
import { Drawer, Modal } from '../components/ui/Dialog';
import { Alert, Card, EmptyState, Skeleton } from '../components/ui/Feedback';
import { Field, Input, Select, Textarea } from '../components/ui/Field';
import { Spinner } from '../components/ui/Spinner';
import { useToast } from '../components/ui/toast-context';
import { pl } from '../i18n/pl';
import tokens from '../styles/tokens/sygnal.json';
import { type ThemeMode, useTheme } from '../theme/theme';
import styles from './DevUiPage.module.scss';
import {
  SAMPLE_APPOINTMENTS,
  SAMPLE_CALENDAR,
  type SampleAppointment,
  sampleDayLevels,
} from './sample-data';

const t = pl.devUi;
const SECTION_IDS = Object.keys(t.sections) as (keyof typeof t.sections)[];

const formatTime = (d: Date) =>
  d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
const formatDate = (d: Date) =>
  d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });

/**
 * Podgląd design systemu w kierunku „Sygnał” (E2a) – do akceptacji przed budową widoków.
 * Dostępny w dev lub z VITE_ENABLE_DEV_UI.
 */
export function DevUiPage() {
  const { mode, setMode } = useTheme();
  const [iconSet, setIconSet] = useState<IconSet>(readStoredIconSet);

  const changeIconSet = (set: IconSet) => {
    storeIconSet(set);
    setIconSet(set);
  };

  return (
    <IconSetContext.Provider value={iconSet}>
      <div className={styles.page}>
        <header className={styles.header}>
          <div className={styles.brand}>
            <span className={styles.logo} aria-hidden="true">
              <Icon name="barrier" size={28} />
            </span>
            <div>
              <h1 className={styles.title}>
                {pl.app.name} · {t.title}
              </h1>
              <p className={styles.subtitle}>{t.subtitle}</p>
            </div>
          </div>
          <div className={styles.switches}>
            <SegmentedControl<ThemeMode>
              legend={pl.theme.label}
              value={mode}
              onChange={setMode}
              compactOnMobile
              options={[
                { value: 'system', label: pl.theme.system, icon: 'monitor' },
                { value: 'light', label: pl.theme.light, icon: 'sun' },
                { value: 'dark', label: pl.theme.dark, icon: 'moon' },
              ]}
            />
            <SegmentedControl<IconSet>
              legend={t.iconSet}
              value={iconSet}
              onChange={changeIconSet}
              options={[
                { value: 'lucide', label: t.iconSetLucide },
                { value: 'sygnal', label: t.iconSetSygnal },
              ]}
            />
          </div>
        </header>

        <nav className={styles.toc} aria-label={t.toc}>
          {SECTION_IDS.map((id) => (
            <a key={id} href={`#${id}`}>
              {t.sections[id]}
            </a>
          ))}
        </nav>

        <main className={styles.main}>
          <ColorsSection />
          <TypographySection />
          <IconsSection />
          <ButtonsSection />
          <FormsSection />
          <StatusesSection />
          <FeedbackSection />
          <TableSection />
          <DialogsSection />
          <StatesSection />
          <CalendarSection />
          <GateSection />
        </main>
      </div>
    </IconSetContext.Provider>
  );
}

function Section({ id, children }: { id: keyof typeof t.sections; children: React.ReactNode }) {
  return (
    <section id={id} className={styles.section} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={styles.sectionTitle}>
        {t.sections[id]}
      </h2>
      {children}
    </section>
  );
}

function ColorsSection() {
  const names = Object.keys(tokens.light);
  const kebab = (n: string) => n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
  return (
    <Section id="colors">
      <p className={styles.note}>{t.contrastNote}</p>
      <ul className={styles.swatches}>
        {names.map((name) => (
          <li key={name} className={styles.swatch}>
            <span
              className={styles.swatchColor}
              style={{ background: `var(--color-${kebab(name)})` }}
            />
            <code>--color-{kebab(name)}</code>
            <span className={styles.swatchValues}>
              {tokens.light[name as keyof typeof tokens.light]} /{' '}
              {tokens.dark[name as keyof typeof tokens.dark]}
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function TypographySection() {
  return (
    <Section id="typography">
      <div className={styles.typeScale}>
        <p className={styles.display4}>08:30 · Brama 2</p>
        <p className={styles.display3}>Kalendarz awizacji</p>
        <p className={styles.display2}>Do weryfikacji (4)</p>
        <p className={styles.bodyLg}>
          Barlow – tekst interfejsu. Zażółć gęślą jaźń: polskie znaki w każdym kroju.
        </p>
        <p>Tekst podstawowy 16 px, interlinia 1,5 – opisy, formularze, komunikaty.</p>
        <p className={styles.muted}>Tekst pomocniczy – podpowiedzi i metadane.</p>
        <p className={styles.monoSample}>
          <span>WX 1234A</span>
          <span>1M8GDM9AXKP042788</span>
          <span>YS-2026-000123</span>
          <span>4GXC63G3</span>
        </p>
      </div>
    </Section>
  );
}

function IconsSection() {
  return (
    <Section id="icons">
      <p className={styles.note}>{t.iconsNote}</p>
      <ul className={styles.iconGrid}>
        {ICON_NAMES.map((name) => (
          <li key={name} className={styles.iconCell}>
            <span className={styles.iconPair}>
              <span title="A: lucide">
                <Icon name={name} size={28} set="lucide" />
              </span>
              <span title="B: Sygnał">
                <Icon name={name} size={28} set="sygnal" />
              </span>
            </span>
            <code>{name}</code>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function ButtonsSection() {
  return (
    <Section id="buttons">
      <div className={styles.row}>
        <Button variant="primary" iconStart="check">
          Zatwierdź
        </Button>
        <Button variant="secondary" iconStart="edit">
          Edytuj
        </Button>
        <Button variant="ghost" iconStart="history">
          Historia
        </Button>
        <Button variant="danger" iconStart="ban">
          Anuluj awizację
        </Button>
        <IconButton icon="refresh" label="Odśwież" variant="secondary" />
      </div>
      <div className={styles.row}>
        <Button variant="primary" size="sm">
          Mały (44 px)
        </Button>
        <Button variant="primary">Średni (48 px)</Button>
        <Button variant="primary" size="lg" iconStart="barrier">
          Wjazd
        </Button>
      </div>
      <div className={styles.row}>
        <Button variant="primary" loading>
          Zapisywanie
        </Button>
        <Button variant="secondary" disabled>
          Niedostępny
        </Button>
        <Button variant="secondary" iconEnd="chevronRight">
          Dalej
        </Button>
      </div>
    </Section>
  );
}

function FormsSection() {
  const [type, setType] = useState<'DELIVERY' | 'PICKUP'>('DELIVERY');
  const [count, setCount] = useState('2');
  const [agree, setAgree] = useState(true);
  const [notify, setNotify] = useState<'email' | 'none'>('email');
  return (
    <Section id="forms">
      <div className={styles.formGrid}>
        <SegmentedControl
          legend="Typ awizacji"
          hideLegend={false}
          value={type}
          onChange={setType}
          fullWidth
          options={[
            { value: 'DELIVERY', label: pl.appointmentType.DELIVERY, icon: 'delivery' },
            { value: 'PICKUP', label: pl.appointmentType.PICKUP, icon: 'pickup' },
          ]}
        />
        <Field label="Liczba aut" hint="Od 1 do 10 aut w jednej awizacji." required>
          <Input
            type="number"
            min={1}
            max={10}
            value={count}
            onChange={(e) => setCount(e.target.value)}
          />
        </Field>
        <Field label="Numer rejestracyjny lawety" required>
          <Input mono defaultValue="WX 1234A" autoComplete="off" />
        </Field>
        <Field label="Naczepa" optional>
          <Input mono placeholder="np. WX 5678B" />
        </Field>
        <Field label="VIN" error="VIN musi mieć dokładnie 17 znaków." required>
          <Input mono defaultValue="1M8GDM9AXKP04278" />
        </Field>
        <Field
          label="VIN (cyfra kontrolna)"
          warning="Cyfra kontrolna nie zgadza się – w UE nie jest obowiązkowa, sprawdź numer."
        >
          <Input mono defaultValue="WVWZZZ1KZAW000001" />
        </Field>
        <Field label="Plac">
          <Select defaultValue="1">
            <option value="1">Plac Demo YardSlot</option>
            <option value="2">Plac Północ (wkrótce)</option>
          </Select>
        </Field>
        <Field label="Pole wyłączone">
          <Input disabled defaultValue="Tylko do odczytu" />
        </Field>
        <Field
          label="Lista VIN-ów"
          hint="Po jednym w linii – można wkleić z arkusza."
          className={styles.wide}
        >
          <Textarea mono defaultValue={'1M8GDM9AXKP042788\n1HGCM82633A004352'} />
        </Field>
        <RadioGroup
          legend="Powiadomienia"
          value={notify}
          onChange={setNotify}
          options={[
            { value: 'email', label: 'E-mail z potwierdzeniem' },
            { value: 'none', label: 'Bez powiadomień' },
          ]}
        />
        <Checkbox
          label="Akceptuję regulamin placu"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
        />
      </div>
    </Section>
  );
}

function StatusesSection() {
  return (
    <Section id="statuses">
      <h3 className={styles.subTitle}>Statusy awizacji</h3>
      <div className={styles.row}>
        {Object.values(AppointmentStatus).map((s) => (
          <StatusBadge key={s} status={s} />
        ))}
      </div>
      <h3 className={styles.subTitle}>Legenda zajętości</h3>
      <ul className={styles.legend}>
        {Object.values(OccupancyLevel).map((level) => (
          <li key={level}>
            <OccupancyBadge level={level} size="lg" />
            <span className={styles.muted}>{pl.occupancyHint[level]}</span>
          </li>
        ))}
      </ul>
      <h3 className={styles.subTitle}>Typy</h3>
      <div className={styles.row}>
        <Badge tone="neutral" icon="delivery">
          {pl.appointmentType.DELIVERY}
        </Badge>
        <Badge tone="neutral" icon="pickup">
          {pl.appointmentType.PICKUP}
        </Badge>
        <Badge tone="warning" icon="clock">
          Spóźnienie 35 min
        </Badge>
      </div>
    </Section>
  );
}

function FeedbackSection() {
  const toast = useToast();
  return (
    <Section id="feedback">
      <div className={styles.stack}>
        <Alert tone="danger" title="Ten termin jest już zajęty – brak wolnego miejsca dla lawety.">
          <p>Najbliższe wolne terminy:</p>
          <div className={styles.row}>
            <Button size="sm" variant="secondary">
              09:30
            </Button>
            <Button size="sm" variant="secondary">
              10:30
            </Button>
            <Button size="sm" variant="secondary">
              jutro 06:00
            </Button>
          </div>
        </Alert>
        <Alert tone="warning" title="OCP przewoźnika wygasa za 10 dni">
          Po wygaśnięciu rezerwacje zostaną zablokowane.
        </Alert>
        <Alert tone="success" title="Awizacja przyjęta">
          Potwierdzenie wysłaliśmy na adres jan.testowy@example.com.
        </Alert>
        <Alert tone="info">Plac pracuje w soboty od 07:00 do 15:00.</Alert>
      </div>
      <div className={styles.row}>
        <Button
          onClick={() =>
            toast.show({ title: 'Awizacja zatwierdzona', description: 'YS-2026-000124' })
          }
        >
          Toast: sukces
        </Button>
        <Button onClick={() => toast.show({ tone: 'info', title: 'Lista odświeżona' })}>
          Toast: informacja
        </Button>
        <Button
          onClick={() =>
            toast.show({
              tone: 'danger',
              title: 'Nie udało się zapisać',
              description: 'Spróbuj ponownie.',
            })
          }
        >
          Toast: błąd
        </Button>
      </div>
    </Section>
  );
}

type SortKey = 'start' | 'referenceNumber' | 'vehicleCount' | 'status';

function TableSection() {
  const [sort, setSort] = useState<SortState<SortKey>>({ key: 'start', order: 'asc' });
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<SampleAppointment | null>(null);
  const pageSize = 8;

  const sorted = useMemo(() => {
    const rows = [...SAMPLE_APPOINTMENTS];
    rows.sort((a, b) => {
      const av = a[sort.key];
      const bv = b[sort.key];
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return sort.order === 'asc' ? cmp : -cmp;
    });
    return rows;
  }, [sort]);

  const columns: Column<SampleAppointment, SortKey>[] = [
    {
      id: 'ref',
      header: 'Numer',
      render: (r) => r.referenceNumber,
      sortKey: 'referenceNumber',
      mono: true,
      primary: true,
    },
    {
      id: 'start',
      header: 'Termin',
      render: (r) => `${formatDate(r.start)}, ${formatTime(r.start)}`,
      sortKey: 'start',
    },
    {
      id: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.status} />,
      sortKey: 'status',
    },
    {
      id: 'count',
      header: 'Auta',
      render: (r) => r.vehicleCount,
      sortKey: 'vehicleCount',
      align: 'end',
    },
    { id: 'plate', header: 'Laweta', render: (r) => r.truckPlate, mono: true },
    { id: 'company', header: 'Przewoźnik', render: (r) => r.company, hideOnMobile: true },
  ];

  return (
    <Section id="table">
      <DataTable
        caption="Przykładowe awizacje"
        columns={columns}
        rows={sorted.slice((page - 1) * pageSize, page * pageSize)}
        getRowKey={(r) => r.id}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        onRowClick={setSelected}
      />
      <Pagination page={page} pageSize={pageSize} total={sorted.length} onPageChange={setPage} />
      <Drawer
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.referenceNumber ?? ''}
        description={
          selected
            ? `${formatDate(selected.start)}, ${formatTime(selected.start)}–${formatTime(selected.end)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setSelected(null)}>
              Zamknij
            </Button>
            <Button variant="primary" iconStart="check">
              Zatwierdź
            </Button>
          </>
        }
      >
        {selected && (
          <dl className={styles.details}>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={selected.status} />
            </dd>
            <dt>Typ</dt>
            <dd>{pl.appointmentType[selected.type]}</dd>
            <dt>Laweta</dt>
            <dd className={styles.mono}>{selected.truckPlate}</dd>
            <dt>Liczba aut</dt>
            <dd>{selected.vehicleCount}</dd>
            <dt>Przewoźnik</dt>
            <dd>{selected.company}</dd>
          </dl>
        )}
      </Drawer>
    </Section>
  );
}

function DialogsSection() {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const toast = useToast();
  return (
    <Section id="dialogs">
      <div className={styles.row}>
        <Button variant="danger" iconStart="xCircle" onClick={() => setOpen(true)}>
          Odrzuć zgłoszenie…
        </Button>
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Odrzucenie zgłoszenia"
        description="YS-2026-000124 · Przewóz Aut Demo · jutro 08:30"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Wróć
            </Button>
            <Button
              variant="danger"
              disabled={reason.trim().length === 0}
              onClick={() => {
                setOpen(false);
                toast.show({ tone: 'info', title: 'Zgłoszenie odrzucone' });
              }}
            >
              Odrzuć
            </Button>
          </>
        }
      >
        <Field label="Powód" hint="Przewoźnik zobaczy go w wiadomości." required>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </Modal>
    </Section>
  );
}

function StatesSection() {
  return (
    <Section id="states">
      <div className={styles.statesGrid}>
        <Card title="Ładowanie" headingLevel={3}>
          <div className={styles.stack}>
            <Skeleton width="60%" height="1.5em" />
            <Skeleton />
            <Skeleton width="80%" />
            <Spinner label />
          </div>
        </Card>
        <Card title="Brak wyników" headingLevel={3}>
          <EmptyState
            icon="search"
            title="Nic nie znaleziono"
            description="Zmień filtry lub wyszukaj inną rejestrację."
            action={<Button iconStart="close">Wyczyść filtry</Button>}
          />
        </Card>
      </div>
    </Section>
  );
}

function CalendarSection() {
  const [view, setView] = useState<CalendarView>('week');
  const levels = useMemo(() => sampleDayLevels(), []);
  return (
    <Section id="calendar">
      <YardCalendar
        view={view}
        onViewChange={setView}
        appointments={SAMPLE_CALENDAR}
        dayLevels={levels}
      />
    </Section>
  );
}

function GateSection() {
  const a = SAMPLE_APPOINTMENTS[0]!;
  return (
    <Section id="gate">
      <article className={styles.gateCard} aria-label={`Awizacja ${a.referenceNumber}`}>
        <div className={styles.gateTop}>
          <p className={styles.gateTime}>{formatTime(a.start)}</p>
          <StatusBadge status="CONFIRMED" size="lg" />
        </div>
        <p className={styles.gatePlate}>{a.truckPlate}</p>
        <p className={styles.gateMeta}>
          <Badge tone="neutral" icon={a.type === 'DELIVERY' ? 'delivery' : 'pickup'}>
            {pl.appointmentType[a.type]}
          </Badge>
          <span>{pl.format.vehicles(a.vehicleCount)}</span>
          <span>{a.company}</span>
        </p>
        <div className={styles.gateActions}>
          <Button variant="primary" size="lg" iconStart="barrier" fullWidth>
            Wjazd
          </Button>
          <Button variant="secondary" size="lg" iconStart="clockX" fullWidth>
            Nie przyjechał
          </Button>
        </div>
      </article>
    </Section>
  );
}
