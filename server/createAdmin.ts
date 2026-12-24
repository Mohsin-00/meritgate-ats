/** Creates an HR admin from the terminal: npm run create-admin */
import { createInterface } from 'node:readline/promises';
import { passwordProblems } from '../src/shared/workflow.ts';
import { loadConfig } from './config.ts';
import { Context, HttpError } from './context.ts';
import { hashPassword, newId } from './crypto.ts';
import * as schema from './schemas.ts';

/** With `onlyFirst`, refuses once the workspace has an HR admin, even if two people try at the same moment. */
export async function createAdmin(
  ctx: Context, input: { email: string; name: string; password: string }, onlyFirst = false,
): Promise<string> {
  const email = schema.email.parse(input.email);
  const problems = passwordProblems(input.password, email, input.name);
  if (problems.length) throw new Error(`Password is too weak: ${problems.join('; ')}.`);
  const passwordHash = await hashPassword(input.password, ctx.config.scryptN);
  const id = newId('usr');
  ctx.db.tx(() => {
    if (onlyFirst && ctx.hasAdmin()) throw new HttpError(409, 'This workspace already has an HR admin. Sign in instead.');
    if (ctx.db.get('SELECT 1 FROM users WHERE email = ?', email)) {
      throw new HttpError(409, 'That email already has a candidate account. Use a different email for HR.', { email: 'Already registered.' });
    }
    ctx.db.run(
      `INSERT INTO users (id, email, name, role, department, password_hash, created_at) VALUES (?, ?, ?, 'hr_admin', 'Human Resources', ?, ?)`,
      id, email, input.name.trim(), passwordHash, ctx.now(),
    );
    ctx.audit(null, { action: 'team.admin_created', target: input.name.trim() });
  });
  return id;
}

if (import.meta.main) {
  const ctx = new Context(loadConfig());
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const name = await prompt.question('Full name: ');
    const email = await prompt.question('Email: ');
    const password = await prompt.question('Password (visible while typing): ');
    await createAdmin(ctx, { name, email, password });
    console.log('HR admin created. You can now sign in.');
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  } finally {
    prompt.close();
    ctx.db.close();
  }
}
