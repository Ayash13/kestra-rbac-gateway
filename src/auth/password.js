import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const BCRYPT_ROUNDS = 10;

export async function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

export function generateApiToken() {
  const randomPart = crypto.randomBytes(32).toString('hex');
  const rawToken = `krg_${randomPart}`;
  const prefix = rawToken.slice(0, 12);
  const hash = hashApiToken(rawToken);
  return { rawToken, prefix, hash };
}

export function hashApiToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
