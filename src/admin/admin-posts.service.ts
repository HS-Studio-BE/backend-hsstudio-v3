import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray } from 'drizzle-orm';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { artist, photo, post, postPhoto, venue } from '../drizzle/schema';
import { checkBody } from '../blog/body.validate';
import type { CreatePostDto, UpdatePostDto } from './admin.dto';
import { isDuplicate } from './db-errors';

/** Writing the blog: posts in both languages at once, drafts included. */
@Injectable()
export class AdminPostsService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  /** Every post, newest first, with its cover. */
  async list() {
    return this.db
      .select({
        id: post.id,
        slug: post.slug,
        type: post.type,
        status: post.status,
        date: post.date,
        title: post.title,
        updatedAt: post.updatedAt,
        cover: photo.src,
      })
      .from(post)
      .leftJoin(postPhoto, and(eq(postPhoto.postId, post.id), eq(postPhoto.position, 0)))
      .leftJoin(photo, eq(photo.id, postPhoto.photoId))
      .orderBy(desc(post.date), desc(post.id));
  }

  /** One post as it's stored, with its photos in order. */
  async get(id: number) {
    const [row] = await this.db.select().from(post).where(eq(post.id, id));
    if (!row) throw new NotFoundException('No post with that id');
    const photos = await this.db
      .select({ id: photo.id, src: photo.src, large: photo.large, width: photo.width, height: photo.height, alt: photo.alt })
      .from(postPhoto)
      .innerJoin(photo, eq(photo.id, postPhoto.photoId))
      .where(eq(postPhoto.postId, id))
      .orderBy(asc(postPhoto.position));
    return { ...row, photoIds: photos.map((p) => p.id), photos };
  }

  async create(dto: CreatePostDto) {
    const photoIds = dto.photoIds ?? [];
    const values = {
      slug: dto.slug,
      type: dto.type,
      status: dto.status ?? 'draft',
      date: dto.date.slice(0, 10),
      readMin: dto.readMin ?? null,
      venueId: dto.venueId ?? null,
      artistId: dto.artistId ?? null,
      tags: dto.tags ?? [],
      title: dto.title,
      excerpt: dto.excerpt,
      body: await this.checked(dto.body ?? [], photoIds, dto.venueId ?? null, dto.artistId ?? null),
    };
    const id = await this.unique(() =>
      this.db.transaction(async (tx) => {
        const [{ id }] = await tx.insert(post).values(values).$returningId();
        if (photoIds.length) {
          await tx.insert(postPhoto).values(photoIds.map((photoId, position) => ({ postId: id, position, photoId })));
        }
        return id;
      }),
    );
    return this.get(id);
  }

  /** Changes only what's sent; the body is checked again against the result. */
  async update(id: number, dto: UpdatePostDto) {
    const current = await this.get(id);
    const photoIds = dto.photoIds ?? current.photoIds;
    const venueId = dto.venueId !== undefined ? dto.venueId : current.venueId;
    const artistId = dto.artistId !== undefined ? dto.artistId : current.artistId;
    const body = await this.checked(dto.body ?? current.body, photoIds, venueId, artistId);

    const { photoIds: _, body: __, ...rest } = dto;
    const values = {
      ...rest,
      ...(dto.date ? { date: dto.date.slice(0, 10) } : {}),
      venueId,
      artistId,
      body,
    };
    await this.unique(() =>
      this.db.transaction(async (tx) => {
        await tx.update(post).set(values).where(eq(post.id, id));
        if (dto.photoIds) {
          await tx.delete(postPhoto).where(eq(postPhoto.postId, id));
          if (photoIds.length) {
            await tx.insert(postPhoto).values(photoIds.map((photoId, position) => ({ postId: id, position, photoId })));
          }
        }
      }),
    );
    return this.get(id);
  }

  async remove(id: number) {
    const [result] = await this.db.delete(post).where(eq(post.id, id));
    if (!result.affectedRows) throw new NotFoundException('No post with that id');
  }

  // The body cleaned up, once the photos, venue and artist it points at exist
  private async checked(input: unknown, photoIds: number[], venueId: number | null, artistId: number | null) {
    const problems: string[] = [];
    const unique = [...new Set(photoIds)];
    if (unique.length !== photoIds.length) problems.push('photoIds: a photo is in the list twice');
    if (unique.length) {
      const [{ n }] = await this.db.select({ n: count() }).from(photo).where(inArray(photo.id, unique));
      if (n !== unique.length) problems.push('photoIds: not every photo exists');
    }
    if (venueId != null && !(await this.db.select({ id: venue.id }).from(venue).where(eq(venue.id, venueId))).length) {
      problems.push('venueId: no venue with that id');
    }
    if (artistId != null && !(await this.db.select({ id: artist.id }).from(artist).where(eq(artist.id, artistId))).length) {
      problems.push('artistId: no artist with that id');
    }
    const checked = checkBody(input, { photos: photoIds.length, venue: venueId != null, artist: artistId != null });
    problems.push(...checked.problems);
    if (problems.length) throw new BadRequestException({ message: 'The post has problems', details: { body: problems } });
    return checked.body;
  }

  private async unique<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isDuplicate(error)) throw new ConflictException('Another post already has that slug');
      throw error;
    }
  }
}
