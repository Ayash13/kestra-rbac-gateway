import Fastify from 'fastify';
import fastifyCookie from '@fastify/cookie';
import fastifyJwt from '@fastify/jwt';
import { loadConfig } from './config.js';
import { openDatabase } from './db/client.js';
import { createRepositories, seedDefaults } from './db/repositories.js';
import { createAuthMiddleware } from './auth/authMiddleware.js';
import { registerAuthRoutes } from './auth/authRoutes.js';
import { registerAdminRoutes } from './admin/adminRoutes.js';
import { createKestraClient } from './proxy/kestraClient.js';
import { registerKestraProxy } from './proxy/kestraProxy.js';

export async function buildApp(configOverrides = {}) {
  const config = loadConfig(configOverrides);
  const db = openDatabase(config.dbPath);
  const repos = createRepositories(db);
  await seedDefaults(repos, config);

  const fastify = Fastify({
    logger: config.nodeEnv === 'test' ? false : { level: config.logLevel },
    trustProxy: true
  });

  await fastify.register(fastifyCookie);
  await fastify.register(fastifyJwt, {
    secret: config.jwtSecret
  });

  const authenticate = createAuthMiddleware({ fastify, repos });
  const kestraClient = createKestraClient(config);

  fastify.get('/healthz', async () => ({ status: 'ok' }));

  registerAuthRoutes(fastify, { repos, config, authenticate });
  registerAdminRoutes(fastify, { repos, authenticate });

  await fastify.register(async function kestraProxyPlugin(scope) {
    registerKestraProxy(scope, { repos, kestraClient, authenticate });
  });

  fastify.addHook('onClose', async () => {
    db.close();
  });

  return { fastify, config, db, repos, kestraClient };
}
