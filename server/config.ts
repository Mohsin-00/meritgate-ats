import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface Config {
  production: boolean;
  port: number;
  host: string;
  dataDir: string;
  dbPath: string;
  /** 32-byte master key; field encryption and audit keys are derived from it. */
  masterKey: Buffer;
  secureCookies: boolean;
  trustProxy: number;
  scryptN: number;
  rateLimits: boolean;
}

function parseKey(raw: string): Buffer {
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('MERITGATE_KEY must be 32 bytes, as 64 hex characters or base64.');
  }
  return key;
}

function loadMasterKey(production: boolean, dataDir: string): Buffer {
  const fromEnv = process.env.MERITGATE_KEY?.trim();
  if (fromEnv) return parseKey(fromEnv);
  if (production) {
    throw new Error(
      'MERITGATE_KEY is required in production. Generate one with: ' +
        `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
    );
  }
  const keyFile = path.join(dataDir, 'dev.key');
  if (!fs.existsSync(keyFile)) {
    fs.writeFileSync(keyFile, randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return parseKey(fs.readFileSync(keyFile, 'utf8').trim());
}

export function loadConfig(): Config {
  const production =
    process.env.NODE_ENV === 'production' || process.argv.includes('--production');
  const dataDir = path.resolve(process.env.DATA_DIR || 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  return {
    production,
    port: Number(process.env.PORT) || 3000,
    host: process.env.HOST || (production ? '0.0.0.0' : '127.0.0.1'),
    dataDir,
    dbPath: path.join(dataDir, 'meritgate.db'),
    masterKey: loadMasterKey(production, dataDir),
    secureCookies: production && process.env.COOKIE_SECURE !== 'false',
    trustProxy: Number(process.env.TRUST_PROXY) || 0,
    scryptN: 2 ** 15,
    rateLimits: true,
  };
}
