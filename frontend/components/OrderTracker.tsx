'use client';

import type { Order } from '../lib/types';

const DEFAULT_STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const STAGE_LABEL: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

interface Props {
  orders: Order[];
  busyOrderId: string | null;
  error: string | null;
  onRefresh: () => void;
  onCancel: (orderId: string) => void;
}

export function OrderTracker({ orders, busyOrderId, error, onRefresh, onCancel }: Props) {
  return (
    <section className="arch-card overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-subtle/50 px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink">
            Order Tracker
          </h2>
          {orders.length > 0 && (
            <span className="rounded-full bg-surface px-2 py-0.5 font-mono text-[10px] font-bold text-ink-secondary ring-1 ring-line">
              {orders.length}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface hover:text-brand"
          title="Refresh orders"
          aria-label="Refresh orders"
        >
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6L17 7.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M17 3.5v4h-4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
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

        {orders.length === 0 ? (
          <p className="text-xs leading-relaxed text-ink-muted">
            Active deliveries and status milestones will track here automatically once placed.
          </p>
        ) : (
          <div className="space-y-3">
            {orders.map((o) => {
              const stages = o.stages?.length ? o.stages : DEFAULT_STAGES;
              const currentIdx = stages.indexOf(o.status);
              const isCancelled = o.status === 'CANCELLED';
              const isDelivered = o.status === 'DELIVERED';
              const itemSummary = o.items
                .map((it) => `${it.quantity}× ${it.name}`)
                .slice(0, 2)
                .join(', ');

              return (
                <div
                  key={o.order_id}
                  className="rounded-lg border border-line bg-subtle/40 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-ink">
                          #{o.order_id.slice(0, 8)}
                        </span>
                        <span className="font-mono text-xs font-semibold text-ink-secondary">
                          ₹{o.total}
                        </span>
                      </div>
                      {itemSummary && (
                        <p className="mt-0.5 truncate text-[11px] text-ink-muted">{itemSummary}</p>
                      )}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                        isCancelled
                          ? 'bg-alert-soft text-alert'
                          : isDelivered
                            ? 'bg-veg-soft text-veg'
                            : 'bg-limechip text-limechip-text'
                      }`}
                    >
                      {STAGE_LABEL[o.status] || o.status}
                    </span>
                  </div>

                  {!isCancelled && (
                    <div className="mt-3 grid grid-cols-5 gap-1">
                      {stages.map((st, idx) => {
                        const done = idx < currentIdx;
                        const active = idx === currentIdx;
                        return (
                          <div key={st} className="flex flex-col items-center">
                            <span
                              className={`h-1.5 w-full rounded-full ${
                                done
                                  ? 'bg-brand'
                                  : active
                                    ? 'bg-brand-hover'
                                    : 'bg-line'
                              }`}
                            />
                            <span
                              className={`mt-1 text-center text-[9px] font-semibold ${
                                active
                                  ? 'text-brand'
                                  : done
                                    ? 'text-ink'
                                    : 'text-ink-muted'
                              }`}
                            >
                              {STAGE_LABEL[st]?.split(' ')[0] || st}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {o.cancellable && (
                    <button
                      className="btn-rose-ghost mt-2.5 w-full border border-alert-border bg-surface py-1.5"
                      type="button"
                      disabled={busyOrderId === o.order_id}
                      onClick={() => onCancel(o.order_id)}
                    >
                      {busyOrderId === o.order_id ? 'Cancelling…' : 'Cancel order'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
