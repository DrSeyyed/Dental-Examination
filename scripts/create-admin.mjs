import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { db } from './runtime.mjs';
let quiet = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!quiet) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({
  input: process.stdin,
  output,
  terminal: process.stdin.isTTY,
});
try {
  const email = (await rl.question('Administrator email: '))
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('Invalid email');
  const first = (await rl.question('English first name: ')).trim();
  const last = (await rl.question('English last name: ')).trim();
  if (!first || !last) throw new Error('Both names are required');
  process.stdout.write('Password (12+ characters, hidden): ');
  quiet = true;
  const password = await rl.question('');
  quiet = false;
  process.stdout.write('\n');
  if (password.length < 12 || Buffer.byteLength(password) > 72)
    throw new Error(
      'Password must be 12+ characters and at most 72 UTF-8 bytes',
    );
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email))
    throw new Error('Account already exists. No account was changed.');
  const id = randomUUID(),
    now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(
      "INSERT INTO users (id,first_name,last_name,english_first_name,english_last_name,student_id,semester,university,email,mobile_number,password_hash,role,is_active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'admin',1,?,?)",
    ).run(
      id,
      first,
      last,
      first,
      last,
      'ADMIN-' + id.slice(0, 8),
      'N/A',
      'Administration',
      email,
      'N/A',
      bcrypt.hashSync(password, 12),
      now,
      now,
    );
    db.prepare('INSERT INTO audit_logs VALUES (?,?,?,?,?,?)').run(
      randomUUID(),
      id,
      'bootstrap_admin',
      'user',
      id,
      now,
    );
  })();
  console.log('Administrator created. Sign in through the application.');
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
