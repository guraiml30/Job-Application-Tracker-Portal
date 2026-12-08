'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, fmtDateTime, Task } from '@/lib/api';
import { AppDetail } from '@/components/AppDetail';

export default function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [showDone, setShowDone] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => api<Task[]>(`/tasks?upcoming=${!showDone}`).then(setTasks), [showDone]);
  useEffect(() => { load(); }, [load]);

  const now = new Date();
  const groups: [string, Task[]][] = [
    ['Overdue', tasks.filter((t) => !t.done && new Date(t.dueAt) < now)],
    ['Next 7 days', tasks.filter((t) => !t.done && new Date(t.dueAt) >= now && +new Date(t.dueAt) - +now < 7 * 864e5)],
    ['Later', tasks.filter((t) => !t.done && +new Date(t.dueAt) - +now >= 7 * 864e5)],
    ['Done', tasks.filter((t) => t.done)],
  ];

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-xl font-semibold">Tasks & reminders</h1>
        <div className="flex-1" />
        <label className="flex items-center gap-1.5 text-sm text-slate-600">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show completed
        </label>
      </div>
      {groups.filter(([, list]) => list.length).map(([label, list]) => (
        <div key={label} className="mb-5">
          <h2 className={`mb-2 text-sm font-semibold ${label === 'Overdue' ? 'text-rose-600' : 'text-slate-600'}`}>{label} ({list.length})</h2>
          <ul className="card divide-y divide-slate-100">
            {list.map((t) => (
              <li key={t.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <input type="checkbox" checked={t.done}
                  onChange={() => api(`/tasks/${t.id}`, { method: 'PATCH', body: { done: !t.done } }).then(load)} />
                <div className="flex-1">
                  <div className={t.done ? 'text-slate-400 line-through' : 'font-medium'}>{t.title}</div>
                  <button className="text-xs text-brand-600 hover:underline" onClick={() => setOpen(t.applicationId)}>
                    {t.application?.roleTitle} @ {t.application?.company?.name ?? '—'}
                  </button>
                </div>
                <span className="text-xs text-slate-500">{fmtDateTime(t.dueAt)}</span>
                <a className="text-xs text-brand-600 hover:underline" href={`/api/tasks/${t.id}/ics`}>.ics</a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {!tasks.length && <p className="card p-10 text-center text-sm text-slate-400">Nothing due. Add tasks from any application.</p>}
      {open && <AppDetail appId={open} onClose={() => setOpen(null)} onChanged={load} />}
    </div>
  );
}
