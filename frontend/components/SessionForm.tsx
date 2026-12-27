'use client';

import type { DietType, Profile } from '../lib/types';
import { DietIcon } from './DietBadge';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const COMMON_ALLERGENS = ['peanut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish', 'tree_nut'];

const DIET_OPTIONS: { value: DietType; label: string; iconType: string }[] = [
  { value: 'veg', label: 'Vegetarian', iconType: 'veg' },
  { value: 'jain', label: 'Jain', iconType: 'veg' },
  { value: 'eggetarian', label: 'Eggetarian', iconType: 'egg' },
  { value: 'nonveg', label: 'Non-veg', iconType: 'nonveg' },
];

interface Props {
  city: string;
  diet: DietType;
  allergens: string;
  budget: string;
  busy: boolean;
  error: string | null;
  submitLabel?: string;
  layout?: 'horizontal' | 'drawer';
  onCityChange: (v: string) => void;
  onDietChange: (v: DietType) => void;
  onAllergensChange: (v: string) => void;
  onBudgetChange: (v: string) => void;
  onSubmit: (profile: Profile) => void;
}

export function SessionForm({
  city,
  diet,
  allergens,
  budget,
  busy,
  error,
  submitLabel = 'Launch Ordering Studio',
  layout = 'drawer',
  onCityChange,
  onDietChange,
  onAllergensChange,
  onBudgetChange,
  onSubmit,
}: Props) {
  const activeAllergens = allergens
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);

  function toggleAllergen(token: string) {
    const exists = activeAllergens.includes(token);
    const next = exists
      ? activeAllergens.filter((a) => a !== token)
      : [...activeAllergens, token];
    onAllergensChange(next.join(', '));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedBudget = Number(budget);
    onSubmit({
      city,
      diet,
      allergens: allergens
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      budget: Number.isFinite(parsedBudget) && parsedBudget > 0 ? Math.round(parsedBudget) : 500,
    });
  }

  if (layout === 'horizontal') {
    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {/* Step 1: City */}
          <div className="rounded-lg border border-line bg-subtle/50 p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand font-mono text-[10px] font-bold text-white">
                01
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                City
              </span>
            </div>
            <select
              value={city}
              onChange={(e) => onCityChange(e.target.value)}
              className="input-arch"
              disabled={busy}
              aria-label="Delivery city"
            >
              {CITIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>

          {/* Step 2: Diet */}
          <div className="rounded-lg border border-line bg-subtle/50 p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand font-mono text-[10px] font-bold text-white">
                02
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Diet Rule
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {DIET_OPTIONS.map((opt) => {
                const active = diet === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={busy}
                    onClick={() => onDietChange(opt.value)}
                    className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-brand bg-brand-soft text-brand'
                        : 'border-line bg-surface text-ink-secondary hover:border-brand-border'
                    }`}
                  >
                    <DietIcon vegType={opt.iconType} />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 3: Allergens */}
          <div className="rounded-lg border border-line bg-subtle/50 p-3.5">
            <div className="mb-2 flex items-center gap-2">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand font-mono text-[10px] font-bold text-white">
                03
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Block Allergens
              </span>
            </div>
            <input
              value={allergens}
              onChange={(e) => onAllergensChange(e.target.value)}
              placeholder="peanut, shellfish…"
              className="input-arch mb-2"
              disabled={busy}
              aria-label="Allergens to block"
            />
            <div className="flex flex-wrap gap-1">
              {COMMON_ALLERGENS.slice(0, 5).map((item) => {
                const selected = activeAllergens.includes(item);
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={busy}
                    onClick={() => toggleAllergen(item)}
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize transition-colors ${
                      selected
                        ? 'border-alert-border bg-alert-soft text-alert'
                        : 'border-line bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {selected ? '× ' : '+ '}
                    {item.replace('_', ' ')}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4: Budget & Start */}
          <div className="flex flex-col justify-between rounded-lg border border-line bg-subtle/50 p-3.5">
            <div>
              <div className="mb-2 flex items-center gap-2">
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand font-mono text-[10px] font-bold text-white">
                  04
                </span>
                <span className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                  Meal Budget
                </span>
              </div>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-xs font-semibold text-ink-muted">
                  ₹
                </span>
                <input
                  value={budget}
                  onChange={(e) => onBudgetChange(e.target.value)}
                  type="number"
                  min={1}
                  max={100000}
                  className="input-arch pl-7 font-mono"
                  disabled={busy}
                  aria-label="Budget per meal in rupees"
                />
              </div>
            </div>
            <button className="btn-emerald mt-3 w-full py-2" type="submit" disabled={busy}>
              {busy ? 'Starting…' : submitLabel}
            </button>
          </div>
        </div>

        {error && (
          <div
            className="rounded-lg border border-alert-border bg-alert-soft px-3.5 py-2 text-xs font-semibold text-alert"
            role="alert"
          >
            {error}
          </div>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          Delivery City
        </span>
        <div className="grid grid-cols-3 gap-2">
          {CITIES.map((c) => {
            const active = city === c;
            return (
              <button
                key={c}
                type="button"
                disabled={busy}
                onClick={() => onCityChange(c)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-brand-border hover:bg-subtle'
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          Dietary Rule
        </span>
        <div className="grid grid-cols-2 gap-2">
          {DIET_OPTIONS.map((opt) => {
            const active = diet === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                disabled={busy}
                onClick={() => onDietChange(opt.value)}
                className={`flex items-center gap-2 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-surface text-ink-secondary hover:bg-subtle'
                }`}
              >
                <DietIcon vegType={opt.iconType} />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          Blocked Allergens
        </label>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {COMMON_ALLERGENS.map((item) => {
            const selected = activeAllergens.includes(item);
            return (
              <button
                key={item}
                type="button"
                disabled={busy}
                onClick={() => toggleAllergen(item)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                  selected
                    ? 'border-alert-border bg-alert-soft text-alert'
                    : 'border-line bg-surface text-ink-secondary hover:bg-subtle'
                }`}
              >
                {selected ? '× ' : '+ '}
                {item.replace('_', ' ')}
              </button>
            );
          })}
        </div>
        <input
          value={allergens}
          onChange={(e) => onAllergensChange(e.target.value)}
          placeholder="Custom allergens, comma-separated"
          className="input-arch"
          disabled={busy}
          aria-label="Allergens to avoid"
        />
      </div>

      <div>
        <label className="mb-2 block text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          Default Meal Budget
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 font-mono text-sm font-semibold text-ink-muted">
            ₹
          </span>
          <input
            value={budget}
            onChange={(e) => onBudgetChange(e.target.value)}
            type="number"
            min={1}
            max={100000}
            className="input-arch pl-8 font-mono"
            disabled={busy}
            aria-label="Budget per meal in rupees"
          />
        </div>
        <p className="mt-1.5 text-xs text-ink-muted">
          Orders above <span className="font-mono font-semibold text-amberwarn">₹2,000</span> require explicit approval.
        </p>
      </div>

      {error && (
        <div
          className="rounded-lg border border-alert-border bg-alert-soft px-3.5 py-2.5 text-xs font-semibold text-alert"
          role="alert"
        >
          {error}
        </div>
      )}

      <button className="btn-emerald w-full py-2.5" type="submit" disabled={busy}>
        {busy ? 'Applying preferences…' : submitLabel}
      </button>
    </form>
  );
}
