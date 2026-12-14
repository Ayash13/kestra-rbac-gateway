import { buildApp } from './app.js';

const { fastify, config } = await buildApp();

const shutdown = async (signal) => {
  fastify.log.info({ signal }, 'Shutting down gateway');
  await fastify.close();
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

await fastify.listen({ port: config.port, host: config.host });
