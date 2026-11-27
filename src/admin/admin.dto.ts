import { PartialType } from '@nestjs/mapped-types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { POST_STATUSES, POST_TYPES, type PostStatus, type PostType } from '../drizzle/schema';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MESSAGE = 'lowercase letters, digits and dashes (like pat-b-ambiorix)';

/** A text in both languages. */
export class LocalizedDto {
  @IsString()
  @MaxLength(20000)
  nl: string;

  @IsString()
  @MaxLength(20000)
  en: string;
}

export class CreatePostDto {
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(160)
  slug: string;

  @IsIn(POST_TYPES)
  type: PostType;

  /** Draft when left out; only published posts are on the site. */
  @IsOptional()
  @IsIn(POST_STATUSES)
  status?: PostStatus;

  /** YYYY-MM-DD */
  @IsDateString({ strict: true })
  date: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  readMin?: number | null;

  @IsOptional()
  @IsInt()
  venueId?: number | null;

  @IsOptional()
  @IsInt()
  artistId?: number | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  tags?: string[];

  @ValidateNested()
  @Type(() => LocalizedDto)
  title: LocalizedDto;

  @ValidateNested()
  @Type(() => LocalizedDto)
  excerpt: LocalizedDto;

  /** The post's photos in order (ids from POST /admin/photos); the first is the cover. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  photoIds?: number[];

  /** The blocks (see blog.types.ts); checked against the photos, venue and artist. */
  @IsOptional()
  @IsArray()
  body?: unknown[];
}

export class UpdatePostDto extends PartialType(CreatePostDto) {}

export class CreateVenueDto {
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(120)
  slug: string;

  @IsString()
  @MaxLength(255)
  name: string;

  @IsString()
  @MaxLength(255)
  city: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => LocalizedDto)
  type?: LocalizedDto | null;

  @IsOptional()
  @IsUrl()
  @MaxLength(500)
  url?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => LocalizedDto)
  about?: LocalizedDto | null;
}

export class UpdateVenueDto extends PartialType(CreateVenueDto) {}

export class CreateArtistDto {
  @Matches(SLUG, { message: SLUG_MESSAGE })
  @MaxLength(120)
  slug: string;

  @IsString()
  @MaxLength(255)
  name: string;

  /** e.g. DJ, live act */
  @IsString()
  @MaxLength(120)
  role: string;

  @IsArray()
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  genres: string[];

  @ValidateNested()
  @Type(() => LocalizedDto)
  about: LocalizedDto;
}

export class UpdateArtistDto extends PartialType(CreateArtistDto) {}

export class UpdatePhotoDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => LocalizedDto)
  alt?: LocalizedDto | null;
}

/** The form fields next to an uploaded photo (multipart), both optional. */
export class UploadPhotoDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  altNl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  altEn?: string;
}

export class PreviewQuery {
  @IsOptional()
  @IsIn(['nl', 'en'])
  lang?: 'nl' | 'en';
}
