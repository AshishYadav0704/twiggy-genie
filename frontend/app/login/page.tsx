'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthPage } from '../../components/AuthPage';
import { BrandMark } from '../../components/DietBadge';
import { loadSession } from '../../lib/auth';
import type { StoredSession } from '../../lib/types';

export default function LoginRoutePage() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const existing = loadSession();
    if (existing?.token) {
      router.replace('/');
      return;
    }
    setChecked(true);
  }, [router]);

  function handleAuthenticated(_session: StoredSession) {
    router.replace('/');
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <BrandMark />
            <span className="font-display text-base font-bold tracking-tight text-ink">
              Twiggy Genie
            </span>
          </Link>
          <span className="rounded-full bg-limechip px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-limechip-text">
            Account Access
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1360px] flex-1 items-start justify-center px-4 pb-10 pt-4 sm:px-6">
        {checked ? (
          <AuthPage initialMode="signin" onAuthenticated={handleAuthenticated} />
        ) : (
          <div className="mt-16 flex items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink-secondary shadow-panel">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
            <span>Checking session…</span>
          </div>
        )}
      </main>
    </div>
  );
}
