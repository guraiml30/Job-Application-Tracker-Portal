import { Stage } from '@prisma/client';
import { IsArray, IsEnum, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class CreateApplicationDto {
  @IsString() @MaxLength(120) roleTitle: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsUrl({ require_tld: false }) url?: string;
  @IsOptional() @IsString() @MaxLength(120) salaryNote?: string;
  @IsOptional() @IsEnum(Stage) stage?: Stage;
  @IsOptional() @IsString() @MaxLength(500) statusNote?: string;
  @IsOptional() @IsString() @MaxLength(50_000) jdText?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class UpdateApplicationDto {
  @IsOptional() @IsString() @MaxLength(120) roleTitle?: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
  @IsOptional() @IsString() @MaxLength(60) source?: string;
  @IsOptional() @IsUrl({ require_tld: false }) url?: string;
  @IsOptional() @IsString() @MaxLength(120) salaryNote?: string;
  @IsOptional() @IsString() @MaxLength(500) statusNote?: string;
  @IsOptional() @IsString() @MaxLength(50_000) jdText?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) tags?: string[];
}

export class UpdateStageDto {
  @IsEnum(Stage) stage: Stage;
  @IsOptional() @IsString() @MaxLength(500) note?: string;
}

export class NoteDto {
  @IsString() @MaxLength(10_000) content: string;
}

export class MatchDto {
  @IsString() @MaxLength(50_000) resumeText: string;
}

export class ListQuery {
  @IsOptional() @IsString() q?: string;
  @IsOptional() @IsEnum(Stage) stage?: Stage;
  @IsOptional() @IsString() tag?: string;
}
