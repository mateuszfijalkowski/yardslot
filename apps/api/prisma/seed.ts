/**
 * Seed danych demonstracyjnych (WYŁĄCZNIE fikcyjnych) – `pnpm db:seed`.
 *
 * - Czyści wszystkie tabele domenowe i wypełnia je od nowa (deterministycznie: stałe ziarno Fakera;
 *   daty liczone względem chwili uruchomienia, żeby demo zawsze miało „dziś”).
 * - Wyłączanie: `SEED_DEMO_DATA=false`. W produkcji odmawia (chyba że `SEED_ALLOW_PRODUCTION=true`).
 * - Hasło kont demo: `SEED_DEMO_PASSWORD` (z `.env`, wzór w `.env.example`).
 * - Awizacje układa silnik dostępności, więc dane demo nie łamią reguł placu (godziny, blokady, limit).
 */
import { existsSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  type AvailabilityContext,
  daySlots,
  type EngineOperatingDay,
  type EngineRules,
  handlingMinutes,
  type Interval,
} from '../src/modules/availability/domain/availability-engine.js';
import {
  addLocalDays,
  eachLocalDate,
  isoWeekday,
  localDateOf,
  localTimeToInstant,
} from '../src/modules/availability/domain/local-time.js';
import { hashPassword } from '../src/common/security/password.js';
import { formatReferenceNumber, generateToken, sha256 } from '../src/common/security/tokens.js';
import {
  type ActorType,
  type AppointmentAction,
  type AppointmentStatus,
  type AppointmentType,
  Prisma,
  PrismaClient,
  type UserRole,
} from '../src/generated/prisma/client.js';
import {
  emailLocalPart,
  faker,
  fakeCheckInCode,
  fakeDocumentNumber,
  fakeNip,
  fakePhone,
  fakePlate,
  fakeVin,
  FICTIONAL_COMPANIES,
  FICTIONAL_GUEST_COMPANIES,
  FICTIONAL_INSURERS,
  SEED,
} from './seed/fake-data.js';

for (const file of ['.env', '../../.env']) {
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const TIMEZONE = 'Europe/Warsaw';
/** Zakres awizacji demo: dwa tygodnie wstecz i dwa w przód (~4 tygodnie). */
const DAYS_BACK = 14;
const DAYS_FORWARD = 14;

// ───────────────────────────── Konfiguracja i zabezpieczenia ─────────────────────────────

function readConfig() {
  if (process.env['SEED_DEMO_DATA'] === 'false') {
    console.log('SEED_DEMO_DATA=false – pomijam seed danych demo.');
    process.exit(0);
  }
  if (process.env['NODE_ENV'] === 'production' && process.env['SEED_ALLOW_PRODUCTION'] !== 'true') {
    console.error('Odmowa: seed danych demo w środowisku produkcyjnym (NODE_ENV=production).');
    process.exit(1);
  }
  const databaseUrl = process.env['DATABASE_URL'];
  const password = process.env['SEED_DEMO_PASSWORD'];
  if (!databaseUrl) throw new Error('Brak DATABASE_URL (skopiuj .env.example do .env).');
  if (!password || password.length < 12) {
    throw new Error('Ustaw SEED_DEMO_PASSWORD (min. 12 znaków) w .env – wzór w .env.example.');
  }
  return { databaseUrl, password };
}

// ───────────────────────────── Pomocnicze ─────────────────────────────

function weighted<T>(options: readonly (readonly [T, number])[]): T {
  return faker.helpers.weightedArrayElement(options.map(([value, weight]) => ({ value, weight })));
}

function minDate(...dates: Date[]): Date {
  return new Date(Math.min(...dates.map((d) => d.getTime())));
}

function dateOnly(daysFromToday: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return new Date(d.getTime() + daysFromToday * DAY);
}

const REJECT_REASONS = [
  'Brak numeru dokumentu wydania w systemie placu.',
  'Liczba aut niezgodna ze zleceniem.',
  'Zgłoszenie zdublowane – istnieje już awizacja na ten dokument.',
];
const CANCEL_REASONS_STAFF = [
  'Zmiana planu wydań – auta niegotowe.',
  'Prośba przewoźnika zgłoszona telefonicznie.',
];
const NOTE_BODIES = [
  'Kierowca dzwonił – możliwe opóźnienie ok. 15 min.',
  'Auta przygotowane w sektorze B.',
  'Sprawdzić zgodność VIN z dokumentem przy wjeździe.',
  'Laweta piętrowa – potrzebne miejsce przy rampie.',
  'Przewoźnik prosi o kontakt przed przyjazdem.',
];

// ───────────────────────────── Seed ─────────────────────────────

async function wipe(prisma: PrismaClient): Promise<void> {
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  const list = tables.map(({ tablename }) => `"public"."${tablename}"`).join(', ');
  if (list) await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`);
}

const operatingHours: EngineOperatingDay[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
  if (weekday === 7) return { weekday, isClosed: true, opensAtMinute: null, closesAtMinute: null };
  if (weekday === 6) return { weekday, isClosed: false, opensAtMinute: 420, closesAtMinute: 900 };
  return { weekday, isClosed: false, opensAtMinute: 360, closesAtMinute: 1320 };
});

const yardRules = {
  maxConcurrentTrucks: 4,
  baseHandlingMinutes: 20,
  minutesPerVehicle: 5,
  slotGranularityMinutes: 15,
  maxVehiclesPerAppointment: 10,
  bookingHorizonDays: 21,
  minLeadTimeHours: 2,
  cancellationCutoffHours: 2,
  lateToleranceMinutes: 30,
  noShowAfterMinutes: 60,
  guestDataRetentionDays: 90,
};

interface StaffUsers {
  admin: string;
  dispatchers: string[];
  gate: string;
}

async function createUsers(prisma: PrismaClient, passwordHash: string): Promise<StaffUsers> {
  const create = (email: string, role: UserRole, isActive = true) =>
    prisma.user.create({
      data: {
        email,
        passwordHash,
        role,
        isActive,
        firstName: faker.person.firstName(),
        lastName: faker.person.lastName(),
      },
    });
  const admin = await create('admin@yardslot.test', 'ADMIN');
  const d1 = await create('dyspozytor@yardslot.test', 'DISPATCHER');
  const d2 = await create('dyspozytor2@yardslot.test', 'DISPATCHER');
  await create('dyspozytor.nieaktywny@yardslot.test', 'DISPATCHER', false);
  const gate = await create('brama@yardslot.test', 'GATE');
  return { admin: admin.id, dispatchers: [d1.id, d2.id], gate: gate.id };
}

interface SeededCompany {
  id: string;
  name: string;
  userId: string;
  drivers: { name: string; phone: string }[];
  trucks: { truckPlate: string; trailerPlate: string | null }[];
  /** Czy firma może dziś rezerwować (aktywna, umowa i OCP ważne). */
  eligibleNow: boolean;
}

/** Stany firm: 0–3 w porządku, 4 OCP wygasa za 10 dni, 5 OCP wygasło, 6 umowa wygasła, 7 zawieszona. */
async function createCompanies(
  prisma: PrismaClient,
  passwordHash: string,
): Promise<SeededCompany[]> {
  const companies: SeededCompany[] = [];
  for (const [index, name] of FICTIONAL_COMPANIES.entries()) {
    const ocpDays = index === 4 ? 10 : index === 5 ? -5 : faker.number.int({ min: 90, max: 330 });
    const contractDays = index === 6 ? -20 : faker.number.int({ min: 120, max: 500 });
    const drivers = Array.from({ length: faker.number.int({ min: 1, max: 3 }) }, () => ({
      name: faker.person.fullName(),
      phone: fakePhone(),
    }));
    const trucks = Array.from({ length: faker.number.int({ min: 1, max: 3 }) }, () => ({
      truckPlate: fakePlate(),
      trailerPlate: faker.datatype.boolean({ probability: 0.7 }) ? fakePlate() : null,
    }));
    const firstName = faker.person.firstName();
    const lastName = faker.person.lastName();
    const company = await prisma.carrierCompany.create({
      data: {
        name,
        nip: fakeNip(),
        status: index === 7 ? 'SUSPENDED' : 'ACTIVE',
        contractValidUntil: dateOnly(contractDays),
        ocpInsurer: faker.helpers.arrayElement(FICTIONAL_INSURERS),
        ocpPolicyNumber: `OCP/${faker.string.numeric(4)}/${faker.string.numeric(6)}`,
        ocpSumInsured: new Prisma.Decimal(
          faker.helpers.arrayElement([500_000, 750_000, 1_000_000]),
        ),
        ocpValidUntil: dateOnly(ocpDays),
        contactEmail: `biuro@przewoznik${index + 1}.example.com`,
        phone: fakePhone(),
        notes: index === 7 ? 'Zawieszona – zaległe dokumenty (dane fikcyjne).' : null,
        drivers: { create: drivers },
        trucks: { create: trucks },
        users: {
          create: {
            email: `przewoznik${index + 1}@example.com`,
            passwordHash,
            role: 'CARRIER',
            firstName,
            lastName,
          },
        },
      },
      include: { users: true },
    });
    companies.push({
      id: company.id,
      name,
      userId: company.users[0]!.id,
      drivers,
      trucks,
      eligibleNow: index <= 4,
    });
  }
  return companies;
}

interface EventDraft {
  actorType: ActorType;
  actorUserId: string | null;
  action: AppointmentAction;
  fromStatus: AppointmentStatus | null;
  toStatus: AppointmentStatus | null;
  reason: string | null;
  metadata: Prisma.InputJsonValue;
  createdAt: Date;
}

interface AppointmentDraft {
  data: Omit<Prisma.AppointmentUncheckedCreateInput, 'referenceNumber' | 'events' | 'notes'>;
  createdAt: Date;
  events: EventDraft[];
  notes: { authorId: string; body: string; createdAt: Date }[];
}

function pickStatus(start: Date, end: Date, now: Date): AppointmentStatus {
  if (end <= now) {
    return weighted([
      ['COMPLETED', 78],
      ['NO_SHOW', 7],
      ['CANCELLED', 9],
      ['REJECTED', 6],
    ] as const);
  }
  if (start <= now) {
    return weighted([
      ['CHECKED_IN', 85],
      ['CONFIRMED', 15],
    ] as const);
  }
  return weighted([
    ['CONFIRMED', 62],
    ['PENDING_VERIFICATION', 22],
    ['CANCELLED', 10],
    ['REJECTED', 6],
  ] as const);
}

function buildAppointment(
  slot: Interval,
  vehicleCount: number,
  status: AppointmentStatus,
  yardId: string,
  companies: SeededCompany[],
  staff: StaffUsers,
  now: Date,
): AppointmentDraft {
  const type: AppointmentType = faker.datatype.boolean({ probability: 0.55 })
    ? 'DELIVERY'
    : 'PICKUP';
  const isPast = slot.end <= now;
  const eligible = companies.filter(
    (c) => c.eligibleNow || (isPast && c.name !== companies[7]?.name),
  );
  // Przewoźnik z kontem jest potwierdzany automatycznie – PENDING/REJECTED mają tylko goście.
  const asCarrier =
    status !== 'PENDING_VERIFICATION' &&
    status !== 'REJECTED' &&
    faker.datatype.boolean({ probability: 0.55 });
  const company = asCarrier ? faker.helpers.arrayElement(eligible) : null;

  const createdAt = minDate(
    new Date(slot.start.getTime() - faker.number.int({ min: 3, max: 9 * 24 }) * HOUR),
    new Date(now.getTime() - faker.number.int({ min: 5, max: 600 }) * MINUTE),
  );
  const driver = company ? faker.helpers.arrayElement(company.drivers) : null;
  const truck = company ? faker.helpers.arrayElement(company.trucks) : null;
  const guestName = faker.person.fullName();
  const [guestFirst = 'jan', guestLast = 'kowalski'] = guestName.split(' ');

  const hasVins = type === 'PICKUP' || faker.datatype.boolean({ probability: 0.5 });
  const vins = hasVins
    ? Array.from({ length: vehicleCount }, () =>
        fakeVin(faker.datatype.boolean({ probability: 0.05 })),
      )
    : [];

  const events: EventDraft[] = [];
  const event = (e: Omit<EventDraft, 'metadata' | 'reason'> & Partial<EventDraft>) =>
    events.push({ reason: null, metadata: {}, ...e, createdAt: minDate(e.createdAt, now) });

  const actor = company
    ? { actorType: 'USER' as const, actorUserId: company.userId }
    : { actorType: 'GUEST' as const, actorUserId: null };
  const dispatcher = () => faker.helpers.arrayElement(staff.dispatchers);
  const initialStatus: AppointmentStatus = company ? 'CONFIRMED' : 'PENDING_VERIFICATION';
  event({ ...actor, action: 'CREATED', fromStatus: null, toStatus: initialStatus, createdAt });

  const approvedAt = new Date(
    createdAt.getTime() + faker.number.int({ min: 10, max: 240 }) * MINUTE,
  );
  const needsApproval = !company && status !== 'PENDING_VERIFICATION' && status !== 'REJECTED';
  const cancelledBeforeApproval = status === 'CANCELLED' && !company && faker.datatype.boolean();
  if (needsApproval && !cancelledBeforeApproval) {
    event({
      actorType: 'USER',
      actorUserId: dispatcher(),
      action: 'APPROVED',
      fromStatus: 'PENDING_VERIFICATION',
      toStatus: 'CONFIRMED',
      createdAt: approvedAt,
    });
  }

  let checkedInAt: Date | null = null;
  let completedAt: Date | null = null;
  let cancelledAt: Date | null = null;
  let arrivedLate = false;

  if (status === 'REJECTED') {
    event({
      actorType: 'USER',
      actorUserId: dispatcher(),
      action: 'REJECTED',
      fromStatus: 'PENDING_VERIFICATION',
      toStatus: 'REJECTED',
      reason: faker.helpers.arrayElement(REJECT_REASONS),
      createdAt: approvedAt,
    });
  }
  if (status === 'CANCELLED') {
    cancelledAt = minDate(
      new Date(approvedAt.getTime() + faker.number.int({ min: 30, max: 24 * 60 }) * MINUTE),
      new Date(slot.start.getTime() - 3 * HOUR),
    );
    const byStaff = faker.datatype.boolean({ probability: 0.4 });
    event({
      ...(byStaff ? { actorType: 'USER' as const, actorUserId: dispatcher() } : actor),
      action: 'CANCELLED',
      fromStatus: cancelledBeforeApproval ? 'PENDING_VERIFICATION' : 'CONFIRMED',
      toStatus: 'CANCELLED',
      reason: byStaff ? faker.helpers.arrayElement(CANCEL_REASONS_STAFF) : null,
      createdAt: cancelledAt,
    });
  }
  if (status === 'CHECKED_IN' || status === 'COMPLETED') {
    const deltaMinutes = weighted([
      [faker.number.int({ min: -20, max: 10 }), 75],
      [faker.number.int({ min: 11, max: 30 }), 13],
      [faker.number.int({ min: 31, max: 55 }), 12],
    ] as const);
    checkedInAt = minDate(new Date(slot.start.getTime() + deltaMinutes * MINUTE), now);
    arrivedLate = deltaMinutes > yardRules.lateToleranceMinutes;
    event({
      actorType: 'USER',
      actorUserId: staff.gate,
      action: 'CHECKED_IN',
      fromStatus: 'CONFIRMED',
      toStatus: 'CHECKED_IN',
      metadata: { arrivedLate },
      createdAt: checkedInAt,
    });
  }
  if (status === 'COMPLETED' && checkedInAt) {
    const duration = slot.end.getTime() - slot.start.getTime();
    completedAt = minDate(
      new Date(checkedInAt.getTime() + duration + faker.number.int({ min: -10, max: 20 }) * MINUTE),
      now,
    );
    event({
      actorType: 'USER',
      actorUserId: staff.gate,
      action: 'CHECKED_OUT',
      fromStatus: 'CHECKED_IN',
      toStatus: 'COMPLETED',
      createdAt: completedAt,
    });
  }
  if (status === 'NO_SHOW') {
    event({
      actorType: 'SYSTEM',
      actorUserId: null,
      action: 'MARKED_NO_SHOW',
      fromStatus: 'CONFIRMED',
      toStatus: 'NO_SHOW',
      reason: 'Brak przyjazdu w wyznaczonym czasie.',
      createdAt: new Date(slot.start.getTime() + yardRules.noShowAfterMinutes * MINUTE),
    });
  }

  const notes = faker.datatype.boolean({ probability: 0.15 })
    ? [
        {
          authorId: dispatcher(),
          body: faker.helpers.arrayElement(NOTE_BODIES),
          createdAt: minDate(new Date(createdAt.getTime() + 2 * HOUR), now),
        },
      ]
    : [];

  return {
    createdAt,
    events,
    notes,
    data: {
      yardId,
      type,
      status,
      startAt: slot.start,
      endAt: slot.end,
      vehicleCount,
      documentNumber: fakeDocumentNumber(type, slot.start.getUTCFullYear()),
      vins,
      truckPlate: truck?.truckPlate ?? fakePlate(),
      trailerPlate: truck ? truck.trailerPlate : faker.datatype.boolean() ? fakePlate() : null,
      driverName: driver?.name ?? (faker.datatype.boolean({ probability: 0.7 }) ? guestName : null),
      driverPhone:
        driver?.phone ?? (faker.datatype.boolean({ probability: 0.7 }) ? fakePhone() : null),
      contactName: company ? `Dział planowania – ${company.name}` : guestName,
      contactEmail: company
        ? `planowanie@przewoznik${companies.indexOf(company) + 1}.example.com`
        : `${emailLocalPart(guestFirst, guestLast)}@example.com`,
      companyName: company ? null : faker.helpers.arrayElement(FICTIONAL_GUEST_COMPANIES),
      carrierCompanyId: company?.id ?? null,
      createdByUserId: company?.userId ?? null,
      carrierNote: faker.datatype.boolean({ probability: 0.2 })
        ? 'Prośba o wjazd od strony bramy B (dane fikcyjne).'
        : null,
      arrivedLate,
      checkedInAt,
      completedAt,
      cancelledAt,
      checkInCode: fakeCheckInCode(),
      // Gość: link zarządzania (token losowy – w bazie tylko hash; demo nie zna jawnej wartości).
      ...(!company && {
        manageTokens: {
          create: {
            tokenHash: sha256(generateToken()),
            expiresAt: new Date(slot.end.getTime() + 7 * DAY),
          },
        },
      }),
      reminderSentAt:
        status !== 'PENDING_VERIFICATION' && slot.start.getTime() - DAY < now.getTime()
          ? new Date(slot.start.getTime() - DAY)
          : null,
    },
  };
}

async function main(): Promise<void> {
  const config = readConfig();
  faker.seed(SEED);
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: config.databaseUrl }),
  });
  const now = new Date();
  const today = localDateOf(now, TIMEZONE);

  try {
    console.log('Czyszczę dane i wgrywam dane demo (fikcyjne)…');
    await wipe(prisma);
    const passwordHash = await hashPassword(config.password);

    const staff = await createUsers(prisma, passwordHash);
    const companies = await createCompanies(prisma, passwordHash);

    const yard = await prisma.yard.create({
      data: {
        name: 'Plac Demo YardSlot',
        timezone: TIMEZONE,
        address: 'ul. Przykładowa 1, 00-001 Miasto Testowe (adres fikcyjny)',
        ...yardRules,
        operatingHours: { create: operatingHours },
      },
    });

    const closureSpecs = [
      { day: addLocalDays(today, -6), from: 780, to: 900, reason: 'Awaria szlabanu wjazdowego' },
      { day: addLocalDays(today, 4), from: 600, to: 720, reason: 'Przegląd bramy wjazdowej' },
      { day: addLocalDays(today, 9), from: 0, to: 1440, reason: 'Inwentaryzacja placu' },
    ];
    const closures: Interval[] = [];
    for (const spec of closureSpecs) {
      const interval = {
        start: localTimeToInstant(spec.day, spec.from, TIMEZONE),
        end: localTimeToInstant(spec.day, spec.to, TIMEZONE),
      };
      closures.push(interval);
      await prisma.closure.create({
        data: {
          yardId: yard.id,
          startsAt: interval.start,
          endsAt: interval.end,
          reason: spec.reason,
          createdById: staff.admin,
        },
      });
    }

    // Silnik bez ograniczeń czasowych (wyprzedzenie, horyzont) – pilnuje godzin, blokad i limitu.
    const engineRules: EngineRules = {
      ...yardRules,
      timezone: TIMEZONE,
      bookingHorizonDays: 100_000,
      minLeadTimeHours: 0,
    };
    const occupying: Interval[] = [];
    const ctx = (): AvailabilityContext => ({
      rules: engineRules,
      operatingHours,
      closures,
      appointments: occupying,
      now: new Date(0),
    });

    const drafts: AppointmentDraft[] = [];
    for (const day of eachLocalDate(
      addLocalDays(today, -DAYS_BACK),
      addLocalDays(today, DAYS_FORWARD),
    )) {
      const target =
        isoWeekday(day) === 6
          ? faker.number.int({ min: 4, max: 7 })
          : faker.number.int({ min: 10, max: 16 });
      for (let i = 0; i < target; i++) {
        const vehicleCount = weighted([
          [faker.number.int({ min: 1, max: 3 }), 45],
          [faker.number.int({ min: 4, max: 6 }), 40],
          [faker.number.int({ min: 7, max: 10 }), 15],
        ] as const);
        const slots = daySlots(day, vehicleCount, ctx());
        if (slots.length === 0) continue;
        const slot = faker.helpers.arrayElement(slots);
        const status = pickStatus(slot.start, slot.end, now);
        if (status !== 'CANCELLED' && status !== 'REJECTED') occupying.push(slot);
        drafts.push(buildAppointment(slot, vehicleCount, status, yard.id, companies, staff, now));
      }
    }

    // Numery referencyjne w kolejności utworzenia (jak w działającym systemie).
    drafts.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const counters = new Map<number, number>();
    for (const draft of drafts) {
      const year = draft.createdAt.getUTCFullYear();
      const next = (counters.get(year) ?? 0) + 1;
      counters.set(year, next);
      await prisma.appointment.create({
        data: {
          ...draft.data,
          referenceNumber: formatReferenceNumber(year, next),
          createdAt: draft.createdAt,
          events: { create: draft.events },
          notes: { create: draft.notes },
        },
      });
    }
    for (const [year, lastValue] of counters) {
      await prisma.referenceCounter.create({ data: { year, lastValue } });
    }

    await prisma.auditLog.create({
      data: {
        actorUserId: null,
        action: 'seed.completed',
        entityType: 'System',
        metadata: { appointments: drafts.length, companies: companies.length },
      },
    });

    const byStatus = drafts.reduce<Record<string, number>>((acc, d) => {
      acc[d.data.status] = (acc[d.data.status] ?? 0) + 1;
      return acc;
    }, {});
    console.log(
      `Gotowe: plac „${yard.name}”, ${companies.length} firm, ${drafts.length} awizacji.`,
    );
    console.log('Statusy:', byStatus);
    console.log(
      `Czas obsługi: 1 auto = ${handlingMinutes(engineRules, 1)} min, 10 aut = ${handlingMinutes(engineRules, 10)} min.`,
    );
    console.log('Konta demo: README → „Konta demo” (hasło z SEED_DEMO_PASSWORD).');
  } finally {
    await prisma.$disconnect();
  }
}

await main();
