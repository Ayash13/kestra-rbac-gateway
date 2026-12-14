import fs from 'node:fs';
import path from 'node:path';

export function loadConfig(overrides = {}) {
  const envFile = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(envFile);
  }

  const env = { ...process.env, ...overrides };

  const config = {
    port: Number(env.PORT || 3000),
    host: env.HOST || '0.0.0.0',
    nodeEnv: env.NODE_ENV || 'development',
    logLevel: env.LOG_LEVEL || 'info',
    kestraUrl: (env.KESTRA_URL || 'http://localhost:8080').replace(/\/+$/, ''),
    kestraBasicUser: env.KESTRA_BASIC_USER || 'admin@kestra.io',
    kestraBasicPass: env.KESTRA_BASIC_PASS || 'Admin1234',
    jwtSecret: env.JWT_SECRET || 'dev-insecure-jwt-secret-change-in-production',
    cookieSecure: String(env.COOKIE_SECURE || 'false').toLowerCase() === 'true',
    dbPath: env.DB_PATH || './data/gateway.db',
    seedAdminEmail: env.SEED_ADMIN_EMAIL || 'superadmin@company.local',
    seedAdminPass: env.SEED_ADMIN_PASS || 'SuperAdmin123!',
    sessionTtlSeconds: Number(env.SESSION_TTL_SECONDS || 60 * 60 * 12)
  };

  if (config.nodeEnv === 'production') {
    if (!env.JWT_SECRET || config.jwtSecret.length < 24) {
      throw new Error('JWT_SECRET must be set and at least 24 characters in production');
    }
    if (!env.KESTRA_BASIC_USER || !env.KESTRA_BASIC_PASS) {
      throw new Error('KESTRA_BASIC_USER and KESTRA_BASIC_PASS must be set in production');
    }
  }

  return config;
}
