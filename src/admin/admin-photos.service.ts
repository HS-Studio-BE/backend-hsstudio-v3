import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { count, desc, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { photo, postPhoto } from '../drizzle/schema';
import { StorageService } from '../storage/storage.service';
import type { Localized } from '../blog/blog.types';

// The web size (in the posts) and the large one (the lightbox), as WebP
const WEB = { size: 1600, quality: 80 };
const LARGE = { size: 2800, quality: 85 };

/** Uploaded photos: made into a web and a large size, measured and stored. */
@Injectable()
export class AdminPhotosService {
  constructor(
    @InjectDrizzle() private readonly db: DatabaseProvider,
    private readonly storage: StorageService,
  ) {}

  /** Every photo, newest first, with how many posts use it. */
  async list() {
    return this.db
      .select({
        id: photo.id,
        src: photo.src,
        large: photo.large,
        width: photo.width,
        height: photo.height,
        alt: photo.alt,
        createdAt: photo.createdAt,
        posts: count(postPhoto.postId),
      })
      .from(photo)
      .leftJoin(postPhoto, eq(postPhoto.photoId, photo.id))
      .groupBy(photo.id)
      .orderBy(desc(photo.createdAt), desc(photo.id));
  }

  async upload(file: Express.Multer.File | undefined, alt: Localized | null) {
    if (!file) throw new BadRequestException('Send the photo as the form field "file"');

    // Turned upright from the camera's orientation; the metadata (location
    // included) is left off
    let web: { data: Buffer; info: sharp.OutputInfo };
    let large: Buffer;
    try {
      const image = sharp(file.buffer, { failOn: 'error' }).rotate();
      web = await image
        .clone()
        .resize(WEB.size, WEB.size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEB.quality })
        .toBuffer({ resolveWithObject: true });
      large = await image
        .clone()
        .resize(LARGE.size, LARGE.size, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: LARGE.quality })
        .toBuffer();
    } catch {
      throw new BadRequestException('That file is not a photo this server can read (JPEG, PNG, WebP, AVIF or TIFF)');
    }

    const key = `blog/${randomUUID()}`;
    await this.storage.put(`${key}.webp`, web.data, 'image/webp');
    await this.storage.put(`${key}-large.webp`, large, 'image/webp');

    const [{ id }] = await this.db
      .insert(photo)
      .values({
        src: this.storage.url(`${key}.webp`),
        large: this.storage.url(`${key}-large.webp`),
        width: web.info.width,
        height: web.info.height,
        alt,
        storageKey: key,
      })
      .$returningId();
    return this.one(id);
  }

  async update(id: number, alt: Localized | null | undefined) {
    await this.one(id);
    if (alt !== undefined) await this.db.update(photo).set({ alt }).where(eq(photo.id, id));
    return this.one(id);
  }

  /** Only a photo no post uses; its files go too. */
  async remove(id: number) {
    const found = await this.one(id);
    const [{ n }] = await this.db.select({ n: count() }).from(postPhoto).where(eq(postPhoto.photoId, id));
    if (n) throw new ConflictException(`${n} post(s) still use this photo`);
    await this.db.delete(photo).where(eq(photo.id, id));
    if (found.storageKey) {
      await this.storage.delete(`${found.storageKey}.webp`);
      await this.storage.delete(`${found.storageKey}-large.webp`);
    }
  }

  private async one(id: number) {
    const [row] = await this.db.select().from(photo).where(eq(photo.id, id));
    if (!row) throw new NotFoundException('No photo with that id');
    return row;
  }
}
