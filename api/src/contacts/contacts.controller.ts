import {
  Body,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtGuard, UserId } from '../auth/jwt.guard';
import { PrismaService } from '../prisma/prisma.service';

export class ContactDto {
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(300) linkedin?: string;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string;
}

export class UpdateContactDto {
  @IsOptional() @IsString() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(120) companyName?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsString() @MaxLength(300) linkedin?: string;
  @IsOptional() @IsString() @MaxLength(5000) notes?: string;
}

@Injectable()
export class ContactsService {
  constructor(private prisma: PrismaService) {}

  private async companyId(name?: string) {
    if (!name?.trim()) return undefined;
    return (await this.prisma.company.upsert({ where: { name: name.trim() }, update: {}, create: { name: name.trim() } })).id;
  }

  list(userId: string, q?: string) {
    const contains = q ? { contains: q, mode: 'insensitive' as const } : undefined;
    return this.prisma.contact.findMany({
      where: {
        userId,
        ...(contains ? { OR: [{ name: contains }, { email: contains }, { title: contains }, { company: { name: contains } }] } : {}),
      },
      include: { company: true },
      orderBy: { name: 'asc' },
    });
  }

  async create(userId: string, dto: ContactDto) {
    const { companyName, ...data } = dto;
    return this.prisma.contact.create({
      data: { ...data, userId, companyId: await this.companyId(companyName) },
      include: { company: true },
    });
  }

  async update(userId: string, id: string, dto: UpdateContactDto) {
    const found = await this.prisma.contact.findFirst({ where: { id, userId } });
    if (!found) throw new NotFoundException('Contact not found');
    const { companyName, ...data } = dto;
    return this.prisma.contact.update({
      where: { id },
      data: { ...data, ...(companyName !== undefined ? { companyId: (await this.companyId(companyName)) ?? null } : {}) },
      include: { company: true },
    });
  }

  async remove(userId: string, id: string) {
    const { count } = await this.prisma.contact.deleteMany({ where: { id, userId } });
    if (!count) throw new NotFoundException('Contact not found');
    return { ok: true };
  }
}

@Controller('contacts')
@UseGuards(JwtGuard)
export class ContactsController {
  constructor(private contacts: ContactsService) {}

  @Get() list(@UserId() u: string, @Query('q') q?: string) {
    return this.contacts.list(u, q);
  }
  @Post() create(@UserId() u: string, @Body() dto: ContactDto) {
    return this.contacts.create(u, dto);
  }
  @Patch(':id') update(@UserId() u: string, @Param('id') id: string, @Body() dto: UpdateContactDto) {
    return this.contacts.update(u, id, dto);
  }
  @Delete(':id') remove(@UserId() u: string, @Param('id') id: string) {
    return this.contacts.remove(u, id);
  }
}

@Module({ controllers: [ContactsController], providers: [ContactsService] })
export class ContactsModule {}
