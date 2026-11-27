import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BlogService } from '../blog/blog.service';
import { AdminPostsService } from './admin-posts.service';
import { AdminPlacesService } from './admin-places.service';
import { AdminPhotosService } from './admin-photos.service';
import {
  CreateArtistDto,
  CreatePostDto,
  CreateVenueDto,
  PreviewQuery,
  UpdateArtistDto,
  UpdatePhotoDto,
  UpdatePostDto,
  UpdateVenueDto,
  UploadPhotoDto,
} from './admin.dto';

const MAX_UPLOAD = 40 * 1024 * 1024;
const id = new ParseIntPipe();

// Everything here needs a signed-in account (the global AuthGuard)
@Controller('admin')
export class AdminController {
  constructor(
    private readonly posts: AdminPostsService,
    private readonly places: AdminPlacesService,
    private readonly photos: AdminPhotosService,
    private readonly blog: BlogService,
  ) {}

  // Posts

  @Get('posts')
  listPosts() {
    return this.posts.list();
  }

  @Get('posts/:id')
  getPost(@Param('id', id) postId: number) {
    return this.posts.get(postId);
  }

  /** The post as the site would show it, a draft too: { post, newer, older }. */
  @Get('posts/:id/preview')
  async preview(@Param('id', id) postId: number, @Query() { lang = 'nl' }: PreviewQuery) {
    const found = await this.blog.preview(postId, lang);
    if (!found) throw new NotFoundException('No post with that id');
    return found;
  }

  @Post('posts')
  createPost(@Body() dto: CreatePostDto) {
    return this.posts.create(dto);
  }

  @Patch('posts/:id')
  updatePost(@Param('id', id) postId: number, @Body() dto: UpdatePostDto) {
    return this.posts.update(postId, dto);
  }

  @Delete('posts/:id')
  @HttpCode(204)
  removePost(@Param('id', id) postId: number) {
    return this.posts.remove(postId);
  }

  // Photos

  @Get('photos')
  listPhotos() {
    return this.photos.list();
  }

  /** multipart/form-data: file, and optionally altNl and altEn. */
  @Post('photos')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD, files: 1 } }),
  )
  uploadPhoto(@UploadedFile() file: Express.Multer.File | undefined, @Body() { altNl, altEn }: UploadPhotoDto) {
    const alt = altNl || altEn ? { nl: altNl ?? '', en: altEn ?? '' } : null;
    return this.photos.upload(file, alt);
  }

  @Patch('photos/:id')
  updatePhoto(@Param('id', id) photoId: number, @Body() { alt }: UpdatePhotoDto) {
    return this.photos.update(photoId, alt);
  }

  @Delete('photos/:id')
  @HttpCode(204)
  removePhoto(@Param('id', id) photoId: number) {
    return this.photos.remove(photoId);
  }

  // Venues

  @Get('venues')
  listVenues() {
    return this.places.venues();
  }

  @Post('venues')
  createVenue(@Body() dto: CreateVenueDto) {
    return this.places.createVenue(dto);
  }

  @Patch('venues/:id')
  updateVenue(@Param('id', id) venueId: number, @Body() dto: UpdateVenueDto) {
    return this.places.updateVenue(venueId, dto);
  }

  @Delete('venues/:id')
  @HttpCode(204)
  removeVenue(@Param('id', id) venueId: number) {
    return this.places.removeVenue(venueId);
  }

  // Artists

  @Get('artists')
  listArtists() {
    return this.places.artists();
  }

  @Post('artists')
  createArtist(@Body() dto: CreateArtistDto) {
    return this.places.createArtist(dto);
  }

  @Patch('artists/:id')
  updateArtist(@Param('id', id) artistId: number, @Body() dto: UpdateArtistDto) {
    return this.places.updateArtist(artistId, dto);
  }

  @Delete('artists/:id')
  @HttpCode(204)
  removeArtist(@Param('id', id) artistId: number) {
    return this.places.removeArtist(artistId);
  }
}
