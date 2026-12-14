import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRIDGE_FILE = path.resolve(__dirname, '../public/ui-bridge.js');

export function generateUiBridgeScript() {
  return fs.readFileSync(BRIDGE_FILE, 'utf8');
}
