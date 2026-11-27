import { Injectable } from '@nestjs/common';
import { asc, desc, eq, inArray } from 'drizzle-orm';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { artist, photo, post, postPhoto, venue } from '../drizzle/schema';
import type { Lang, Localized } from './blog.types';

type PostRow = typeof post.$inferSelect;

// One text in `lang` (falling back to Dutch); anything else as it is.
const pick = (value: unknown, lang: Lang): unknown =>
  value && typeof value === 'object' && 'nl' in value
    ? ((value as Localized)[lang] ?? (value as Localized).nl)
    : value;

// A body block (or a row's piece) in `lang`, a row with all its pieces.
function localBlock(block: Record<string, unknown>, lang: Lang): Record<string, unknown> {
  const out: Record<string, unknown> = { ...block };
  if ('text' in block) out.text = pick(block.text, lang);
  if ('heading' in block) out.heading = pick(block.heading, lang);
  if (Array.isArray(block.items)) {
    out.items = block.items.map((item: Record<string, unknown>) => localBlock(item, lang));
  }
  return out;
}

/**
 * The published blog, in one language at a time, shaped the way the
 * frontend's pages read it (the same shape its local data had).
 */
@Injectable()
export class BlogService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** The published posts, newest first, numbered from the first on. */
  private async published(): Promise<(PostRow & { no: number })[]> {
    const rows = await this.db
      .select()
      .from(post)
      .where(eq(post.status, 'published'))
      .orderBy(desc(post.date), desc(post.id));
    return rows.map((row, i) => ({ ...row, no: rows.length - i }));
  }

  /** The posts' venues, artists and photos, looked up together. */
  private async related(rows: PostRow[]) {
    const ids = rows.map((row) => row.id);
    const venueIds = [...new Set(rows.map((row) => row.venueId).filter((id) => id != null))];
    const artistIds = [...new Set(rows.map((row) => row.artistId).filter((id) => id != null))];

    const [venues, artists, photos] = await Promise.all([
      venueIds.length ? this.db.select().from(venue).where(inArray(venue.id, venueIds)) : [],
      artistIds.length ? this.db.select().from(artist).where(inArray(artist.id, artistIds)) : [],
      ids.length
        ? this.db
            .select({ postId: postPhoto.postId, photo })
            .from(postPhoto)
            .innerJoin(photo, eq(photo.id, postPhoto.photoId))
            .where(inArray(postPhoto.postId, ids))
            .orderBy(asc(postPhoto.postId), asc(postPhoto.position))
        : [],
    ]);

    const photosOf = new Map<number, (typeof photo.$inferSelect)[]>();
    for (const { postId, photo: p } of photos) {
      photosOf.set(postId, [...(photosOf.get(postId) ?? []), p]);
    }
    return {
      venueOf: new Map(venues.map((v) => [v.id, v])),
      artistOf: new Map(artists.map((a) => [a.id, a])),
      photosOf,
    };
  }

  private localize(
    row: PostRow & { no: number },
    lang: Lang,
    { venueOf, artistOf, photosOf }: Awaited<ReturnType<BlogService['related']>>,
    withBody: boolean,
  ) {
    const v = row.venueId != null ? venueOf.get(row.venueId) : undefined;
    const a = row.artistId != null ? artistOf.get(row.artistId) : undefined;
    return {
      slug: row.slug,
      type: row.type,
      no: row.no,
      date: row.date,
      ...(row.readMin != null ? { readMin: row.readMin } : {}),
      tags: row.tags,
      title: pick(row.title, lang),
      excerpt: pick(row.excerpt, lang),
      photos: (photosOf.get(row.id) ?? []).map((p) => ({
        src: p.src,
        large: p.large,
        width: p.width,
        height: p.height,
        alt: p.alt ? pick(p.alt, lang) : null,
      })),
      ...(v
        ? { place: { name: v.name, city: v.city, type: pick(v.type, lang) ?? null, url: v.url, about: pick(v.about, lang) ?? null } }
        : {}),
      ...(a ? { artist: { name: a.name, role: a.role, genres: a.genres, about: pick(a.about, lang) } } : {}),
      ...(withBody
        ? { body: row.body.map((block) => localBlock(block as unknown as Record<string, unknown>, lang)) }
        : {}),
    };
  }

  /** The list: every published post without its body. */
  async getPosts(lang: Lang) {
    const rows = await this.published();
    const related = await this.related(rows);
    return rows.map((row) => this.localize(row, lang, related, false));
  }

  /** One post whole, and the posts either side of it; null if not found. */
  async getPost(slug: string, lang: Lang) {
    const rows = await this.published();
    const i = rows.findIndex((row) => row.slug === slug);
    if (i < 0) return null;
    const related = await this.related([rows[i]]);
    const brief = (row?: PostRow) => (row ? { slug: row.slug, type: row.type, title: pick(row.title, lang) } : null);
    return { post: this.localize(rows[i], lang, related, true), newer: brief(rows[i - 1]), older: brief(rows[i + 1]) };
  }

  /** Any post, a draft too, as the site would show it (for the editor); null if not found. */
  async preview(id: number, lang: Lang) {
    const [row] = await this.db.select().from(post).where(eq(post.id, id));
    if (!row) return null;
    const no = row.status === 'published' ? ((await this.published()).find((p) => p.id === id)?.no ?? 0) : 0;
    const related = await this.related([row]);
    return { post: this.localize({ ...row, no }, lang, related, true), newer: null, older: null };
  }
}
