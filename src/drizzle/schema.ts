import {
  mysqlTable,
  bigint,
  boolean,
  date,
  index,
  int,
  json,
  primaryKey,
  smallint,
  text,
  timestamp,
  varchar,
} from 'drizzle-orm/mysql-core';
import type { Body, Localized } from '../blog/blog.types';

/**
 * The blog. Every text is stored in both languages as { nl, en } (a JSON
 * column), and the API hands out just the one asked for.
 */

// A venue a post took place at, reusable across posts. The type and the
// text about it are optional (a photo post only names the place).
export const venue = mysqlTable('venue', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  slug: varchar('SLUG', { length: 120 }).notNull().unique('idx_venue_slug_unique'),
  name: varchar('NAME', { length: 255 }).notNull(),
  city: varchar('CITY', { length: 255 }).notNull(),
  type: json('TYPE').$type<Localized>(),
  url: varchar('URL', { length: 500 }),
  about: json('ABOUT').$type<Localized>(),
});

// An artist a story is about, reusable across posts.
export const artist = mysqlTable('artist', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  slug: varchar('SLUG', { length: 120 }).notNull().unique('idx_artist_slug_unique'),
  name: varchar('NAME', { length: 255 }).notNull(),
  role: varchar('ROLE', { length: 120 }).notNull(),
  genres: json('GENRES').$type<string[]>().notNull(),
  about: json('ABOUT').$type<Localized>().notNull(),
});

// A photo. `src` is the web size, `large` the full size for the lightbox:
// for now paths into the frontend's assets ("asset:prtf-night/..."), later
// the addresses of uploaded files. Width and height let the editor suggest
// a tall or wide place in a collage.
export const photo = mysqlTable('photo', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  src: varchar('SRC', { length: 500 }).notNull().unique('idx_photo_src_unique'),
  large: varchar('LARGE', { length: 500 }).notNull(),
  width: int('WIDTH'),
  height: int('HEIGHT'),
  alt: json('ALT').$type<Localized>(),
  // Where an uploaded photo's files are stored ("blog/<id>": <id>.webp and
  // <id>-large.webp); empty for the frontend's own assets
  storageKey: varchar('STORAGE_KEY', { length: 255 }),
  createdAt: timestamp('CREATED_AT').defaultNow().notNull(),
});

export const POST_TYPES = ['journal', 'story', 'photo'] as const;
export type PostType = (typeof POST_TYPES)[number];
export const POST_STATUSES = ['draft', 'published'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const post = mysqlTable(
  'post',
  {
    id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
    slug: varchar('SLUG', { length: 160 }).notNull().unique('idx_post_slug_unique'),
    type: varchar('TYPE', { length: 20 }).$type<PostType>().notNull(),
    status: varchar('STATUS', { length: 20 }).$type<PostStatus>().default('draft').notNull(),
    date: date('DATE', { mode: 'string' }).notNull(),
    readMin: smallint('READ_MIN'),
    venueId: bigint('VENUE_ID', { mode: 'number' }).references(() => venue.id, {
      onDelete: 'set null',
    }),
    artistId: bigint('ARTIST_ID', { mode: 'number' }).references(() => artist.id, {
      onDelete: 'set null',
    }),
    tags: json('TAGS').$type<string[]>().notNull(),
    title: json('TITLE').$type<Localized>().notNull(),
    excerpt: json('EXCERPT').$type<Localized>().notNull(),
    // The blocks in order: paragraphs, quotes, photos, or a story's collage
    // row by row (see blog.types.ts). Photos in it are indexes into the
    // post's photos (post_photo.POSITION).
    body: json('BODY').$type<Body>().notNull(),
    createdAt: timestamp('CREATED_AT').defaultNow().notNull(),
    updatedAt: timestamp('UPDATED_AT').defaultNow().onUpdateNow().notNull(),
  },
  (table) => [index('idx_post_status_date').on(table.status, table.date)],
);

// A post's photos in order; the first is its cover.
export const postPhoto = mysqlTable(
  'post_photo',
  {
    postId: bigint('POST_ID', { mode: 'number' })
      .notNull()
      .references(() => post.id, { onDelete: 'cascade' }),
    position: smallint('POSITION').notNull(),
    photoId: bigint('PHOTO_ID', { mode: 'number' })
      .notNull()
      .references(() => photo.id, { onDelete: 'restrict' }),
  },
  (table) => [primaryKey({ columns: [table.postId, table.position] })],
);

// Who may sign in and write the blog. Accounts are made (or their password
// reset) with `pnpm user:dev` / `pnpm user`, not through the API.
export const user = mysqlTable('user', {
  id: bigint('ID', { mode: 'number' }).autoincrement().notNull().primaryKey(),
  email: varchar('EMAIL', { length: 255 }).notNull().unique('idx_user_email_unique'),
  name: varchar('NAME', { length: 120 }).notNull(),
  password: varchar('PASSWORD', { length: 255 }).notNull(),
  active: boolean('ACTIVE').default(true).notNull(),
  createdAt: timestamp('CREATED_AT').defaultNow().notNull(),
});

// The AI helper's writing reference per language: style notes and example
// texts in the owner's own voice. Without a row, the built-in one is used.
export const aiStyle = mysqlTable('ai_style', {
  language: varchar('LANGUAGE', { length: 2 }).notNull().primaryKey(),
  notes: text('NOTES').notNull(),
  examples: json('EXAMPLES').$type<string[]>().notNull(),
  updatedAt: timestamp('UPDATED_AT').defaultNow().onUpdateNow().notNull(),
});
