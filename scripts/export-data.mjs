// Exports the blog's content from a database to an SQL file, to import into
// another one (phpMyAdmin > Import) when that one can't be reached from here:
//   pnpm export:data          (from the database in .env.dev)
//
// Writes release/hsstudio-data.sql with the venues, artists, photos, posts
// and writing styles. The tables themselves come from the migrations (the
// API runs them on start with RUN_MIGRATIONS=true), so import this after
// the API has started once. Accounts are left out: make the admin account
// with `pnpm user:sql`, which never puts a password in a file.
//
// Photo addresses that point at this machine's uploads folder are rewritten
// to where the API hands them out from the bucket: PHOTOS_URL, by default
// https://api.hsstudio.be/photos (upload the files themselves to the bucket
// under the same keys, blog/<name>.webp).
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'release', 'hsstudio-data.sql');
const LOCAL = /^https?:\/\/localhost(:\d+)?\/uploads\//;
const PHOTOS_URL = (process.env.PHOTOS_URL || 'https://api.hsstudio.be/photos').replace(/\/$/, '');

// Parents before the tables that point at them
const TABLES = ['venue', 'artist', 'photo', 'post', 'post_photo', 'ai_style'];

const db = await mysql.createConnection({ uri: process.env.DATABASE_URL, dateStrings: true });

const value = (v) => {
  if (typeof v === 'string') return v.replace(LOCAL, `${PHOTOS_URL}/`);
  // JSON columns come back as objects: back to their text
  if (v && typeof v === 'object' && !Buffer.isBuffer(v)) return JSON.stringify(v).replace(/https?:\/\/localhost(:\d+)?\/uploads\//g, `${PHOTOS_URL}/`);
  return v;
};

const lines = [
  '-- HS Studio blog content, from scripts/export-data.mjs',
  `-- ${new Date().toISOString()}`,
  'SET NAMES utf8mb4;',
  'SET FOREIGN_KEY_CHECKS = 0;',
  '',
];
const counts = {};
for (const table of TABLES) {
  const [rows] = await db.query('SELECT * FROM ??', [table]);
  counts[table] = rows.length;
  lines.push(`DELETE FROM \`${table}\`;`);
  if (!rows.length) continue;
  const columns = Object.keys(rows[0]);
  for (const row of rows) {
    lines.push(db.format('INSERT INTO ?? (??) VALUES (?);', [table, columns, columns.map((c) => value(row[c]))]));
  }
  lines.push('');
}
lines.push('SET FOREIGN_KEY_CHECKS = 1;', '');
await db.end();

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
const left = lines.filter((l) => /localhost/.test(l)).length;
console.log(`Exported to ${path.relative(root, out)}:`, Object.entries(counts).map(([t, n]) => `${t} ${n}`).join(', '));
if (left) console.warn(`${left} lines still mention localhost`);
