'use client';
import { useCallback, useEffect, useState } from 'react';
import { api, Contact } from '@/lib/api';

const EMPTY = { name: '', companyName: '', title: '', email: '', phone: '', linkedin: '', notes: '' };

export default function Contacts() {
  const [rows, setRows] = useState<Contact[]>([]);
  const [q, setQ] = useState('');
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState('');

  const load = useCallback(() => api<Contact[]>(`/contacts${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setRows), [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await api('/contacts', { body: Object.fromEntries(Object.entries(f).filter(([, v]) => v)) });
      setF(EMPTY);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div>
        <div className="mb-4 flex items-center gap-3">
          <h1 className="text-xl font-semibold">Contacts</h1>
          <div className="flex-1" />
          <input className="input w-64" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2.5">Name</th><th className="px-4 py-2.5">Company</th><th className="px-4 py-2.5">Title</th><th className="px-4 py-2.5">Email / phone</th><th /></tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5 font-medium">
                    {c.linkedin ? <a href={c.linkedin} target="_blank" rel="noreferrer" className="text-brand-700 hover:underline">{c.name}</a> : c.name}
                    {c.notes && <div className="text-xs font-normal text-slate-500">{c.notes}</div>}
                  </td>
                  <td className="px-4 py-2.5">{c.company?.name ?? '—'}</td>
                  <td className="px-4 py-2.5">{c.title || '—'}</td>
                  <td className="px-4 py-2.5">{c.email && <a className="text-brand-600" href={`mailto:${c.email}`}>{c.email}</a>} {c.phone}</td>
                  <td className="px-4 py-2.5 text-right">
                    <button className="text-xs text-slate-400 hover:text-rose-600"
                      onClick={() => confirm(`Delete ${c.name}?`) && api(`/contacts/${c.id}`, { method: 'DELETE' }).then(load)}>Delete</button>
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">No contacts yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <form onSubmit={add} className="card h-fit space-y-2.5 p-4">
        <h2 className="text-sm font-semibold">Add contact</h2>
        {(['name', 'companyName', 'title', 'email', 'phone', 'linkedin'] as const).map((k) => (
          <div key={k}>
            <label className="label">{k === 'companyName' ? 'Company' : k === 'linkedin' ? 'LinkedIn URL' : k}</label>
            <input className="input" required={k === 'name'} type={k === 'email' ? 'email' : 'text'} value={f[k]}
              onChange={(e) => setF({ ...f, [k]: e.target.value })} />
          </div>
        ))}
        <div>
          <label className="label">Notes</label>
          <textarea className="input h-16" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </div>
        {error && <p className="text-sm text-rose-600">{error}</p>}
        <button className="btn-primary w-full">Add contact</button>
      </form>
    </div>
  );
}
