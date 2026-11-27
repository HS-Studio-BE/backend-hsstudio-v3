import { drizzle } from 'drizzle-orm/mysql2';
import * as mysql from 'mysql2/promise';
import * as schema from '../drizzle/schema';
import { hashPassword } from '../auth/auth.service';

/**
 * Makes the account that may sign in, or sets a new password on it:
 * ADMIN_EMAIL, ADMIN_PASSWORD and (optionally) ADMIN_NAME from the env file.
 * Remove ADMIN_PASSWORD from the file again once it has run.
 */
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || 'HS Studio';
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  if (!email || !password) throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD');
  if (password.length < 12) throw new Error('Use a password of at least 12 characters');

  const connection = await mysql.createConnection({ uri: process.env.DATABASE_URL });
  try {
    const db = drizzle({ client: connection, mode: 'default', schema });
    const values = { name, password: await hashPassword(password), active: true };
    await db.insert(schema.user).values({ email, ...values }).onDuplicateKeyUpdate({ set: values });
    console.log(`✅ ${email} can sign in`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('❌', error instanceof Error ? error.message : error);
  process.exit(1);
});
