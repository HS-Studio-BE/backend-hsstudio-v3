// Turns the migrations into one SQL file, for a database the app can't
// migrate itself (phpMyAdmin > Import, on an empty database):
//   pnpm export:schema
//
// Writes release/hsstudio-schema.sql: every migration's statements, plus the
// rows drizzle keeps in __drizzle_migrations (same hash and time it would
// write), so an app started later with RUN_MIGRATIONS=true sees them as done
// and only runs newer ones.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const folder = path.join(root, 'migrations');
const out = path.join(root, 'release', 'hsstudio-schema.sql');
const journal = JSON.parse(fs.readFileSync(path.join(folder, 'meta', '_journal.json'), 'utf8'));

const lines = [
  '-- HS Studio tables, from scripts/export-schema.mjs',
  `-- ${new Date().toISOString()}`,
  'SET NAMES utf8mb4;',
  '',
  'CREATE TABLE IF NOT EXISTS `__drizzle_migrations` (',
  '  `id` serial primary key,',
  '  `hash` text not null,',
  '  `created_at` bigint',
  ');',
  '',
];
for (const entry of journal.entries) {
  const query = fs.readFileSync(path.join(folder, `${entry.tag}.sql`), 'utf8');
  const hash = crypto.createHash('sha256').update(query).digest('hex');
  lines.push(`-- ${entry.tag}`);
  for (const statement of query.split('--> statement-breakpoint')) {
    const s = statement.trim();
    if (s) lines.push(s.endsWith(';') ? s : `${s};`);
  }
  lines.push(`INSERT INTO \`__drizzle_migrations\` (\`hash\`, \`created_at\`) VALUES ('${hash}', ${entry.when});`, '');
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
console.log(`Wrote ${path.relative(root, out)}: ${journal.entries.length} migrations`);
