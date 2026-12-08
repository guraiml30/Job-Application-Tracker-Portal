'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, Application, fmtDate, STAGES, STAGE_LABEL } from '@/lib/api';
import { AppDetail } from '@/components/AppDetail';
import { NewApplication } from '@/components/NewApplication';
import { StageBadge } from '@/components/StageBadge';

function toCsv(rows: Application[]) {
  const head = ['company', 'roleTitle', 'stage', 'location', 'source', 'url', 'tags', 'skills', 'updatedAt'];
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = rows.map((a) =>
    [a.company?.name, a.roleTitle, a.stage, a.location, a.source, a.url, a.tags.join(';'), a.skills.join(';'), a.updatedAt].map(esc).join(','),
  );
  return [head.join(','), ...lines].join('\n');
}

export default function Applications() {
  const [rows, setRows] = useState<Application[]>([]);
  const [q, setQ] = useState('');
  const [stage, setStage] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (q) p.set('q', q);
    if (stage) p.set('stage', stage);
    return api<Application[]>(`/applications?${p}`).then(setRows);
  }, [q, stage]);

  useEffect(() => {
    const t = setTimeout(load, 250); // debounce quick search
    return () => clearTimeout(t);
  }, [load]);

  const exportCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'applications.csv' }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Applications</h1>
        <div className="flex-1" />
        <input className="input w-72" placeholder="Search role, company, skill, tag…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-48" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">All stages</option>
          {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
        <button className="btn-ghost" onClick={exportCsv}>Export CSV</button>
        <button className="btn-primary" onClick={() => setCreating(true)}>+ New</button>
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Role</th><th className="px-4 py-2.5">Company</th><th className="px-4 py-2.5">Stage</th>
              <th className="px-4 py-2.5">Location</th><th className="px-4 py-2.5">Source</th><th className="px-4 py-2.5">Open tasks</th>
              <th className="px-4 py-2.5">Updated</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => setOpen(a.id)}>
                <td className="px-4 py-2.5 font-medium">{a.roleTitle}</td>
                <td className="px-4 py-2.5">{a.company?.name ?? '—'}</td>
                <td className="px-4 py-2.5"><StageBadge stage={a.stage} /></td>
                <td className="px-4 py-2.5">{a.location || '—'}</td>
                <td className="px-4 py-2.5">{a.source || '—'}</td>
                <td className="px-4 py-2.5">{a._count?.tasks || '—'}</td>
                <td className="px-4 py-2.5 text-slate-500">{fmtDate(a.updatedAt)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-400">No applications match.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <AppDetail appId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {creating && <NewApplication onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
}
