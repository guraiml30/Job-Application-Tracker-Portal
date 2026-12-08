import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createReadStream } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

/**
 * Document storage with two drivers:
 *  - local (default): files on disk under UPLOAD_DIR (a Docker volume), streamed by the API.
 *  - s3: any S3-compatible store (AWS S3, Cloudflare R2, Garage…) when S3_ENDPOINT or S3_BUCKET+AWS creds are set,
 *        downloads via 5-minute signed URLs.
 */
@Injectable()
export class StorageService implements OnModuleInit {
  private log = new Logger(StorageService.name);
  readonly driver: 'local' | 's3' = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';
  private dir = path.resolve(process.env.UPLOAD_DIR ?? '/data/uploads');
  private bucket = process.env.S3_BUCKET ?? 'jobtracker-docs';
  private s3?: S3Client;
  private signer?: S3Client;

  private client(endpoint?: string) {
    return new S3Client({
      region: process.env.S3_REGION ?? 'us-east-1',
      endpoint,
      forcePathStyle: !!endpoint,
      credentials: process.env.S3_ACCESS_KEY
        ? { accessKeyId: process.env.S3_ACCESS_KEY, secretAccessKey: process.env.S3_SECRET_KEY ?? '' }
        : undefined,
    });
  }

  async onModuleInit() {
    if (this.driver === 'local') {
      await mkdir(this.dir, { recursive: true });
      this.log.log(`storing documents on disk in ${this.dir}`);
      return;
    }
    this.s3 = this.client(process.env.S3_ENDPOINT);
    this.signer = this.client(process.env.S3_PUBLIC_ENDPOINT ?? process.env.S3_ENDPOINT);
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.s3.send(new CreateBucketCommand({ Bucket: this.bucket }));
      } catch (e) {
        this.log.warn(`object storage not ready: ${(e as Error).message}`);
      }
    }
  }

  private localPath(key: string) {
    const p = path.resolve(this.dir, key);
    if (!p.startsWith(this.dir + path.sep)) throw new Error('invalid key'); // no path traversal
    return p;
  }

  async put(key: string, body: Buffer, contentType: string) {
    if (this.driver === 'local') {
      const p = this.localPath(key);
      await mkdir(path.dirname(p), { recursive: true });
      await writeFile(p, body);
      return;
    }
    await this.s3!.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  read(key: string): Readable {
    return createReadStream(this.localPath(key));
  }

  signedUrl(key: string, filename: string) {
    return getSignedUrl(
      this.signer!,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: `attachment; filename="${filename.replace(/"/g, '')}"`,
      }),
      { expiresIn: 300 },
    );
  }

  async remove(key: string) {
    if (this.driver === 'local') {
      await unlink(this.localPath(key));
      return;
    }
    await this.s3!.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
