'use client';

import { useEffect } from 'react';
import type { DietType, Profile } from '../lib/types';
import { SessionForm } from './SessionForm';

interface Props {
  open: boolean;
  city: string;
  diet: DietType;
  allergens: string;
  budget: string;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onCityChange: (v: string) => void;
  onDietChange: (v: DietType) => void;
  onAllergensChange: (v: string) => void;
  onBudgetChange: (v: string) => void;
  onSubmit: (profile: Profile) => void;
}

export function PreferencesDrawer({
  open,
  city,
  diet,
  allergens,
  budget,
  busy,
  error,
  onClose,
  onCityChange,
  onDietChange,
  onAllergensChange,
  onBudgetChange,
  onSubmit,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Delivery Preferences"
    >
      <button
        type="button"
        className="fixed inset-0 bg-ink/35 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Close delivery preferences"
      />

      <div className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-line border-t-2 border-t-brand bg-surface shadow-drawer">
        <div className="flex items-center justify-between border-b border-line bg-subtle/50 px-6 py-4">
          <div>
            <h2 className="font-display text-lg font-bold text-ink">Delivery Preferences</h2>
            <p className="text-xs text-ink-muted">
              Changes reset your active basket to enforce fresh safety checks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink-secondary transition-colors hover:border-brand hover:text-brand"
            aria-label="Close"
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="botanical-scroll flex-1 overflow-y-auto px-6 py-5">
          <SessionForm
            city={city}
            diet={diet}
            allergens={allergens}
            budget={budget}
            busy={busy}
            error={error}
            layout="drawer"
            submitLabel="Apply & Refresh Basket"
            onCityChange={onCityChange}
            onDietChange={onDietChange}
            onAllergensChange={onAllergensChange}
            onBudgetChange={onBudgetChange}
            onSubmit={onSubmit}
          />
        </div>
      </div>
    </div>
  );
}
