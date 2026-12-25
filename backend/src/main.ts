import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { existsSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'artist-dev-secret-change-me')) {
    throw new Error('JWT_SECRET must be explicitly configured in production');
  }
  if (process.env.NODE_ENV === 'production' && (process.env.DB_SYNCHRONIZE || 'true') !== 'false') {
    throw new Error('DB_SYNCHRONIZE=false is required in production');
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const cfg = app.get(ConfigService);

  // 线上单服务部署：把前端打包产物放在 backend/public，由后端一起对外提供
  const publicDir = join(__dirname, '..', 'public');
  if (existsSync(publicDir)) {
    app.useStaticAssets(publicDir, { index: 'index.html' });
  }

  const allowedOrigins = (process.env.CORS_ORIGINS || '').split(',').map((value) => value.trim()).filter(Boolean);
  const isDev = process.env.NODE_ENV !== 'production';
  app.enableCors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      // 本地开发/测试网：放行 localhost / 127.0.0.1 任意端口，避免换地址打开页面就 Failed to fetch
      if (isDev && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(origin)) return callback(null, true);
      if (allowedOrigins.length) return callback(null, allowedOrigins.includes(origin));
      callback(null, isDev);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));

  const port = cfg.get<number>('port') || 8787;
  await app.listen(port, '0.0.0.0');
  console.log(`ARTIST backend listening on http://0.0.0.0:${port}`);
}
bootstrap();
