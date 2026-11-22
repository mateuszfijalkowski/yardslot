// Test obciążeniowy API (autocannon) na bazie wydajnościowej `yardslot_perf`.
//
// Przygotowanie (raz):
//   DATABASE_URL=.../yardslot_perf  →  ensure-database, prisma migrate deploy, seed, perf-data
// Uruchomienie: zbudowane API na porcie PERF_API_PORT (domyślnie 3200) w trybie `test`
// (limit żądań na IP wyłączony – test symuluje wielu klientów z jednej maszyny), potem:
//   node scripts/perf/load-test.mjs
// Wynik: tabela markdown (żądania/s, opóźnienia p50/p97,5/p99, błędy, kody odpowiedzi).
import autocannon from 'autocannon';
import { readFileSync } from 'node:fs';

const base = `http://localhost:${process.env.PERF_API_PORT ?? 3200}`;
const duration = Number(process.env.PERF_DURATION ?? 15);
const connections = Number(process.env.PERF_CONNECTIONS ?? 50);
const password =
  process.env.SEED_DEMO_PASSWORD ??
  /^SEED_DEMO_PASSWORD=(.*)$/m
    .exec(readFileSync(new URL('../../.env', import.meta.url), 'utf8'))?.[1]
    ?.replace(/^"|"$/g, '');

/** Logowanie kontem demo → nagłówki sesji (ciasteczka + token CSRF). */
async function session(email) {
  const res = await fetch(`${base}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`Logowanie ${email}: ${res.status}`);
  const cookies = res.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('ys_csrf='))?.split('=')[1] ?? '';
  return { cookie: cookies.join('; '), 'x-csrf-token': decodeURIComponent(csrf) };
}

const day = (offset) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return d.toISOString().slice(0, 10);
};

function run(title, opts) {
  return new Promise((resolve, reject) => {
    // Scenariusz z liczbą żądań (amount) nie ma limitu czasu.
    const limit = opts.amount ? {} : { duration };
    const { path = '/', ...rest } = opts;
    autocannon({ url: base + path, connections, ...limit, ...rest }, (err, r) => {
      if (err) return reject(err);
      const codes = Object.entries(r.statusCodeStats ?? {})
        .map(([code, s]) => `${code}: ${s.count}`)
        .join(', ');
      resolve({
        title,
        rps: Math.round(r.requests.average),
        total: r.requests.total,
        p50: r.latency.p50,
        p975: r.latency.p97_5,
        p99: r.latency.p99,
        errors: r.errors + r.timeouts,
        codes,
      });
    });
  });
}

const carrier = await session('przewoznik1@example.com');
const dispatcher = await session('dyspozytor@yardslot.test');

// Wolny termin za 5 dni (do testu równoległych rezerwacji tego samego startu).
const slots = await (
  await fetch(`${base}/api/v1/availability/slots?date=${day(5)}&vehicleCount=1`, {
    headers: carrier,
  })
).json();
const slot = slots.slots?.[Math.floor((slots.slots?.length ?? 0) / 2)]?.startAt;

const results = [];
results.push(await run('GET /api/health (punkt odniesienia)', { path: '/api/health' }));
results.push(
  await run('GET /availability/slots (dzień, przewoźnik)', {
    path: `/api/v1/availability/slots?date=${day(3)}&vehicleCount=2`,
    headers: carrier,
  }),
);
results.push(
  await run('GET /availability (30 dni, przewoźnik)', {
    path: `/api/v1/availability?from=${day(0)}&to=${day(29)}&vehicleCount=2`,
    headers: carrier,
  }),
);
results.push(
  await run('GET /appointments – widok domyślny „od dziś” (dyspozytor)', {
    path: `/api/v1/appointments?page=1&pageSize=20&sort=startAt&order=asc&from=${day(0)}`,
    headers: dispatcher,
  }),
);
results.push(
  await run('GET /appointments – cała historia (~100 tys.), najnowsze', {
    path: '/api/v1/appointments?page=1&pageSize=20&sort=startAt&order=desc',
    headers: dispatcher,
  }),
);
results.push(
  await run('GET /stats/summary (90 dni, cache 60 s)', {
    path: `/api/v1/stats/summary?from=${day(-89)}&to=${day(0)}`,
    headers: dispatcher,
  }),
);
if (slot) {
  results.push(
    await run(`POST /carrier/appointments – 200× ten sam start (limit placu)`, {
      amount: 200,
      method: 'POST',
      path: '/api/v1/carrier/appointments',
      headers: { ...carrier, 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'DELIVERY',
        startAt: slot,
        vehicleCount: 1,
        documentNumber: 'WZ/PERF/LOAD',
        truckPlate: 'PF00000',
      }),
    }),
  );
}

console.log(`\nAutocannon: ${connections} połączeń, ${duration} s na scenariusz, ${base}\n`);
console.log('| Scenariusz | żądania/s | razem | p50 [ms] | p97,5 [ms] | p99 [ms] | błędy | kody |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |');
for (const r of results) {
  console.log(
    `| ${r.title} | ${r.rps} | ${r.total} | ${r.p50} | ${r.p975} | ${r.p99} | ${r.errors} | ${r.codes} |`,
  );
}
