// Forgot a staff password (also the owner's)? On the computer where PrintHub is kept, in the
// server folder:
//   npm run reset-password                 lists the usernames
//   npm run reset-password -- reuben       gives reuben a new password and prints it
// With the built-in database, stop PrintHub first: two programs must not open it together.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { config, usingPostgres } from '../src/config.js';

if (!usingPostgres) {
  const running = await fetch(`http://127.0.0.1:${config.port}/api/health`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok).catch(() => false);
  if (running) {
    console.error('\nPrintHub is running. Stop it first (Ctrl+C in its window), run this again, then start PrintHub.\n');
    process.exit(1);
  }
}

const { all, get, run, pool } = await import('../src/db.js');
const { migrate } = await import('../src/schema.js');
await migrate();

const username = String(process.argv[2] || '').trim().toLowerCase();
const staff = username ? await get('SELECT id, name, username FROM staff WHERE username = $1', [username]) : null;
if (!staff) {
  const list = await all('SELECT username, name, role, active FROM staff ORDER BY id');
  console.log(username ? `\nThere is no staff member "${username}".` : '');
  console.log(list.length ? 'Usernames:' : 'There are no staff yet: open the staff side to make the owner account.');
  for (const s of list) console.log(`  ${s.username}  (${s.name}, ${s.role}${s.active ? '' : ', switched off'})`);
  if (list.length) console.log('\nRun: npm run reset-password -- USERNAME\n');
} else {
  // No letters or numbers that look alike.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const password = Array.from({ length: 12 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  await run('UPDATE staff SET password_hash = $1, active = TRUE, updated_at = now() WHERE id = $2', [await bcrypt.hash(password, 10), staff.id]);
  await run(`INSERT INTO staff_events (staff_id, target_staff_id, kind, data) VALUES ($1, $1, 'password', $2)`, [staff.id, { by: 'reset on the computer' }]);
  console.log(`\nNew password for ${staff.name} (${staff.username}):\n\n    ${password}\n\nLog in with it, then change it under Staff.\n`);
}
await pool.end();
