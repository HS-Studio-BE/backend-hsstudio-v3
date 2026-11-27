import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { asc, count, eq } from 'drizzle-orm';
import { type DatabaseProvider, InjectDrizzle } from '../drizzle/drizzle.provider';
import { artist, post, venue } from '../drizzle/schema';
import type { CreateArtistDto, CreateVenueDto, UpdateArtistDto, UpdateVenueDto } from './admin.dto';
import { isDuplicate } from './db-errors';

/** The venues and artists posts point at, both languages at once. */
@Injectable()
export class AdminPlacesService {
  constructor(@InjectDrizzle() private readonly db: DatabaseProvider) {}

  venues() {
    return this.db.select().from(venue).orderBy(asc(venue.name));
  }

  async createVenue(dto: CreateVenueDto) {
    const [{ id }] = await this.unique('venue', () => this.db.insert(venue).values(dto).$returningId());
    return this.one('venue', id);
  }

  async updateVenue(id: number, dto: UpdateVenueDto) {
    await this.one('venue', id);
    if (Object.keys(dto).length) await this.unique('venue', () => this.db.update(venue).set(dto).where(eq(venue.id, id)));
    return this.one('venue', id);
  }

  async removeVenue(id: number) {
    await this.one('venue', id);
    const [{ n }] = await this.db.select({ n: count() }).from(post).where(eq(post.venueId, id));
    if (n) throw new ConflictException(`${n} post(s) still take place here`);
    await this.db.delete(venue).where(eq(venue.id, id));
  }

  artists() {
    return this.db.select().from(artist).orderBy(asc(artist.name));
  }

  async createArtist(dto: CreateArtistDto) {
    const [{ id }] = await this.unique('artist', () => this.db.insert(artist).values(dto).$returningId());
    return this.one('artist', id);
  }

  async updateArtist(id: number, dto: UpdateArtistDto) {
    await this.one('artist', id);
    if (Object.keys(dto).length) await this.unique('artist', () => this.db.update(artist).set(dto).where(eq(artist.id, id)));
    return this.one('artist', id);
  }

  async removeArtist(id: number) {
    await this.one('artist', id);
    const [{ n }] = await this.db.select({ n: count() }).from(post).where(eq(post.artistId, id));
    if (n) throw new ConflictException(`${n} post(s) are still about this artist`);
    await this.db.delete(artist).where(eq(artist.id, id));
  }

  private async one(kind: 'venue' | 'artist', id: number) {
    const table = kind === 'venue' ? venue : artist;
    const [row] = await this.db.select().from(table).where(eq(table.id, id));
    if (!row) throw new NotFoundException(`No ${kind} with that id`);
    return row;
  }

  private async unique<T>(kind: string, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (isDuplicate(error)) throw new ConflictException(`Another ${kind} already has that slug`);
      throw error;
    }
  }
}
