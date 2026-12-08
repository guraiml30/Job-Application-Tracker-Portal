'use client';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, STAGE_LABEL, Stage } from '@/lib/api';

interface Summary {
  total: number;
  applied: number;
  responseRate: number;
  offerRate: number;
  avgDaysToResponse: number | null;
  openTasks: number;
  overdueTasks: number;
  funnel: { stage: Stage; count: number }[];
  perWeek: { week: string; cnt: number }[];
  bySource: Record<string, number>;
  byStage: Record<Stage, number>;
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </div>
  );
}

export default function Reports() {
  const [d, setD] = useState<Summary | null>(null);
  useEffect(() => { api<Summary>('/reports/summary').then(setD); }, []);
  if (!d) return <p className="text-sm text-slate-500">Loading…</p>;

  const funnel = d.funnel.map((f) => ({ ...f, label: STAGE_LABEL[f.stage] }));
  const sources = Object.entries(d.bySource).sort((a, b) => b[1] - a[1]);
  const maxSource = Math.max(1, ...sources.map(([, n]) => n));

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Reports</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Applications" value={d.total} hint={`${d.applied} submitted`} />
        <Kpi label="Response rate" value={`${d.responseRate}%`} hint="any reply after applying" />
        <Kpi label="Offer rate" value={`${d.offerRate}%`} hint="of submitted" />
        <Kpi label="Avg. time to response" value={d.avgDaysToResponse == null ? '—' : `${d.avgDaysToResponse} d`} />
        <Kpi label="Open tasks" value={d.openTasks} />
        <Kpi label="Overdue tasks" value={d.overdueTasks} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Applications per week</h2>
          <div className="h-64">
            <ResponsiveContainer>
              <LineChart data={d.perWeek} margin={{ left: -20, right: 10 }}>
                <CartesianGrid stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip />
                <Line type="monotone" dataKey="cnt" name="Applications" stroke="#4f46e5" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Stage funnel <span className="font-normal text-slate-400">(applications that reached each stage)</span></h2>
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={funnel} layout="vertical" margin={{ left: 40, right: 20 }}>
                <CartesianGrid stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                <YAxis type="category" dataKey="label" tick={{ fontSize: 11 }} width={110} />
                <Tooltip />
                <Bar dataKey="count" name="Applications" fill="#6366f1" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="card p-4">
        <h2 className="mb-3 text-sm font-semibold">By source</h2>
        <ul className="space-y-2 text-sm">
          {sources.map(([s, n]) => (
            <li key={s} className="flex items-center gap-3">
              <span className="w-32 truncate">{s}</span>
              <div className="h-2 flex-1 rounded bg-slate-100"><div className="h-2 rounded bg-brand-500" style={{ width: `${(n / maxSource) * 100}%` }} /></div>
              <span className="w-8 text-right tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
