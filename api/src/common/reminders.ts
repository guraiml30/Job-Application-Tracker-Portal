import { createEvent, DateArray } from 'ics';

export const REMINDER_QUEUE = 'reminders';

export const redisConnection = () => ({
  host: process.env.REDIS_HOST ?? 'localhost',
  port: Number(process.env.REDIS_PORT ?? 6379),
  maxRetriesPerRequest: null as null,
});

export const leadMs = () => Number(process.env.REMINDER_LEAD_MINUTES ?? 30) * 60 * 1000;

const toIcsDate = (d: Date): DateArray => [
  d.getUTCFullYear(),
  d.getUTCMonth() + 1,
  d.getUTCDate(),
  d.getUTCHours(),
  d.getUTCMinutes(),
];

export function buildTaskIcs(task: {
  id: string;
  title: string;
  dueAt: Date;
  application: { roleTitle: string; url?: string | null; company?: { name: string } | null };
}): string {
  const company = task.application.company?.name ?? 'Unknown company';
  const { error, value } = createEvent({
    uid: `task-${task.id}@jobtracker`,
    start: toIcsDate(task.dueAt),
    startInputType: 'utc',
    startOutputType: 'utc',
    duration: { minutes: 30 },
    title: `${task.title} — ${task.application.roleTitle} @ ${company}`,
    description: `Job Tracker reminder for ${task.application.roleTitle} at ${company}.`,
    url: task.application.url ?? undefined,
    alarms: [{ action: 'display', description: task.title, trigger: { minutes: 30, before: true } }],
  });
  if (error || !value) throw error ?? new Error('Could not build ICS');
  return value;
}
