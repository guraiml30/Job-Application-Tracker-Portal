import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, Stage } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { extractSkills, matchScore } from '../common/skills';
import { CreateApplicationDto, ListQuery, UpdateApplicationDto } from './applications.dto';

@Injectable()
export class ApplicationsService {
  private log = new Logger(ApplicationsService.name);
  constructor(private prisma: PrismaService) {}

  list(userId: string, q: ListQuery) {
    const where: Prisma.ApplicationWhereInput = { userId };
    if (q.stage) where.stage = q.stage;
    if (q.tag) where.tags = { has: q.tag };
    if (q.q) {
      const contains = { contains: q.q, mode: 'insensitive' as const };
      where.OR = [
        { roleTitle: contains },
        { location: contains },
        { source: contains },
        { statusNote: contains },
        { company: { name: contains } },
        { skills: { has: q.q.toLowerCase() } },
        { tags: { has: q.q } },
      ];
    }
    return this.prisma.application.findMany({
      where,
      include: { company: true, _count: { select: { tasks: { where: { done: false } } } } },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async get(userId: string, id: string) {
    const app = await this.prisma.application.findFirst({
      where: { id, userId },
      include: {
        company: { include: { contacts: { where: { userId } } } },
        tasks: { orderBy: { dueAt: 'asc' } },
        docs: { orderBy: { createdAt: 'desc' } },
        notes: { orderBy: { createdAt: 'desc' } },
        history: { orderBy: { at: 'asc' } },
      },
    });
    if (!app) throw new NotFoundException('Application not found');
    return app;
  }

  /** Throws 404 unless the application belongs to the user (per-user row-level check). */
  async assertOwner(userId: string, id: string) {
    const app = await this.prisma.application.findFirst({ where: { id, userId }, select: { id: true } });
    if (!app) throw new NotFoundException('Application not found');
  }

  private async companyId(name?: string) {
    const clean = name?.trim();
    if (!clean) return undefined;
    const c = await this.prisma.company.upsert({ where: { name: clean }, update: {}, create: { name: clean } });
    return c.id;
  }

  async create(userId: string, dto: CreateApplicationDto) {
    const { companyName, ...data } = dto;
    const stage = dto.stage ?? Stage.SAVED;
    const skills = dto.jdText ? extractSkills(dto.jdText) : [];
    return this.prisma.application.create({
      data: {
        ...data,
        stage,
        skills,
        userId,
        companyId: await this.companyId(companyName),
        appliedAt: stage !== Stage.SAVED ? new Date() : undefined,
        history: { create: { from: null, to: stage, note: 'Created' } },
      },
      include: { company: true },
    });
  }

  async update(userId: string, id: string, dto: UpdateApplicationDto) {
    await this.assertOwner(userId, id);
    const { companyName, ...data } = dto;
    return this.prisma.application.update({
      where: { id },
      data: {
        ...data,
        ...(companyName !== undefined ? { companyId: (await this.companyId(companyName)) ?? null } : {}),
      },
      include: { company: true },
    });
  }

  async updateStage(userId: string, id: string, dto: { stage: Stage; note?: string }) {
    const current = await this.prisma.application.findFirst({ where: { id, userId } });
    if (!current) throw new NotFoundException('Application not found');
    if (current.stage === dto.stage) return current;
    const [updated] = await this.prisma.$transaction([
      this.prisma.application.update({
        where: { id },
        data: {
          stage: dto.stage,
          statusNote: dto.note ?? current.statusNote,
          appliedAt: current.appliedAt ?? (dto.stage !== Stage.SAVED ? new Date() : null),
        },
        include: { company: true },
      }),
      this.prisma.stageChange.create({
        data: { applicationId: id, from: current.stage, to: dto.stage, note: dto.note },
      }),
    ]);
    return updated;
  }

  async remove(userId: string, id: string) {
    await this.assertOwner(userId, id);
    await this.prisma.application.delete({ where: { id } });
    return { ok: true };
  }

  async addNote(userId: string, id: string, content: string) {
    await this.assertOwner(userId, id);
    return this.prisma.note.create({ data: { applicationId: id, content } });
  }

  async removeNote(userId: string, id: string, noteId: string) {
    await this.assertOwner(userId, id);
    await this.prisma.note.deleteMany({ where: { id: noteId, applicationId: id } });
    return { ok: true };
  }

  /** Calls the optional NLP service; falls back to the local extractor if it is down. */
  async extractSkills(userId: string, id: string) {
    const app = await this.get(userId, id);
    const text = app.jdText ?? '';
    let skills: string[] | undefined;
    if (process.env.NLP_URL) {
      try {
        const r = await fetch(`${process.env.NLP_URL}/keywords`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) skills = ((await r.json()) as { skills: string[] }).skills;
      } catch (e) {
        this.log.warn(`NLP service unavailable, using local extractor (${(e as Error).message})`);
      }
    }
    skills ??= extractSkills(text);
    return this.prisma.application.update({ where: { id }, data: { skills }, include: { company: true } });
  }

  async match(userId: string, id: string, resumeText: string) {
    const app = await this.get(userId, id);
    const jdSkills = app.skills.length ? app.skills : extractSkills(app.jdText ?? '');
    if (process.env.NLP_URL) {
      try {
        const r = await fetch(`${process.env.NLP_URL}/match`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jd: app.jdText ?? jdSkills.join(' '), resume: resumeText }),
          signal: AbortSignal.timeout(4000),
        });
        if (r.ok) return r.json();
      } catch {
        /* fall through */
      }
    }
    return matchScore(jdSkills, resumeText);
  }
}
