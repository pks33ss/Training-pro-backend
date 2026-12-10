// backend/src/scripts/db-latency.ts
// Mide la latencia real de Neon: RTT base, secuencial vs paralelo.
// Ejecutar: npx ts-node src/scripts/db-latency.ts

import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) {
  console.error(
    '❌ DATABASE_URL no está definida. Revisa backend/.env (dotenv carga .env del cwd).',
  )
  process.exit(1)
}

const adapter = new PrismaPg({
  connectionString,
  max: Number(process.env.PG_POOL_MAX ?? 10),
})
const prisma = new PrismaClient({ adapter })

function describeUrl(raw: string): string {
  try {
    const u = new URL(raw)
    const pooled = u.hostname.includes('-pooler')
    const params = Array.from(u.searchParams.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join(' ')
    return [
      `host: ${u.hostname}`,
      `modo: ${pooled ? 'POOLED (pgbouncer)' : 'DIRECTO'}`,
      `pool max: ${process.env.PG_POOL_MAX ?? 10}`,
      params ? `params: ${params}` : 'params: (ninguno)',
    ].join('\n  ')
  } catch {
    return '(DATABASE_URL con formato no parseable)'
  }
}

async function measure(
  label: string,
  fn: () => Promise<unknown>,
  runs: number,
): Promise<number[]> {
  const samples: number[] = []
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now()
    await fn()
    samples.push(performance.now() - t0)
  }
  const avg = samples.reduce((a, b) => a + b, 0) / samples.length
  const min = Math.min(...samples)
  const max = Math.max(...samples)
  console.log(
    `${label.padEnd(34)} avg ${avg.toFixed(0).padStart(5)} ms   min ${min
      .toFixed(0)
      .padStart(5)}   max ${max.toFixed(0).padStart(5)}`,
  )
  return samples
}

async function main() {
  console.log('\n── Conexión ─────────────────────────────')
  console.log('  ' + describeUrl(connectionString!))

  // Calentar el pool: la primera query paga handshake TLS y no cuenta.
  await prisma.$queryRaw`SELECT 1`

  console.log('\n── RTT base (SELECT 1) ──────────────────')
  const rtt = await measure(
    'SELECT 1 secuencial x10',
    () => prisma.$queryRaw`SELECT 1`,
    10,
  )
  const baseRtt = rtt.reduce((a, b) => a + b, 0) / rtt.length

  const tPar0 = performance.now()
  await Promise.all(
    Array.from({ length: 10 }, () => prisma.$queryRaw`SELECT 1`),
  )
  const parTotal = performance.now() - tPar0
  console.log(
    `SELECT 1 paralelo x10              total ${parTotal
      .toFixed(0)
      .padStart(5)} ms`,
  )

  console.log('\n── Query real (1 fila por PK) ───────────')
  const anyUser = await prisma.user.findFirst({ select: { id: true } })
  if (!anyUser) {
    console.log('  (sin usuarios en la BD, salto esta parte)')
  } else {
    await measure(
      'user.findUnique secuencial x5',
      () =>
        prisma.user.findUnique({
          where: { id: anyUser.id },
          select: { id: true },
        }),
      5,
    )
    const t0 = performance.now()
    await Promise.all(
      Array.from({ length: 5 }, () =>
        prisma.user.findUnique({
          where: { id: anyUser.id },
          select: { id: true },
        }),
      ),
    )
    console.log(
      `user.findUnique paralelo x5        total ${(performance.now() - t0)
        .toFixed(0)
        .padStart(5)} ms`,
    )
  }

  console.log('\n── Veredicto ────────────────────────────')
  if (baseRtt > 120) {
    console.log(
      `  RTT base ${baseRtt.toFixed(0)} ms → LIMITADO POR RED.\n` +
        '  Cada await secuencial cuesta ese tiempo. Con ~5 queries por endpoint\n' +
        `  son ~${(baseRtt * 5).toFixed(0)} ms, que es justo lo que ves en Network.\n` +
        '  Prioridad: acercar la BD (Postgres local en dev) o usar la región\n' +
        '  más cercana + endpoint -pooler. Paralelizar ayuda, pero el suelo\n' +
        '  sigue siendo el RTT.',
    )
  } else if (baseRtt < 25) {
    console.log(
      `  RTT base ${baseRtt.toFixed(0)} ms → LIMITADO POR NÚMERO DE QUERIES.\n` +
        '  La red es rápida; los 1.3–4.2 s vienen de awaits en serie y/o\n' +
        '  queries pesadas. Prioridad: Promise.all en los endpoints lentos\n' +
        '  (permissions/me, users/me, clubs) y recortar include/select.',
    )
  } else {
    console.log(
      `  RTT base ${baseRtt.toFixed(0)} ms → MIXTO.\n` +
        '  Hay latencia de red apreciable y además margen para paralelizar.\n' +
        '  Ataca las dos: pooler/región + Promise.all.',
    )
  }
  console.log('')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })