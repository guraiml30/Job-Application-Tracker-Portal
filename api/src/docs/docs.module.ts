import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Module,
  NotFoundException,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { JwtGuard, UserId } from '../auth/jwt.guard';
import { PrismaService } from '../prisma/prisma.service';
import { ApplicationsModule } from '../applications/applications.module';
import { ApplicationsService } from '../applications/applications.service';
import { StorageService } from './storage.service';

const ALLOWED = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
]);
const KINDS = new Set(['resume', 'cover', 'portfolio', 'other']);
const MAX_BYTES = 5 * 1024 * 1024;

@Controller('docs')
@UseGuards(JwtGuard)
export class DocsController {
  constructor(private prisma: PrismaService, private storage: StorageService, private apps: ApplicationsService) {}

  /** multipart/form-data: file, applicationId, kind */
  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BYTES } }))
  async upload(
    @UserId() userId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() body: { applicationId?: string; kind?: string },
  ) {
    if (!file) throw new BadRequestException('file is required');
    if (!body.applicationId) throw new BadRequestException('applicationId is required');
    if (!ALLOWED.has(file.mimetype)) throw new BadRequestException('Only PDF, DOC/DOCX, TXT or MD files');
    const kind = KINDS.has(body.kind ?? '') ? body.kind! : 'other';
    await this.apps.assertOwner(userId, body.applicationId);

    const safeName = file.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 120);
    const key = `${userId}/${body.applicationId}/${randomUUID()}-${safeName}`;
    await this.storage.put(key, file.buffer, file.mimetype);
    return this.prisma.document.create({
      data: { applicationId: body.applicationId, kind, filename: safeName, mimeType: file.mimetype, size: file.size, url: key },
    });
  }

  private async owned(userId: string, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, application: { userId } } });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  /** Where the browser should go to download: the API stream (local) or a 5-minute signed URL (S3). */
  @Get(':id/url')
  async url(@UserId() userId: string, @Param('id') id: string) {
    const doc = await this.owned(userId, id);
    if (this.storage.driver === 's3') return { url: await this.storage.signedUrl(doc.url, doc.filename) };
    return { url: `/api/docs/${doc.id}/download` };
  }

  /** Streams the file (local driver). Auth via the same httpOnly cookie, so only the owner can download. */
  @Get(':id/download')
  async download(@UserId() userId: string, @Param('id') id: string, @Res() res: Response) {
    const doc = await this.owned(userId, id);
    if (this.storage.driver === 's3') return res.redirect(await this.storage.signedUrl(doc.url, doc.filename));
    res.setHeader('Content-Type', doc.mimeType ?? 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${doc.filename.replace(/"/g, '')}"`);
    this.storage
      .read(doc.url)
      .on('error', () => res.status(404).json({ message: 'File missing from storage' }))
      .pipe(res);
  }

  @Delete(':id')
  async remove(@UserId() userId: string, @Param('id') id: string) {
    const doc = await this.owned(userId, id);
    await this.storage.remove(doc.url).catch(() => undefined);
    await this.prisma.document.delete({ where: { id } });
    return { ok: true };
  }
}

@Module({ imports: [ApplicationsModule], controllers: [DocsController], providers: [StorageService] })
export class DocsModule {}
