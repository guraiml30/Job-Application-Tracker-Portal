'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

const NAV = [
  { href: '/dashboard', label: 'Board' },
  { href: '/applications', label: 'Applications' },
  { href: '/tasks', label: 'Tasks' },
  { href: '/contacts', label: 'Contacts' },
  { href: '/reports', label: 'Reports' },
  { href: '/import', label: 'Import' },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ name?: string; email: string } | null>(null);

  useEffect(() => {
    api('/auth/me').then(setUser).catch(() => undefined);
  }, []);

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    router.push('/login');
  }

  if (!user) return <div className="p-10 text-center text-sm text-slate-500">Loading…</div>;

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center gap-6 px-4 py-2.5">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
            <img src="/icon.svg" alt="" className="h-7 w-7" /> Job Tracker
          </Link>
          <nav className="flex flex-1 gap-1 overflow-x-auto text-sm">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 ${path.startsWith(n.href) ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <span className="hidden text-sm text-slate-500 md:inline">{user.name || user.email}</span>
          <button onClick={logout} className="btn-ghost">Sign out</button>
        </div>
      </header>
      <main className="mx-auto max-w-[1600px] p-4">{children}</main>
    </div>
  );
}
