import { Module } from '@nestjs/common';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { StorageModule } from '../storage/storage.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [DrizzleModule, StorageModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
