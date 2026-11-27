import { Controller, Get, NotFoundException, Param, Query } from '@nestjs/common';
import { BlogService } from './blog.service';
import { LangQuery } from './blog.dto';
import { Public } from '../auth/auth.guard';

@Public()
@Controller('posts')
export class BlogController {
  constructor(private readonly blog: BlogService) {}

  /** GET /api/posts?lang=nl: the published posts, newest first (no bodies). */
  @Get()
  list(@Query() { lang = 'nl' }: LangQuery) {
    return this.blog.getPosts(lang);
  }

  /** GET /api/posts/:slug?lang=nl: { post, newer, older }. */
  @Get(':slug')
  async one(@Param('slug') slug: string, @Query() { lang = 'nl' }: LangQuery) {
    const found = await this.blog.getPost(slug, lang);
    if (!found) throw new NotFoundException('No post by that slug');
    return found;
  }
}
