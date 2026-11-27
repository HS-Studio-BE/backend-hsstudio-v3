import { Module } from '@nestjs/common';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { BlogModule } from '../blog/blog.module';
import { StorageModule } from '../storage/storage.module';
import { AdminController } from './admin.controller';
import { AdminPostsService } from './admin-posts.service';
import { AdminPlacesService } from './admin-places.service';
import { AdminPhotosService } from './admin-photos.service';

@Module({
  imports: [DrizzleModule, BlogModule, StorageModule],
  controllers: [AdminController],
  providers: [AdminPostsService, AdminPlacesService, AdminPhotosService],
})
export class AdminModule {}
