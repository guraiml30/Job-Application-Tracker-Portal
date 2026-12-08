import {
  BadRequestException,
  Body,
  Controller,
  Module,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Stage } from '@prisma/client';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { parse } from 'csv-parse/sync';
import { JwtGuard, UserId } from '../auth/jwt.guard';
import { ApplicationsModule } from '../applications/applications.module';
import { ApplicationsService } from '../applications/applications.service';
import { parseJobText } from '../common/skills';

export class QuickAddDto {
  @IsOptional() @IsString() @MaxLength(2000) url?: string;
  @IsOptional() @IsString() @MaxLength(50_000) jdText?: string;
  @IsOptional() @IsString() @MaxLength(120) roleTitle?: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
}

const STAGES = new Set(Object.values(Stage));
const pick = (row: Record<string, string>, ...keys: string[]) => {
  for (const k of keys) {
    const hit = Object.keys(row).find((h) => h.trim().toLowerCase().replace(/[\s_]/g, '') === k.toLowerCase());
    if (hit && row[hit]?.toString().trim()) return row[hit].toString().trim();
  }
  return undefined;
};

@Controller('import')
@UseGuards(JwtGuard)
export class ImportController {
  constructor(private apps: ApplicationsService) {}

  /** CSV headers: company, roleTitle, url, stage, location, source (+ optional salary, tags, jd). JSON array also accepted. */
  @Post('csv')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 } }))
  async importCsv(@UserId() userId: string, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('file is required');
    const text = file.buffer.toString('utf8').replace(/^﻿/, '');
    let rows: Record<string, string>[];
    try {
      rows = text.trim().startsWith('[')
        ? JSON.parse(text)
        : parse(text, { columns: true, skip_empty_lines: true, trim: true, relax_column_count: true });
    } catch (e) {
      throw new BadRequestException(`Could not parse file: ${(e as Error).message}`);
    }
    if (rows.length > 1000) throw new BadRequestException('Max 1000 rows per import');

    let imported = 0;
    const errors: { row: number; error: string }[] = [];
    for (const [i, row] of rows.entries()) {
      const roleTitle = pick(row, 'roleTitle', 'role', 'title', 'position');
      if (!roleTitle) {
        errors.push({ row: i + 2, error: 'missing roleTitle' });
        continue;
      }
      const stageRaw = pick(row, 'stage', 'status')?.toUpperCase();
      try {
        await this.apps.create(userId, {
          roleTitle,
          companyName: pick(row, 'company', 'companyName'),
          url: pick(row, 'url', 'link'),
          location: pick(row, 'location'),
          source: pick(row, 'source'),
          salaryNote: pick(row, 'salary', 'salaryNote'),
          jdText: pick(row, 'jd', 'jdText', 'description'),
          tags: pick(row, 'tags')?.split(/[;|]/).map((t) => t.trim()).filter(Boolean),
          stage: stageRaw && STAGES.has(stageRaw as Stage) ? (stageRaw as Stage) : Stage.SAVED,
        });
        imported++;
      } catch (e) {
        errors.push({ row: i + 2, error: (e as Error).message });
      }
    }
    return { imported, failed: errors.length, errors: errors.slice(0, 20) };
  }

  /** The browser never lets us scrape LinkedIn etc., so the user pastes the JD text; we prefill from it. */
  @Post('quick-add')
  async quickAdd(@UserId() userId: string, @Body() dto: QuickAddDto) {
    if (!dto.jdText && !dto.url && !dto.roleTitle) throw new BadRequestException('Paste the JD text or a URL');
    const guess = parseJobText(dto.jdText ?? '', dto.url);
    return this.apps.create(userId, {
      roleTitle: dto.roleTitle || guess.roleTitle || 'Untitled role',
      companyName: dto.companyName || guess.companyName,
      url: dto.url || undefined,
      jdText: dto.jdText,
      stage: Stage.SAVED,
    });
  }

  /** Preview what quick-add would extract, without saving. */
  @Post('quick-add/preview')
  preview(@Body() dto: QuickAddDto) {
    return parseJobText(dto.jdText ?? '', dto.url);
  }
}

@Module({ imports: [ApplicationsModule], controllers: [ImportController] })
export class ImportModule {}
