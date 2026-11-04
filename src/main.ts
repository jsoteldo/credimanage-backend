import { NestFactory } from '@nestjs/core';
import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { AppModule } from './app.module';

export function buildAllowedOrigins(
  envFrontendUrl = process.env.FRONTEND_URL,
): (string | RegExp)[] {
  // Permitir orígenes de producción (Vercel), Capacitor Android, desarrollo local y orígenes configurados en variables de entorno
  const allowedOrigins: (string | RegExp)[] = [
    'https://credimanage-frontend.vercel.app',
    'https://localhost', // Origen por defecto de WebView en Capacitor Android
    'capacitor://localhost', // Esquema alternativo Capacitor
    'http://localhost',
    'http://localhost:3000',
    'http://localhost:5173',
    'https://credimanage-frontend-5u4rn8f0j-credimanage.vercel.app',
    /\.vercel\.app$/,
  ];

  if (envFrontendUrl) {
    envFrontendUrl.split(',').forEach((origin) => {
      const trimmed = origin.trim();
      if (trimmed && trimmed !== '*' && !allowedOrigins.includes(trimmed)) {
        allowedOrigins.push(trimmed);
      }
    });
  }

  return allowedOrigins;
}

export function buildCorsOptions(
  envFrontendUrl = process.env.FRONTEND_URL,
): CorsOptions {
  return {
    origin: buildAllowedOrigins(envFrontendUrl),
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'Origin',
      'X-Requested-With',
    ],
    credentials: true, // Obligatorio si manejarás cookies o envías el JWT en las cabeceras
    preflightContinue: false,
    optionsSuccessStatus: 204,
  };
}

async function bootstrap() {
  try {
    const app = await NestFactory.create(AppModule);

    // Habilitar CORS (incluyendo preflight OPTIONS) antes de cualquier middleware de rutas
    app.enableCors(buildCorsOptions());

    // Compatibilidad: Si la petición no incluye el prefijo /crediApi (excepto / y /health),
    // reescribir internamente la URL para que no arroje 404
    app.use((req: any, res: any, next: any) => {
      const urlPath = (req.url || '').split('?')[0];
      if (
        !urlPath.startsWith('/crediApi') &&
        urlPath !== '/' &&
        urlPath !== '/health'
      ) {
        req.url =
          '/crediApi' + (req.url.startsWith('/') ? req.url : '/' + req.url);
      }
      next();
    });

    // Cierre limpio de conexiones y pools al recibir SIGTERM en Google Cloud Run
    app.enableShutdownHooks();

    const port = process.env.PORT || 8080;
    await app.listen(port, '0.0.0.0');
    console.log(`🚀 Aplicación arrancada correctamente en el puerto ${port}`);
  } catch (error) {
    console.error('🔥 ERROR FATAL AL ARRANCAR NESTJS:', error);
    process.exit(1);
  }
}

if (process.env.NODE_ENV !== 'test') {
  void bootstrap();
}
