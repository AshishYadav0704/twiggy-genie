'use client';

import { useEffect, useMemo, useState } from 'react';
import { getMenu, searchRestaurants } from '../lib/api';
import type { Cart, DishSummary, MenuResponse, RestaurantResult } from '../lib/types';
import { DietIcon } from './DietBadge';

const CUISINES = ['', 'South Indian', 'North Indian', 'Chinese', 'Biryani', 'Healthy', 'Desserts', 'Street Food'];

interface Props {
  token: string;
  city: string;
  cart: Cart | null;
  addingDishId: string | null;
  mode?: 'strip' | 'full';
  onAddDish: (dishId: string, name: string) => Promise<void>;
  onUpdateQty: (dishId: string, qty: number) => void;
  onExpandFull?: () => void;
}

export function MenuBrowser({
  token,
  city,
  cart,
  addingDishId,
  mode = 'full',
  onAddDish,
  onUpdateQty,
  onExpandFull,
}: Props) {
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [restaurants, setRestaurants] = useState<RestaurantResult[]>([]);
  const [selectedMenu, setSelectedMenu] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [menuLoading, setMenuLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qtyByDishId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart?.items || []) {
      map[item.dish_id] = item.quantity;
    }
    return map;
  }, [cart]);

  async function runSearch(overrideCuisine?: string) {
    const activeCuisine = overrideCuisine !== undefined ? overrideCuisine : cuisine;
    setLoading(true);
    setError(null);
    try {
      const data = await searchRestaurants(token, {
        query: query.trim(),
        cuisine: activeCuisine || null,
        max_price: maxPrice ? Number(maxPrice) : null,
        max_eta: maxEta ? Number(maxEta) : null,
      });
      setRestaurants(data.restaurants);
    } catch (e: any) {
      setError(e.message || 'Could not search kitchens');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setSelectedMenu(null);
    runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, city]);

  async function openMenu(restaurantId: string) {
    setMenuLoading(true);
    setError(null);
    try {
      const data = await getMenu(token, restaurantId);
      setSelectedMenu(data);
    } catch (e: any) {
      setError(e.message || 'Could not load menu');
    } finally {
      setMenuLoading(false);
    }
  }

  function renderDishAction(dishId: string, name: string, blocked: boolean) {
    const inCartQty = qtyByDishId[dishId] || 0;
    const isBusy = addingDishId === dishId;

    if (blocked) {
      return (
        <span className="inline-flex h-8 min-w-[74px] items-center justify-center rounded-full border border-line bg-subtle px-3 text-[11px] font-semibold text-ink-muted">
          Blocked
        </span>
      );
    }

    if (inCartQty > 0) {
      return (
        <div className="inline-flex h-8 items-center rounded-full border border-brand bg-brand-soft px-1">
          <button
            type="button"
            onClick={() => onUpdateQty(dishId, inCartQty - 1)}
            className="flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold text-brand transition-colors hover:bg-brand hover:text-white"
            aria-label={`Remove one ${name}`}
          >
            −
          </button>
          <span className="min-w-[22px] text-center font-mono text-xs font-bold text-ink">
            {inCartQty}
          </span>
          <button
            type="button"
            disabled={inCartQty >= 20}
            onClick={() => onUpdateQty(dishId, inCartQty + 1)}
            className="flex h-6 w-6 items-center justify-center rounded-full text-sm font-bold text-brand transition-colors hover:bg-brand hover:text-white disabled:opacity-40"
            aria-label={`Add one more ${name}`}
          >
            +
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        disabled={isBusy}
        onClick={() => onAddDish(dishId, name)}
        className="inline-flex h-8 min-w-[74px] items-center justify-center rounded-full border border-brand bg-surface px-3 text-xs font-bold text-brand transition-colors hover:bg-brand hover:text-white active:scale-[0.97] disabled:opacity-50"
      >
        {isBusy ? '…' : '+ Add'}
      </button>
    );
  }

  // Compact horizontal dish row helper (reused by both Live Strip & Full Explorer)
  function renderDishRow(
    d: DishSummary,
    restaurantName: string | null,
    blocked: boolean
  ) {
    return (
      <div
        key={d.id}
        className={`flex items-center justify-between gap-3 rounded-lg border border-line px-3.5 py-2.5 transition-colors ${
          blocked ? 'bg-subtle/60 opacity-75' : 'bg-surface hover:border-brand-border'
        }`}
      >
        {/* Left: Diet icon + title + allergen pills + rating */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <DietIcon vegType={d.veg_type} />
            <span className="truncate text-sm font-semibold text-ink">{d.name}</span>
            {d.jain_friendly && (
              <span className="rounded-full bg-limechip px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-limechip-text">
                Jain
              </span>
            )}
            <span className="inline-flex items-center gap-0.5 rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
              ★ {d.rating.toFixed(1)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
            {restaurantName && <span className="font-medium text-ink-secondary">{restaurantName}</span>}
            {restaurantName && <span>·</span>}
            <span className="font-mono">~{d.eta_minutes}m</span>
            <span>·</span>
            <span>Spice {d.spice_level}/5</span>
            {d.allergens?.map((alg) => (
              <span
                key={alg}
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold capitalize ${
                  d.eligible === false
                    ? 'border border-alert-border bg-alert-soft text-alert'
                    : 'bg-subtle text-ink-secondary'
                }`}
              >
                {alg.replace('_', ' ')}
              </span>
            ))}
          </div>
          {d.ineligibility_reason && (
            <p className="mt-1 text-[11px] font-semibold text-alert">
              {d.ineligibility_reason}
            </p>
          )}
        </div>

        {/* Right: Mono price + pill stepper / Add */}
        <div className="flex shrink-0 items-center gap-3">
          <span className="font-mono text-sm font-bold text-ink">₹{d.price}</span>
          {renderDishAction(d.id, d.name, blocked)}
        </div>
      </div>
    );
  }

  // Strip mode: compact top filter bar + live horizontal list rows shown simultaneously with Genie Chat
  if (mode === 'strip') {
    const stripItems = restaurants
      .filter((r) => r.is_open)
      .flatMap((r) => r.matching_dishes.slice(0, 2).map((d) => ({ r, d })))
      .slice(0, 6);

    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-sm font-bold text-ink">Live Menu Strip</h2>
            <span className="rounded-full bg-limechip px-2 py-0.5 font-mono text-[10px] font-bold text-limechip-text">
              {city}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Quick filter dish…"
                className="input-arch w-40 py-1 text-xs sm:w-48"
                aria-label="Quick filter dishes"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-semibold text-ink transition-colors hover:border-brand hover:text-brand"
              >
                {loading ? '…' : 'Go'}
              </button>
            </form>
            {onExpandFull && (
              <button
                type="button"
                onClick={onExpandFull}
                className="rounded-full bg-subtle px-3 py-1 text-[11px] font-semibold text-brand transition-colors hover:bg-brand-soft"
              >
                Full menu →
              </button>
            )}
          </div>
        </div>

        {/* Horizontal cuisine quick filter */}
        <div className="botanical-scroll flex gap-1.5 overflow-x-auto pb-1">
          {CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c || 'all'}
                type="button"
                onClick={() => {
                  setCuisine(c);
                  runSearch(c);
                }}
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-brand-border'
                }`}
              >
                {c || 'All'}
              </button>
            );
          })}
        </div>

        {error && (
          <div className="rounded-lg border border-alert-border bg-alert-soft px-3 py-2 text-xs font-semibold text-alert">
            {error}
          </div>
        )}

        {loading ? (
          <div className="rounded-lg border border-dashed border-line bg-subtle/40 py-4 text-center text-xs text-ink-muted">
            Refreshing safe dishes in {city}…
          </div>
        ) : stripItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-line bg-subtle/40 py-4 text-center text-xs text-ink-muted">
            No matching dishes for that filter. Try “All”.
          </div>
        ) : (
          <div className="botanical-scroll max-h-[210px] space-y-2 overflow-y-auto pr-1">
            {stripItems.map(({ r, d }) => renderDishRow(d, r.name, !r.is_open))}
          </div>
        )}
      </div>
    );
  }

  // Full Menu Explorer mode (still compact horizontal list rows!)
  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
        className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_100px_100px_auto]"
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search dish, cuisine, or kitchen…"
          className="input-arch"
          aria-label="Search dish or restaurant"
        />
        <div className="relative">
          <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink-muted">
            ≤₹
          </span>
          <input
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            type="number"
            min={1}
            placeholder="Price"
            className="input-arch pl-7 font-mono"
            aria-label="Max price in rupees"
          />
        </div>
        <div className="relative">
          <input
            value={maxEta}
            onChange={(e) => setMaxEta(e.target.value)}
            type="number"
            min={1}
            placeholder="ETA"
            className="input-arch pr-8 font-mono"
            aria-label="Max ETA in minutes"
          />
          <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink-muted">
            m
          </span>
        </div>
        <button className="btn-emerald px-5 py-2" type="submit" disabled={loading}>
          {loading ? '…' : 'Apply'}
        </button>
      </form>

      {!selectedMenu && (
        <div className="botanical-scroll flex gap-1.5 overflow-x-auto pb-1">
          {CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c || 'all'}
                type="button"
                onClick={() => {
                  setCuisine(c);
                  runSearch(c);
                }}
                className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-brand bg-brand text-white'
                    : 'border-line bg-surface text-ink-secondary hover:border-brand-border'
                }`}
              >
                {c || 'All cuisines'}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div
          className="rounded-lg border border-alert-border bg-alert-soft px-3.5 py-2 text-xs font-semibold text-alert"
          role="alert"
        >
          {error}
        </div>
      )}

      {selectedMenu ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-subtle/60 px-4 py-3">
            <div>
              <button
                type="button"
                onClick={() => setSelectedMenu(null)}
                className="mb-1 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                ← Back to {city} kitchens
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold text-ink">
                  {selectedMenu.restaurant.name}
                </h3>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    selectedMenu.restaurant.is_open
                      ? 'bg-limechip text-limechip-text'
                      : 'bg-alert-soft text-alert'
                  }`}
                >
                  {selectedMenu.restaurant.is_open ? 'Open' : 'Closed'}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
                <span>{selectedMenu.restaurant.cuisine}</span>
                <span>·</span>
                <span className="font-mono font-bold text-ink">
                  ★ {selectedMenu.restaurant.rating.toFixed(1)}
                </span>
                <span>·</span>
                <span className="font-mono">{selectedMenu.restaurant.open_hours}</span>
              </div>
            </div>
          </div>

          {!selectedMenu.restaurant.is_open && (
            <div className="rounded-lg border border-amberwarn-border bg-amberwarn-soft px-3.5 py-2 text-xs font-semibold text-amberwarn">
              This kitchen is currently closed and cannot accept orders.
            </div>
          )}

          {menuLoading ? (
            <p className="py-8 text-center text-sm text-ink-muted">Loading menu…</p>
          ) : (
            <div className="botanical-scroll max-h-[460px] space-y-2 overflow-y-auto pr-1">
              {selectedMenu.dishes.map((d) =>
                renderDishRow(
                  d,
                  null,
                  !selectedMenu.restaurant.is_open || d.eligible === false
                )
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="botanical-scroll max-h-[500px] space-y-3 overflow-y-auto pr-1">
          {loading && (
            <p className="py-8 text-center text-sm text-ink-muted">Searching kitchens in {city}…</p>
          )}
          {!loading && restaurants.length === 0 && (
            <div className="rounded-lg border border-dashed border-line bg-subtle/40 px-6 py-10 text-center">
              <p className="text-sm font-semibold text-ink">No eligible dishes matched</p>
              <p className="mt-1 text-xs text-ink-muted">
                Try relaxing cuisine, price, or ETA filters.
              </p>
            </div>
          )}
          {!loading &&
            restaurants.map((r) => (
              <div key={r.restaurant_id} className="rounded-lg border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-subtle/40 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-sm font-bold text-ink">{r.name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        r.is_open
                          ? 'bg-limechip text-limechip-text'
                          : 'bg-alert-soft text-alert'
                      }`}
                    >
                      {r.is_open ? 'Open' : 'Closed'}
                    </span>
                    <span className="font-mono text-xs font-bold text-ink">
                      ★ {r.rating.toFixed(1)}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">~{r.eta_minutes}m</span>
                    <span className="text-xs text-ink-secondary">· {r.cuisine}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMenu(r.restaurant_id)}
                    className="btn-outline px-3 py-1 text-xs"
                  >
                    Full menu
                  </button>
                </div>
                {r.matching_dishes.length > 0 && (
                  <div className="space-y-1.5 p-2.5">
                    {r.matching_dishes.slice(0, 3).map((d) =>
                      renderDishRow(d, null, !r.is_open)
                    )}
                  </div>
                )}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
