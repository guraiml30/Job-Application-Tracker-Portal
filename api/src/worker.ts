/**
 * Reminder worker (separate process / container).
 * Picks up delayed BullMQ jobs ~30 min before a task is due, builds an ICS event
 * and e-mails it (if SMTP is configured) or stores it under REMINDER_DIR.
 */
import { PrismaClient } from '@prisma/client';
import { Worker } from 'bullmq';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { REMINDER_QUEUE, buildTaskIcs, redisConnection } from './common/reminders';

const prisma = new PrismaClient();
const outDir = process.env.REMINDER_DIR ?? '/data/reminders';

const mailer = process.env.SMTP_HOST
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT ?? 587),
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    })
  : null;

const worker = new Worker(
  REMINDER_QUEUE,
  async (job) => {
    const { taskId } = job.data as { userId: string; taskId: string };
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      include: { application: { include: { company: true, user: true } } },
    });
    if (!task || task.done) return { skipped: true };

    const ics = buildTaskIcs(task);
    const who = task.application.user.email;
    const subject = `Reminder: ${task.title} (${task.application.roleTitle} @ ${task.application.company?.name ?? '—'})`;

    if (mailer) {
      await mailer.sendMail({
        from: process.env.MAIL_FROM,
        to: who,
        subject,
        text: `${subject}\nDue: ${task.dueAt.toISOString()}`,
        icalEvent: { filename: 'reminder.ics', method: 'PUBLISH', content: ics },
      });
      console.log(`[worker] e-mailed reminder ${taskId} to ${who}`);
    } else {
      await mkdir(outDir, { recursive: true });
      const file = path.join(outDir, `${taskId}.ics`);
      await writeFile(file, ics);
      console.log(`[worker] (no SMTP) stored ${file} — ${subject}`);
    }

    await prisma.task.update({ where: { id: taskId }, data: { remindedAt: new Date() } });
    return { sent: true };
  },
  { connection: redisConnection(), concurrency: 5 },
);

worker.on('ready', () => console.log(`[worker] listening on queue "${REMINDER_QUEUE}"`));
worker.on('failed', (job, err) => console.error(`[worker] job ${job?.id} failed: ${err.message}`));

const shutdown = async () => {
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
