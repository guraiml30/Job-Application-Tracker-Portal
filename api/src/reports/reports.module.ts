import { Controller, Get, Injectable, Module, UseGuards } from '@nestjs/common';
import { Stage } from '@prisma/client';
import { JwtGuard, UserId } from '../auth/jwt.guard';
import { PrismaService } from '../prisma/prisma.service';

export const PIPELINE: Stage[] = ['SAVED', 'APPLIED', 'OA', 'SCREEN', 'TECH', 'HM', 'OFFER', 'ACCEPTED'];
const idx = (s: Stage) => PIPELINE.indexOf(s); // -1 for REJECT / WITHDRAWN
const DAY = 86_400_000;

type AppWithHistory = {
  stage: Stage;
  source: string | null;
  appliedAt: Date | null;
  createdAt: Date;
  history: { to: Stage; at: Date }[];
};

/** Pure KPI computation — exported for unit tests. */
export function computeKpis(apps: AppWithHistory[]) {
  const reached = apps.map((a) => Math.max(idx(a.stage), ...a.history.map((h) => idx(h.to))));
  const applied = reached.filter((r) => r >= idx('APPLIED')).length;

  const funnel = PIPELINE.slice(1).map((s) => ({
    stage: s,
    count: reached.filter((r) => r >= idx(s)).length,
  }));

  let responded = 0;
  const responseDays: number[] = [];
  apps.forEach((a, i) => {
    if (reached[i] < idx('APPLIED')) return;
    const start = a.appliedAt ?? a.createdAt;
    const firstResponse = a.history
      .filter((h) => h.at >= start && !['SAVED', 'APPLIED', 'WITHDRAWN'].includes(h.to))
      .sort((x, y) => +x.at - +y.at)[0];
    if (firstResponse) {
      responded++;
      responseDays.push((+firstResponse.at - +start) / DAY);
    }
  });

  const byStage = Object.fromEntries(
    (Object.values(Stage) as Stage[]).map((s) => [s, apps.filter((a) => a.stage === s).length]),
  );
  const bySource: Record<string, number> = {};
  apps.forEach((a) => {
    const k = a.source?.trim() || 'Unknown';
    bySource[k] = (bySource[k] ?? 0) + 1;
  });

  const pct = (n: number) => (applied ? Math.round((n / applied) * 1000) / 10 : 0);
  return {
    total: apps.length,
    applied,
    responseRate: pct(responded),
    offerRate: pct(reached.filter((r) => r >= idx('OFFER')).length),
    avgDaysToResponse: responseDays.length
      ? Math.round((responseDays.reduce((s, d) => s + d, 0) / responseDays.length) * 10) / 10
      : null,
    funnel,
    byStage,
    bySource,
  };
}

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService) {}

  async summary(userId: string) {
    const apps = await this.prisma.application.findMany({
      where: { userId },
      select: { stage: true, source: true, appliedAt: true, createdAt: true, history: { select: { to: true, at: true } } },
    });
    // Parameterised ($queryRaw tagged template) — no string interpolation / SQL injection.
    const rows = await this.prisma.$queryRaw<{ week: Date; cnt: number }[]>`
      SELECT date_trunc('week', COALESCE("appliedAt", "createdAt")) AS week, COUNT(*)::int AS cnt
      FROM "Application"
      WHERE "userId" = ${userId}
      GROUP BY 1 ORDER BY 1 DESC LIMIT 12`;
    const perWeek = rows
      .reverse()
      .map((r) => ({ week: new Date(r.week).toISOString().slice(0, 10), cnt: Number(r.cnt) }));

    const openTasks = await this.prisma.task.count({ where: { done: false, application: { userId } } });
    const overdueTasks = await this.prisma.task.count({
      where: { done: false, dueAt: { lt: new Date() }, application: { userId } },
    });
    return { ...computeKpis(apps), perWeek, openTasks, overdueTasks };
  }
}

@Controller('reports')
@UseGuards(JwtGuard)
export class ReportsController {
  constructor(private reports: ReportsService) {}

  @Get('summary')
  summary(@UserId() userId: string) {
    return this.reports.summary(userId);
  }
}

@Module({ controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
