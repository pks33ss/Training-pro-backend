import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import * as express from 'express';
import compression from 'compression'; // 👈 CORREGIDO: Import por defecto
import { ValidationPipe } from '@nestjs/common';
import { warmupPrismaPool, startPrismaKeepalive } from './prisma/prisma-warmup'
import { PrismaService } from './prisma/prisma.service'

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // CORS (unificado: producción + desarrollo + Vercel)
  app.enableCors({
    origin: [
      'https://app.joinsportapp.com',
      'https://joinsportapp.com',
      'https://www.joinsportapp.com',
      'https://focuspm.es',
      'https://www.focuspm.es',
      'https://club-management-apk.vercel.app',
      /\.vercel\.app$/,
      'http://localhost:3001',
      'http://localhost:3000',
    ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // 👇 Compresión gzip
  app.use(
    compression({
      threshold: 1024, // Solo comprime si la respuesta es mayor a 1KB
      level: 6,        // Nivel de compresión
      filter: (req, res) => {
        if (req.headers['x-no-compression']) return false;
        if (res.getHeader('Content-Type') === 'text/event-stream') return false;
        return compression.filter(req, res);
      },
    }),
  );

  // Aumentar límite del body para imágenes base64
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Validación global
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
    }),
  );

  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');

    const prisma = app.get(PrismaService)
  await warmupPrismaPool(prisma)
  startPrismaKeepalive(prisma)

  console.log(`🚀 Application is running on port ${port}`);

setInterval(() => {
  const used = process.memoryUsage()
  console.log('🧠 Memoria:', {
    rss: Math.round(used.rss / 1024 / 1024) + ' MB',
    heapTotal: Math.round(used.heapTotal / 1024 / 1024) + ' MB',
    heapUsed: Math.round(used.heapUsed / 1024 / 1024) + ' MB',
  })
}, 60000)



}

bootstrap();