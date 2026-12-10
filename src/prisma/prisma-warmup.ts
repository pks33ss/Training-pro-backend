// backend/src/prisma/prisma-warmup.ts
//
// Abre las conexiones del pool al arrancar y las mantiene vivas.
//
// Por qué: con Neon remoto cada handshake TLS cuesta varios viajes de
// ~116 ms. Un pool frío hace pagar ~750 ms al primer burst de peticiones
// (medido: SELECT 1 paralelo x10 = 871 ms en frío, 152 ms en caliente).
// pg cierra los clientes ociosos a los 10 s por defecto, así que sin
// keepalive ese coste vuelve en cada pausa de uso.

import { Logger } from '@nestjs/common'
import { PrismaService } from './prisma.service'

const logger = new Logger('PrismaWarmup')

const POOL_SIZE = Number(process.env.PG_POOL_MAX ?? 10)
// Por debajo del idleTimeoutMillis por defecto de pg (10 s).
const KEEPALIVE_MS = Number(process.env.PRISMA_KEEPALIVE_MS ?? 8_000)

/**
 * Fuerza la apertura de `size` conexiones simultáneas.
 * Cada query concurrente adquiere un cliente distinto del pool, así que
 * N queries en paralelo = N conexiones creadas y reutilizables después.
 */
export async function warmupPrismaPool(
  prisma: PrismaService,
  size: number = POOL_SIZE,
): Promise<void> {
  const t0 = Date.now()
  const results = await Promise.allSettled(
    Array.from({ length: size }, () => prisma.$queryRaw`SELECT 1`),
  )
  const ok = results.filter((r) => r.status === 'fulfilled').length
  const ms = Date.now() - t0
  if (ok === 0) {
    logger.error(`No se pudo calentar el pool (0/${size}) en ${ms} ms`)
    return
  }
  logger.log(`Pool caliente: ${ok}/${size} conexiones en ${ms} ms`)
}

/**
 * Mantiene las conexiones abiertas mientras la app está levantada.
 * Desactivable con PRISMA_KEEPALIVE=0 (p. ej. para dejar suspender Neon).
 * Devuelve la función de parada.
 */
export function startPrismaKeepalive(
  prisma: PrismaService,
  intervalMs: number = KEEPALIVE_MS,
  size: number = POOL_SIZE,
): () => void {
  if (process.env.PRISMA_KEEPALIVE === '0') {
    logger.log('Keepalive desactivado (PRISMA_KEEPALIVE=0)')
    return () => {}
  }

  const timer = setInterval(() => {
    void Promise.allSettled(
      Array.from({ length: size }, () => prisma.$queryRaw`SELECT 1`),
    ).catch(() => {})
  }, intervalMs)

  // No mantiene el proceso vivo si algo más ya ha terminado.
  timer.unref?.()

  logger.log(`Keepalive cada ${intervalMs} ms sobre ${size} conexiones`)
  return () => clearInterval(timer)
}