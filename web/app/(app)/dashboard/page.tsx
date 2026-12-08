'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, Application, STAGES, STAGE_LABEL, Stage } from '@/lib/api';
import { AppDetail } from '@/components/AppDetail';
import { NewApplication } from '@/components/NewApplication';

const ACCENT: Record<Stage, string> = {
  SAVED: 'border-t-slate-400', APPLIED: 'border-t-sky-500', OA: 'border-t-violet-500', SCREEN: 'border-t-indigo-500',
  TECH: 'border-t-amber-500', HM: 'border-t-orange-500', OFFER: 'border-t-emerald-500', ACCEPTED: 'border-t-green-600',
  REJECT: 'border-t-rose-500', WITHDRAWN: 'border-t-zinc-400',
};

export default function Board() {
  const [apps, setApps] = useState<Application[]>([]);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [dragOver, setDragOver] = useState<Stage | null>(null);
  const [hideClosed, setHideClosed] = useState(false);

  const load = useCallback(() => api<Application[]>('/applications').then(setApps), []);
  useEffect(() => { load(); }, [load]);

  const cols = useMemo(() => {
    const q = filter.toLowerCase();
    const grouped = Object.fromEntries(STAGES.map((s) => [s, [] as Application[]])) as Record<Stage, Application[]>;
    apps
      .filter((a) => !q || `${a.roleTitle} ${a.company?.name ?? ''} ${a.location ?? ''} ${a.tags.join(' ')}`.toLowerCase().includes(q))
      .forEach((a) => grouped[a.stage].push(a));
    return grouped;
  }, [apps, filter]);

  const visible = STAGES.filter((s) => !(hideClosed && (s === 'REJECT' || s === 'WITHDRAWN')));

  async function move(id: string, stage: Stage) {
    const prev = apps;
    setApps(apps.map((a) => (a.id === id ? { ...a, stage } : a))); // optimistic
    try {
      await api(`/applications/${id}/stage`, { method: 'PATCH', body: { stage } });
    } catch {
      setApps(prev);
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Pipeline</h1>
        <span className="text-sm text-slate-500">{apps.length} applications</span>
        <div className="flex-1" />
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={hideClosed} onChange={(e) => setHideClosed(e.target.checked)} /> Hide rejected/withdrawn
        </label>
        <input className="input w-64" placeholder="Filter cards…" value={filter} onChange={(e) => setFilter(e.target.value)} />
        <button className="btn-primary" onClick={() => setCreating(true)}>+ New application</button>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-4">
        {visible.map((s) => (
          <div key={s}
            onDragOver={(e) => { e.preventDefault(); setDragOver(s); }}
            onDragLeave={() => setDragOver(null)}
            onDrop={(e) => { e.preventDefault(); setDragOver(null); move(e.dataTransfer.getData('text/plain'), s); }}
            className={`flex w-64 shrink-0 flex-col rounded-xl border-t-4 bg-slate-100/80 p-2.5 ${ACCENT[s]} ${dragOver === s ? 'ring-2 ring-brand-500' : ''}`}>
            <div className="mb-2 flex items-center justify-between px-1 text-sm font-semibold">
              <span>{STAGE_LABEL[s]}</span>
              <span className="chip bg-white text-slate-600">{cols[s].length}</span>
            </div>
            <div className="min-h-[120px] space-y-2">
              {cols[s].map((a) => (
                <div key={a.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', a.id)} onClick={() => setOpen(a.id)}
                  className="cursor-pointer rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition hover:shadow-md">
                  <div className="text-sm font-medium leading-snug">{a.roleTitle}</div>
                  <div className="mt-0.5 text-xs text-slate-500">{a.company?.name ?? '—'} · {a.location || '—'}</div>
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {a.tags.map((t) => <span key={t} className="chip bg-brand-50 text-brand-700">#{t}</span>)}
                    {a.skills.slice(0, 3).map((sk) => <span key={sk} className="chip bg-slate-100 text-slate-600">{sk}</span>)}
                    {!!a._count?.tasks && <span className="chip ml-auto bg-amber-50 text-amber-700">{a._count.tasks} task{a._count.tasks > 1 ? 's' : ''}</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {open && <AppDetail appId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {creating && <NewApplication onClose={() => setCreating(false)} onCreated={load} />}
    </div>
  );
}
