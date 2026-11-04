import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { buildAllowedOrigins, buildCorsOptions } from './main';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(appController.getHello()).toBe('Hello World!');
    });
  });

  describe('CORS configuration (Android Capacitor & Vercel Web)', () => {
    let app: INestApplication;

    beforeEach(async () => {
      const moduleRef: TestingModule = await Test.createTestingModule({
        controllers: [AppController],
        providers: [AppService],
      }).compile();

      app = moduleRef.createNestApplication();
      app.enableCors(buildCorsOptions());
      await app.init();
    });

    afterEach(async () => {
      await app.close();
    });

    it('includes https://credimanage-frontend.vercel.app and https://localhost without using "*"', () => {
      const origins = buildAllowedOrigins('');
      expect(origins).toContain('https://credimanage-frontend.vercel.app');
      expect(origins).toContain('https://localhost');
      expect(origins).not.toContain('*');

      const options = buildCorsOptions('');
      expect(options.credentials).toBe(true);
      expect(options.origin).not.toBe('*');
    });

    it('extends allowedOrigins from FRONTEND_URL environment variable without duplicates or "*"', () => {
      const origins = buildAllowedOrigins(
        'https://custom.domain.com, https://localhost, *',
      );
      expect(origins).toContain('https://custom.domain.com');
      expect(origins.filter((o) => o === 'https://localhost')).toHaveLength(1);
      expect(origins).not.toContain('*');
    });

    it('allows preflight OPTIONS and requests from Android Capacitor origin (https://localhost)', async () => {
      const preflightRes = await request(app.getHttpServer())
        .options('/crediApi/auth/login')
        .set('Origin', 'https://localhost')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization')
        .expect(204);

      expect(preflightRes.headers['access-control-allow-origin']).toBe(
        'https://localhost',
      );
      expect(preflightRes.headers['access-control-allow-credentials']).toBe(
        'true',
      );
      expect(preflightRes.headers['access-control-allow-methods']).toContain(
        'POST',
      );
      expect(preflightRes.headers['access-control-allow-methods']).toContain(
        'OPTIONS',
      );

      const getRes = await request(app.getHttpServer())
        .get('/')
        .set('Origin', 'https://localhost')
        .expect(200);

      expect(getRes.headers['access-control-allow-origin']).toBe(
        'https://localhost',
      );
      expect(getRes.headers['access-control-allow-credentials']).toBe('true');
    });

    it('allows preflight OPTIONS and requests from Vercel production origin (https://credimanage-frontend.vercel.app)', async () => {
      const preflightRes = await request(app.getHttpServer())
        .options('/crediApi/auth/login')
        .set('Origin', 'https://credimanage-frontend.vercel.app')
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,authorization')
        .expect(204);

      expect(preflightRes.headers['access-control-allow-origin']).toBe(
        'https://credimanage-frontend.vercel.app',
      );
      expect(preflightRes.headers['access-control-allow-credentials']).toBe(
        'true',
      );

      const getRes = await request(app.getHttpServer())
        .get('/')
        .set('Origin', 'https://credimanage-frontend.vercel.app')
        .expect(200);

      expect(getRes.headers['access-control-allow-origin']).toBe(
        'https://credimanage-frontend.vercel.app',
      );
      expect(getRes.headers['access-control-allow-credentials']).toBe('true');
    });

    it('blocks unauthorized origins', async () => {
      const res = await request(app.getHttpServer())
        .options('/crediApi/auth/login')
        .set('Origin', 'https://unauthorized-domain.example.com')
        .set('Access-Control-Request-Method', 'POST')
        .expect(204);

      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});
