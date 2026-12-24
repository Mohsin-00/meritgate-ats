/** Test harness: a real server on a temporary database, with one cookie jar per client. */
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './app.ts';
import type { Config } from './config.ts';
import { Context } from './context.ts';
import { hashPassword } from './crypto.ts';

export const PASSWORD = 'Correct-Horse-42';

export interface Reply {
  status: number;
  // Tests read whatever shape the endpoint under test returns.
  body: any;
  headers: Headers;
}

export class Client {
  cookie = '';
  private readonly base: string;
  constructor(base: string) {
    this.base = base;
  }
  async send(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
    const response = await fetch(`${this.base}/api${url}`, {
      method,
      headers: {
        'X-Requested-With': 'meritgate', 'Content-Type': 'application/json',
        ...(this.cookie ? { Cookie: this.cookie } : {}), ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const set = response.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0];
    const text = await response.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON: CSV, calendar and HTML responses are compared as text.
    }
    return { status: response.status, body: parsed, headers: response.headers };
  }
  get = (url: string) => this.send('GET', url);
  post = (url: string, body: unknown = {}) => this.send('POST', url, body);
}

export async function startTestServer(overrides: Partial<Config> = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'meritgate-test-'));
  const ctx = new Context({
    production: false, port: 0, host: '127.0.0.1', dataDir, dbPath: path.join(dataDir, 'test.db'),
    masterKey: randomBytes(32), secureCookies: false, trustProxy: 0, scryptN: 2 ** 10, rateLimits: false, ...overrides,
  });
  const server = createApp(ctx).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const addUser = async (id: string, role: string, email = `${id}@example.test`): Promise<void> => {
    ctx.db.run(
      `INSERT INTO users (id, email, name, role, department, password_hash, created_at) VALUES (?, ?, ?, ?, 'Dept', ?, ?)`,
      id, email, `Name ${id}`, role, await hashPassword(PASSWORD, 2 ** 10), ctx.now(),
    );
  };
  return {
    ctx,
    addUser,
    guest: () => new Client(base),
    async signIn(id: string, role: string): Promise<Client> {
      await addUser(id, role);
      const client = new Client(base);
      const reply = await client.post('/auth/login', { email: `${id}@example.test`, password: PASSWORD });
      if (reply.status !== 200) throw new Error(`Test sign-in failed: ${JSON.stringify(reply.body)}`);
      return client;
    },
    async stop(): Promise<void> {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      ctx.db.close();
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export const jobInput = (overrides = {}) => ({
  title: 'Backend Engineer', department: 'Engineering', location: 'Lahore', employmentType: 'Full-Time',
  compensationRange: 'PKR 200,000', status: 'open', openings: 1, minYears: 2, closesAt: null,
  duties: ['Build APIs', 'Review code'], requiredSkills: ['Node.js', 'SQL'], educationRequirement: 'BS or equivalent',
  interviewQuestions: ['a', 'b'].map((id) => ({
    id, category: 'Behavioral', prompt: `Tell us about project ${id}`, anchor1: 'Weak answer', anchor3: 'Fair answer', anchor5: 'Great answer',
  })),
  ...overrides,
});

export const applicationInput = (jobId: string, overrides = {}) => ({
  jobId, yearsExperience: 3, skills: ['Node.js', 'SQL'], educationSummary: 'BS Computer Science, Example University 2021',
  workSummary: 'Ayesha Noor built billing APIs at scale. Reach me at ayesha@home.test or +92 300 1234567.',
  screeningAnswers: [], source: 'LinkedIn',
  identity: {
    fullName: 'Ayesha Noor', email: 'ayesha@home.test', phone: '+92 300 1234567', university: 'Example University', graduationYear: '2021',
  },
  ...overrides,
});
