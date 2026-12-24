/** Lets whoever runs the server rescue a locked-out staff account: npm run reset-password */
import { createInterface } from 'node:readline/promises';
import { passwordProblems } from '../src/shared/workflow.ts';
import { loadConfig } from './config.ts';
import { Context } from './context.ts';
import { hashPassword } from './crypto.ts';

const ctx = new Context(loadConfig());
const prompt = createInterface({ input: process.stdin, output: process.stdout });
try {
  const email = (await prompt.question('Staff email: ')).trim();
  const user = ctx.db.get(`SELECT * FROM users WHERE email = ? AND role <> 'candidate'`, email);
  if (!user) throw new Error('No staff account uses that email.');
  const password = await prompt.question('New password (visible while typing): ');
  const problems = passwordProblems(password, user.email, user.name);
  if (problems.length) throw new Error(`Password is too weak: ${problems.join('; ')}.`);
  const passwordHash = await hashPassword(password, ctx.config.scryptN);
  ctx.db.tx(() => {
    ctx.db.run(
      `UPDATE users SET password_hash = ?, status = 'active', totp_enabled = 0, totp_secret = NULL, totp_last_step = 0 WHERE id = ?`,
      passwordHash, user.id,
    );
    ctx.db.run('DELETE FROM recovery_codes WHERE user_id = ?', user.id);
    ctx.db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
    ctx.db.run('DELETE FROM login_failures');
    ctx.audit(null, { action: 'team.password_reset_on_server', target: user.name });
  });
  console.log('Password changed. Two-factor sign-in is off for this account until it is set up again.');
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  prompt.close();
  ctx.db.close();
}
