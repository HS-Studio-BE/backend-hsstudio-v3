import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/mysql2';
import { migrate } from 'drizzle-orm/mysql2/migrator';
import * as mysql from 'mysql2/promise';
import { join } from 'path';

// The migrations/ folder next to dist/ (dist/drizzle/migrate-on-start.js)
const MIGRATIONS_FOLDER = join(__dirname, '..', '..', 'migrations');

/**
 * Runs the migrations the database hasn't had yet, before the app starts,
 * when RUN_MIGRATIONS=true. Meant for hosting where the database can only be
 * reached from the server itself (localhost), so `pnpm db:migrate`
 * can't run from a PC: a new release migrates its own database on start.
 * Drizzle's __drizzle_migrations table keeps track, as with db:migrate.
 * A failed migration stops the start, so the app never runs on a database
 * it doesn't match.
 */
export async function migrateOnStart(): Promise<void> {
  if (process.env.RUN_MIGRATIONS !== 'true') return;

  const logger = new Logger('Migrations');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');

  const connection = await mysql.createConnection({ uri: url });
  try {
    logger.log(`Running migrations from ${MIGRATIONS_FOLDER}`);
    await migrate(drizzle({ client: connection }), {
      migrationsFolder: MIGRATIONS_FOLDER,
    });
    logger.log('Database is up to date');
  } finally {
    await connection.end();
  }
}
