'use client';
import { useState } from 'react';
import { api } from '@/lib/api';

const SAMPLE = `company,roleTitle,url,stage,location,source,tags
Google,Software Engineer Intern,https://careers.google.com/jobs/1,APPLIED,Bengaluru,Careers page,dream
Microsoft,SDE Intern,https://careers.microsoft.com/1,OA,Hyderabad,LinkedIn,
Infosys,Systems Engineer,,SAVED,Pune,Campus,mass-hiring
`;

export default function ImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<{ imported: number; failed: number; errors: { row: number; error: string }[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError('');
    setResult(null);
    const form = new FormData();
    form.append('file', file);
    try {
      setResult(await api('/import/csv', { form }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const sample = () => {
    const url = URL.createObjectURL(new Blob([SAMPLE], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: 'jobtracker-sample.csv' }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-xl font-semibold">Bulk import</h1>
      <div className="card space-y-3 p-5 text-sm">
        <p>Upload a <b>CSV</b> (or a JSON array) with headers: <code className="rounded bg-slate-100 px-1">company, roleTitle, url, stage, location, source</code>. Optional: <code className="rounded bg-slate-100 px-1">salary, tags, jd</code>. Missing companies are created automatically; stage defaults to SAVED.</p>
        <button className="btn-ghost -ml-3" onClick={sample}>⬇ Download sample CSV</button>
        <form onSubmit={upload} className="flex items-center gap-3">
          <input type="file" accept=".csv,.json,text/csv,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button className="btn-primary" disabled={!file || busy}>{busy ? 'Importing…' : 'Import'}</button>
        </form>
        {error && <p className="text-rose-600">{error}</p>}
        {result && (
          <div className="rounded-lg bg-emerald-50 p-3 text-emerald-900">
            Imported <b>{result.imported}</b> application(s){result.failed ? `, ${result.failed} failed` : ''}.
            {result.errors.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-rose-700">{result.errors.map((er) => <li key={er.row}>Row {er.row}: {er.error}</li>)}</ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
