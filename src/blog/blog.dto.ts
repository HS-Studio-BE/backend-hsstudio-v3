import { IsIn, IsOptional } from 'class-validator';
import { LANGS, type Lang } from './blog.types';

/** ?lang=nl|en (Dutch when left out). */
export class LangQuery {
  @IsOptional()
  @IsIn(LANGS)
  lang?: Lang;
}
