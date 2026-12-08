import { Injectable, Logger, NotFoundException, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { ApplicationsService } from '../applications/applications.service';
import { REMINDER_QUEUE, buildTaskIcs, leadMs, redisConnection } from '../common/reminders';
import { CreateTaskDto, UpdateTaskDto } from './tasks.dto';

@Injectable()
export class TasksService implements OnModuleDestroy {
  private log = new Logger(TasksService.name);
  private reminderQ = new Queue(REMINDER_QUEUE, { connection: redisConnection() });

  constructor(private prisma: PrismaService, private apps: ApplicationsService) {}

  async onModuleDestroy() {
    await this.reminderQ.close();
  }

  private async schedule(userId: string, task: { id: string; dueAt: Date; done: boolean }) {
    try {
      const existing = await this.reminderQ.getJob(task.id);
      if (existing) await existing.remove();
      if (task.done) return;
      const delay = Math.max(0, task.dueAt.getTime() - Date.now() - leadMs());
      await this.reminderQ.add(
        'notify',
        { userId, taskId: task.id },
        { jobId: task.id, delay, removeOnComplete: true, removeOnFail: 50, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
      );
    } catch (e) {
      // Reminders are best-effort: never fail the CRUD call because Redis is down.
      this.log.warn(`Could not schedule reminder for ${task.id}: ${(e as Error).message}`);
    }
  }

  list(userId: string, opts: { upcoming?: boolean }) {
    return this.prisma.task.findMany({
      where: { application: { userId }, ...(opts.upcoming ? { done: false } : {}) },
      include: { application: { select: { id: true, roleTitle: true, company: { select: { name: true } } } } },
      orderBy: { dueAt: 'asc' },
    });
  }

  async create(userId: string, dto: CreateTaskDto) {
    await this.apps.assertOwner(userId, dto.applicationId);
    const task = await this.prisma.task.create({
      data: { applicationId: dto.applicationId, title: dto.title, dueAt: new Date(dto.dueAt) },
    });
    await this.schedule(userId, task);
    return task;
  }

  private async owned(userId: string, id: string) {
    const task = await this.prisma.task.findFirst({
      where: { id, application: { userId } },
      include: { application: { include: { company: true } } },
    });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  async update(userId: string, id: string, dto: UpdateTaskDto) {
    await this.owned(userId, id);
    const task = await this.prisma.task.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.done !== undefined ? { done: dto.done } : {}),
        ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt), remindedAt: null } : {}),
      },
    });
    if (dto.dueAt !== undefined || dto.done !== undefined) await this.schedule(userId, task);
    return task;
  }

  async remove(userId: string, id: string) {
    await this.owned(userId, id);
    await this.prisma.task.delete({ where: { id } });
    await this.schedule(userId, { id, dueAt: new Date(), done: true }); // removes pending job
    return { ok: true };
  }

  async ics(userId: string, id: string) {
    const task = await this.owned(userId, id);
    return buildTaskIcs(task);
  }
}
