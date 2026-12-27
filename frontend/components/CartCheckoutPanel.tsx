'use client';

import { useEffect, useState } from 'react';
import type { Cart } from '../lib/types';
import { DietIcon } from './DietBadge';

interface Props {
  cart: Cart | null;
  confirmationId: string;
  expiresAtMs: number | null;
  requiresHighValueConfirm: boolean;
  highValueAck: boolean;
  busyAction: string | null;
  error: string | null;
  disabled: boolean;
  onHighValueAckChange: (v: boolean) => void;
  onUpdateQty: (dishId: string, qty: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onRefresh: () => void;
  onPreview: () => void;
  onPlace: () => void;
}

export function CartCheckoutPanel({
  cart,
  confirmationId,
  expiresAtMs,
  requiresHighValueConfirm,
  highValueAck,
  busyAction,
  error,
  disabled,
  onHighValueAckChange,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onRefresh,
  onPreview,
  onPlace,
}: Props) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!expiresAtMs || !confirmationId) {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [expiresAtMs, confirmationId]);

  const items = cart?.items || [];
  const total = cart?.total || 0;
  const itemCount = cart?.item_count || 0;
  const needsHighValue = requiresHighValueConfirm || Boolean(cart?.requires_high_value_confirm);
  const blockedByPolicy = Boolean(cart?.has_ineligible_items || cart?.has_closed_restaurant);
  const isExpired = Boolean(confirmationId) && secondsLeft === 0;

  return (
    <aside className="arch-card arch-accent-top overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-line bg-subtle/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink">
            Your Basket
          </h2>
          {itemCount > 0 && (
            <span className="rounded-full bg-limechip px-2 py-0.5 font-mono text-[10px] font-bold text-limechip-text">
              {itemCount}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={disabled || !!busyAction}
            onClick={onRefresh}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface hover:text-brand disabled:opacity-40"
            title="Refresh basket"
            aria-label="Refresh basket"
          >
            <svg
              viewBox="0 0 20 20"
              className={`h-3.5 w-3.5 ${busyAction === 'refresh' ? 'animate-spin' : ''}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6L17 7.5" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M17 3.5v4h-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {items.length > 0 && (
            <button
              className="btn-rose-ghost"
              type="button"
              disabled={disabled || !!busyAction}
              onClick={onClearCart}
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="p-4">
        {error && (
          <div
            className="mb-3 rounded-lg border border-alert-border bg-alert-soft px-3 py-2 text-xs font-semibold text-alert"
            role="alert"
          >
            {error}
          </div>
        )}

        {items.length > 0 ? (
          <>
            <div className="botanical-scroll max-h-[280px] divide-y divide-line overflow-y-auto pr-1">
              {items.map((x) => (
                <div key={x.dish_id} className="py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2">
                      <span className="mt-0.5">
                        <DietIcon vegType={x.veg_type} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold leading-snug text-ink">{x.name}</div>
                        <div className="text-[11px] text-ink-muted">
                          {x.restaurant} · <span className="font-mono">₹{x.unit_price}</span>
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-sm font-bold text-ink">
                      ₹{x.subtotal}
                    </span>
                  </div>

                  {(!x.restaurant_is_open || (!x.eligible && x.ineligibility_reason)) && (
                    <div className="mt-1.5 rounded-lg border border-alert-border bg-alert-soft px-2.5 py-1 text-[11px] font-semibold text-alert">
                      {!x.restaurant_is_open
                        ? 'This kitchen is currently closed.'
                        : x.ineligibility_reason}
                    </div>
                  )}

                  <div className="mt-2 flex items-center justify-between pl-6">
                    <div className="inline-flex h-7 items-center rounded-full border border-line bg-subtle px-0.5">
                      <button
                        type="button"
                        disabled={!!busyAction}
                        onClick={() => onUpdateQty(x.dish_id, x.quantity - 1)}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-ink hover:bg-surface hover:text-brand disabled:opacity-40"
                        aria-label={`Decrease quantity of ${x.name}`}
                      >
                        −
                      </button>
                      <span className="min-w-[20px] text-center font-mono text-xs font-bold text-ink">
                        {x.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={!!busyAction || x.quantity >= 20}
                        onClick={() => onUpdateQty(x.dish_id, x.quantity + 1)}
                        className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold text-ink hover:bg-surface hover:text-brand disabled:opacity-40"
                        aria-label={`Increase quantity of ${x.name}`}
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={!!busyAction}
                      onClick={() => onRemoveItem(x.dish_id)}
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:bg-alert-soft hover:text-alert disabled:opacity-40"
                      aria-label={`Remove ${x.name}`}
                    >
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Summary */}
            <div className="mt-3 space-y-1.5 border-t border-line pt-3 text-xs">
              <div className="flex items-center justify-between text-ink-secondary">
                <span>Safety validation</span>
                <span className={`font-semibold ${blockedByPolicy ? 'text-alert' : 'text-veg'}`}>
                  {blockedByPolicy ? 'Blocked' : 'Verified'}
                </span>
              </div>
              <div className="flex items-baseline justify-between pt-1">
                <span className="text-sm font-bold text-ink">Total Due</span>
                <span className="font-mono text-xl font-bold text-ink">₹{total}</span>
              </div>
            </div>

            {/* >₹2,000 Amber Confirmation Gate */}
            {needsHighValue && !confirmationId && (
              <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-lg border border-amberwarn-border bg-amberwarn-soft p-3 text-xs leading-relaxed text-amber-950">
                <input
                  type="checkbox"
                  checked={highValueAck}
                  onChange={(e) => onHighValueAckChange(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-500 accent-brand"
                />
                <span>
                  <strong className="block font-bold text-amberwarn">
                    High-Value Gate (&gt;₹2,000)
                  </strong>
                  I explicitly approve placing this order totaling{' '}
                  <span className="font-mono font-bold">₹{total}</span>.
                </span>
              </label>
            )}

            {/* Preview Ready / CTA */}
            {confirmationId && !isExpired ? (
              <div className="mt-3.5 rounded-lg border border-brand-border bg-brand-soft p-3">
                <div className="flex items-center justify-between text-xs font-bold text-brand">
                  <span>Preview verified</span>
                  {secondsLeft !== null && (
                    <span className="rounded-full bg-limechip px-2 py-0.5 font-mono text-[10px] font-bold text-limechip-text">
                      {secondsLeft}s
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-ink-secondary">
                  Confirm below or reply <strong className="text-ink">“yes”</strong> in chat.
                </p>
                <button
                  className="btn-emerald mt-2.5 w-full"
                  type="button"
                  disabled={!!busyAction || blockedByPolicy}
                  onClick={onPlace}
                >
                  {busyAction === 'place' ? 'Placing order…' : `Place Order · ₹${total}`}
                </button>
              </div>
            ) : (
              <button
                className="btn-emerald mt-3.5 w-full"
                type="button"
                disabled={disabled || !!busyAction || blockedByPolicy || (needsHighValue && !highValueAck)}
                onClick={onPreview}
              >
                {busyAction === 'preview'
                  ? 'Verifying basket…'
                  : isExpired
                    ? 'Preview Expired — Retry'
                    : `Review & Place Order · ₹${total}`}
              </button>
            )}
          </>
        ) : (
          <div className="py-7 text-center">
            <p className="font-display text-sm font-bold text-ink">Basket is empty</p>
            <p className="mt-1 text-xs text-ink-muted">
              Use the live menu strip or ask Genie for a dish recommendation.
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
