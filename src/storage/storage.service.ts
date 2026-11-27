import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { ServerConfig, StorageConfig } from '../config/configuration';

/**
 * Where uploaded files go: Cloudflare R2 (any S3 bucket) when R2_BUCKET is
 * set, otherwise a folder on this server that main.ts hands out under
 * /uploads. Knows nothing about the database.
 */
@Injectable()
export class StorageService {
  private readonly config: StorageConfig;
  private readonly client?: S3Client;

  constructor(configService: ConfigService<ServerConfig>) {
    this.config = configService.get<StorageConfig>('storage')!;
    if (this.config.driver === 'r2') {
      this.client = new S3Client({
        region: 'auto',
        endpoint: this.config.endpoint,
        forcePathStyle: true,
        credentials: { accessKeyId: this.config.accessKeyId, secretAccessKey: this.config.secretAccessKey },
      });
    }
  }

  /** Whether files are kept in the folder (no R2 bucket). */
  get isDisk(): boolean {
    return !this.client;
  }

  /** The folder for disk storage (absolute). */
  get dir(): string {
    return resolve(this.config.dir);
  }

  /** The public address of a stored file. */
  url(key: string): string {
    return `${this.config.publicUrl}/${key}`;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    if (this.client) {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          // Keys are never reused, so a file never changes
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return;
    }
    const file = this.path(key);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  /**
   * A file from the bucket, to hand out through this API (see main.ts), or
   * null when there's no such file.
   */
  async get(key: string): Promise<{ body: Readable; contentType?: string; length?: number } | null> {
    if (!this.client) return null;
    try {
      const file = await this.client.send(new GetObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return { body: file.Body as Readable, contentType: file.ContentType, length: file.ContentLength };
    } catch (error) {
      if (error instanceof NoSuchKey || (error as { name?: string }).name === 'NoSuchKey') return null;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    if (this.client) {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.config.bucket, Key: key }));
      return;
    }
    await rm(this.path(key), { force: true });
  }

  // A key as a file in the folder, never outside it
  private path(key: string): string {
    const file = resolve(join(this.dir, key));
    if (!file.startsWith(this.dir)) throw new Error(`Bad storage key: ${key}`);
    return file;
  }
}
