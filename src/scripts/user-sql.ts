import * as mysql from 'mysql2/promise';
import { createInterface } from 'node:readline';
import { hashPassword } from '../auth/auth.service';

/**
 * Prints the SQL that makes the account that may sign in (or sets a new
 * password on it), for a database this machine can't reach: paste it into
 * phpMyAdmin's SQL tab. `pnpm user:sql`
 *
 * Asks for the email and password here (the password isn't shown while
 * typing and never lands in a file); only its argon2id hash is printed.
 */
function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Echo nothing while the password is typed
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s) => {
      if (s.includes(question)) process.stdout.write(s);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer);
    }),
  );
}

async function main() {
  const email = (await ask('Email: ')).trim().toLowerCase();
  const name = (await ask('Name (Enter for HS Studio): ')).trim() || 'HS Studio';
  const password = await ask('Password (at least 12 characters): ', true);
  if (!email.includes('@')) throw new Error('That is not an email address');
  if (password.length < 12) throw new Error('Use a password of at least 12 characters');

  const hash = await hashPassword(password);
  const sql = mysql.format(
    'INSERT INTO `user` (`EMAIL`, `NAME`, `PASSWORD`, `ACTIVE`) VALUES (?, ?, ?, 1) ' +
      'ON DUPLICATE KEY UPDATE `NAME` = VALUES(`NAME`), `PASSWORD` = VALUES(`PASSWORD`), `ACTIVE` = 1;',
    [email, name, hash],
  );
  console.log('\nPaste this into phpMyAdmin > SQL on the production database:\n');
  console.log(sql);
}

main().catch((error) => {
  console.error('❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
