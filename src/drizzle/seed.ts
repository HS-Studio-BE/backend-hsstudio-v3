import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/mysql2';
import { eq, sql } from 'drizzle-orm';
import * as mysql from 'mysql2/promise';
import sharp from 'sharp';
import * as schema from './schema';
import type { Body, Localized } from '../blog/blog.types';

/**
 * Fills the blog with the posts the frontend had as local data
 * (seed-data/blog.json, a snapshot of its src/api/blog.js): the venues,
 * artists, photos and posts, all published. Run it again and it updates them
 * by slug (and photos by src), so it's safe to repeat.
 *
 * The photos are still the frontend's portfolio photos ("asset:..."); their
 * width and height are read from FRONTEND_ASSETS when that folder is there.
 */

interface SeedData {
  venues: { slug: string; name: string; city: string; type?: Localized; url?: string; about?: Localized }[];
  artists: { slug: string; name: string; role: string; genres: string[]; about: Localized }[];
  posts: {
    slug: string;
    type: schema.PostType;
    date: string;
    readMin: number | null;
    venue: string | null;
    artist: string | null;
    tags: string[];
    title: Localized;
    excerpt: Localized;
    photos: { src: string; large: string }[];
    body: Body;
  }[];
}

const data = JSON.parse(readFileSync(join(__dirname, 'seed-data', 'blog.json'), 'utf8')) as SeedData;
const assets = resolve(process.env.FRONTEND_ASSETS ?? join(__dirname, '..', '..', '..', 'frontend-hsstudio-v3', 'src', 'assets'));

async function measure(src: string): Promise<{ width: number | null; height: number | null }> {
  const file = join(assets, src.replace(/^asset:/, ''));
  if (!src.startsWith('asset:') || !existsSync(file)) return { width: null, height: null };
  const { width, height } = await sharp(file).metadata();
  return { width: width ?? null, height: height ?? null };
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const connection = await mysql.createConnection({ uri: url });
  const db = drizzle({ client: connection, mode: 'default', schema });

  try {
    console.log('📍 Seeding the blog...');

    for (const v of data.venues) {
      const values = { name: v.name, city: v.city, type: v.type ?? null, url: v.url ?? null, about: v.about ?? null };
      await db.insert(schema.venue).values({ slug: v.slug, ...values }).onDuplicateKeyUpdate({ set: values });
    }
    for (const a of data.artists) {
      const values = { name: a.name, role: a.role, genres: a.genres, about: a.about };
      await db.insert(schema.artist).values({ slug: a.slug, ...values }).onDuplicateKeyUpdate({ set: values });
    }

    const venueId = new Map((await db.select().from(schema.venue)).map((v) => [v.slug, v.id]));
    const artistId = new Map((await db.select().from(schema.artist)).map((a) => [a.slug, a.id]));

    // Each photo once, however many posts use it
    const photoSrcs = new Map<string, string>();
    for (const p of data.posts) for (const ph of p.photos) photoSrcs.set(ph.src, ph.large);
    for (const [src, large] of photoSrcs) {
      const size = await measure(src);
      await db.insert(schema.photo).values({ src, large, ...size }).onDuplicateKeyUpdate({ set: { large, ...size } });
    }
    const photoId = new Map((await db.select().from(schema.photo)).map((ph) => [ph.src, ph.id]));

    for (const p of data.posts) {
      const values = {
        type: p.type,
        status: 'published' as const,
        date: p.date,
        readMin: p.readMin,
        venueId: p.venue ? (venueId.get(p.venue) ?? null) : null,
        artistId: p.artist ? (artistId.get(p.artist) ?? null) : null,
        tags: p.tags,
        title: p.title,
        excerpt: p.excerpt,
        body: p.body,
      };
      await db.insert(schema.post).values({ slug: p.slug, ...values }).onDuplicateKeyUpdate({ set: values });
      const [{ id }] = await db.select({ id: schema.post.id }).from(schema.post).where(eq(schema.post.slug, p.slug));

      await db.delete(schema.postPhoto).where(eq(schema.postPhoto.postId, id));
      if (p.photos.length) {
        await db.insert(schema.postPhoto).values(
          p.photos.map((ph, position) => ({ postId: id, position, photoId: photoId.get(ph.src)! })),
        );
      }
    }

    const [{ count }] = await db.select({ count: sql<number>`count(*)` }).from(schema.post);
    console.log(`✅ ${data.venues.length} venues, ${data.artists.length} artists, ${photoSrcs.size} photos, ${count} posts\n`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error('❌ Seeding failed:', error);
  process.exit(1);
});
