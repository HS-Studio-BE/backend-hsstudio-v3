import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { AiService, isLang } from './ai.service';
import { DraftDto, StyleDto, TranslateDto } from './ai.dto';

const lang = (value: string) => {
  if (!isLang(value)) throw new BadRequestException('Language must be nl or en');
  return value;
};

// Signed in only (the global AuthGuard)
@Controller('admin/ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  /** { to, texts }: the texts translated, same order. */
  @Post('translate')
  @HttpCode(200)
  async translate(@Body() { to, texts }: TranslateDto) {
    return { texts: await this.ai.translate(to, texts) };
  }

  /** { type, context, photoIds }: a whole post drafted in both languages. */
  @Post('draft')
  @HttpCode(200)
  draft(@Body() { type, context, photoIds }: DraftDto) {
    return this.ai.draft(type, context, photoIds ?? []);
  }

  /** The writing reference: style notes and examples per language. */
  @Get('style')
  styles() {
    return this.ai.getStyles();
  }

  @Put('style/:lang')
  saveStyle(@Param('lang') language: string, @Body() dto: StyleDto) {
    return this.ai.saveStyle(lang(language), dto);
  }

  /** Back to the built-in style. */
  @Delete('style/:lang')
  resetStyle(@Param('lang') language: string) {
    return this.ai.resetStyle(lang(language));
  }
}
