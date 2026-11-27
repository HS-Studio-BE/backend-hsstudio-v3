import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, MaxLength } from 'class-validator';
import { LANGS, type Lang } from '../blog/blog.types';
import { POST_TYPES, type PostType } from '../drizzle/schema';
import { MAX_EXAMPLE_LENGTH, MAX_EXAMPLES, MAX_NOTES_LENGTH } from './ai.style';

export class TranslateDto {
  /** Into this language. */
  @IsIn(LANGS)
  to: Lang;

  @IsArray()
  @ArrayMaxSize(300)
  @IsString({ each: true })
  @MaxLength(20000, { each: true })
  texts: string[];
}

export class DraftDto {
  @IsIn(POST_TYPES)
  type: PostType;

  /** The owner's notes about the event, links included. */
  @IsString()
  @MaxLength(20000)
  context: string;

  /** The post's photos in order. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsInt({ each: true })
  photoIds?: number[];
}

export class StyleDto {
  @IsString()
  @MaxLength(MAX_NOTES_LENGTH)
  notes: string;

  @IsArray()
  @ArrayMaxSize(MAX_EXAMPLES)
  @IsString({ each: true })
  @MaxLength(MAX_EXAMPLE_LENGTH, { each: true })
  examples: string[];
}
