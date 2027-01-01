// Only ONE program may open the built-in database. Two at the same time (the start file
// double-clicked twice, or reset-password while PrintHub runs) break the database files.
//
// The lock is a small private channel with a name made from the data folder. The computer
// removes it when the program ends, also after a crash or a power cut, so it never stays
// behind and blocks the next start (a lock FILE would).
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

function channelName(dir) {
  let real = fs.realpathSync(dir);
  if (process.platform === 'win32') real = real.toLowerCase();
  const id = crypto.createHash('sha256').update(real).digest('hex').slice(0, 24);
  return process.platform === 'win32' ? `\\\\.\\pipe\\printhub-${id}` : path.join(os.tmpdir(), `printhub-${id}.sock`);
}

const listen = (name) => new Promise((resolve, reject) => {
  const s = net.createServer((c) => c.destroy());
  s.once('error', reject);
  s.listen(name, () => {
    s.unref(); // does not keep the program running
    resolve(s);
  });
});

const answers = (name) => new Promise((resolve) => {
  const c = net.connect(name);
  c.once('connect', () => (c.destroy(), resolve(true)));
  c.once('error', () => resolve(false));
});

// Takes the lock, or throws with code 'IN_USE'. Waits a moment first: after a restart the
// old program may still be closing.
export async function onlyOne(dir, waitMs = 6000) {
  const name = channelName(dir);
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      return await listen(name);
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      // Mac and Linux keep the name after a crash: when nobody answers, it is free.
      if (process.platform !== 'win32' && !(await answers(name))) {
        fs.rmSync(name, { force: true });
        continue;
      }
      if (Date.now() >= until) throw Object.assign(new Error('PrintHub is already running on this data folder.'), { code: 'IN_USE' });
      await new Promise((r) => setTimeout(r, 300));
    }
  }
}
