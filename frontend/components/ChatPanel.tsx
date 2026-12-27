'use client';

import { useEffect, useRef, useState } from 'react';
import type { ChatMessage, ToolTrace } from '../lib/types';

function summarizeTool(t: ToolTrace): string {
  const res = t.result as Record<string, unknown> | undefined;
  if (t.is_error) {
    return typeof res?.error === 'string' ? res.error : 'Blocked or unavailable';
  }
  switch (t.tool) {
    case 'search_restaurants':
      if (typeof res?.restaurant_count === 'number') {
        return `Found ${res.restaurant_count} matching kitchen${res.restaurant_count === 1 ? '' : 's'}`;
      }
      if (Array.isArray(res?.restaurants)) {
        return `Found ${res.restaurants.length} matching kitchen${res.restaurants.length === 1 ? '' : 's'}`;
      }
      return 'Searched nearby kitchens';
    case 'get_menu':
      return typeof res?.eligible_count === 'number'
        ? `Checked menu (${res.eligible_count} safe dish${res.eligible_count === 1 ? '' : 'es'})`
        : 'Checked restaurant menu';
    case 'add_to_cart':
      return typeof res?.total === 'number'
        ? `Added to basket (₹${res.total})`
        : 'Added item to basket';
    case 'update_cart_item':
      return typeof res?.total === 'number'
        ? `Updated quantity (₹${res.total})`
        : 'Updated basket item';
    case 'remove_from_cart':
      return 'Removed item from basket';
    case 'view_cart':
      return typeof res?.total === 'number'
        ? `Reviewed basket (₹${res.total})`
        : 'Reviewed basket';
    case 'preview_order':
      return res?.confirmation_id
        ? 'Created preview (awaiting confirmation)'
        : 'Verified checkout eligibility';
    case 'place_order':
      return res?.order_id ? `Placed order #${String(res.order_id).slice(0, 8)}` : 'Order submitted';
    case 'track_order':
      return res?.status ? `Status: ${res.status}` : 'Checked order status';
    case 'cancel_order':
      return 'Cancelled order';
    case 'llm_provider':
      return 'Switched to safe instant fallback';
    default:
      return t.tool.replaceAll('_', ' ');
  }
}

interface Props {
  messages: ChatMessage[];
  input: string;
  busy: boolean;
  statusLabel: string;
  city: string;
  onInputChange: (v: string) => void;
  onSend: (overrideText?: string) => void;
}

export function ChatPanel({
  messages,
  input,
  busy,
  statusLabel,
  city,
  onInputChange,
  onSend,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [openGroups, setOpenGroups] = useState<Record<number, boolean>>({});
  const [openPayloads, setOpenPayloads] = useState<Record<string, boolean>>({});

  const quickPrompts = [
    'Spicy veg dosa under ₹300',
    'Light Jain lunch',
    'Order 10 paneer biryanis',
    'Track my order',
  ];

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, busy]);

  function toggleGroup(idx: number) {
    setOpenGroups((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  function togglePayload(key: string) {
    setOpenPayloads((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="flex flex-col">
      {/* Scrollable conversation stream */}
      <div
        ref={scrollRef}
        className="botanical-scroll flex h-[340px] flex-col gap-3.5 overflow-y-auto px-1 py-2"
      >
        {messages.map((m, i) => {
          const isUser = m.role === 'user';
          const toolCount = m.tools?.length || 0;
          const groupOpen = !!openGroups[i];

          return (
            <div key={i} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
              <span className="mb-1 px-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                {isUser ? 'You' : 'Genie Concierge'}
              </span>

              <div
                className={`max-w-[90%] whitespace-pre-wrap px-4 py-3 text-sm leading-relaxed ${
                  isUser
                    ? 'rounded-lg border border-line bg-sage text-ink'
                    : m.isError
                      ? 'rounded-r-lg border border-alert-border border-l-4 border-l-alert bg-alert-soft text-alert'
                      : 'rounded-r-lg border border-line border-l-4 border-l-brand bg-surface text-ink shadow-panel'
                }`}
              >
                {m.text}
              </div>

              {/* Compact collapsed-by-default Agent Activity pill */}
              {!isUser && m.tools && toolCount > 0 && (
                <div className="mt-1.5 w-full max-w-[88%]">
                  <button
                    type="button"
                    onClick={() => toggleGroup(i)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink-secondary transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand"
                    aria-expanded={groupOpen}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        m.tools.some((t) => t.is_error) ? 'bg-amberwarn' : 'bg-veg'
                      }`}
                    />
                    <span>
                      Agent Activity · {toolCount} {toolCount === 1 ? 'call' : 'calls'}
                    </span>
                    <svg
                      viewBox="0 0 16 16"
                      className={`h-3 w-3 transition-transform ${groupOpen ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>

                  {groupOpen && (
                    <div className="mt-2 rounded-lg border border-line bg-subtle/40 p-3">
                      <ol className="space-y-2 border-l border-brand-border pl-3">
                        {m.tools.map((t, j) => {
                          const key = `${i}-${j}`;
                          const payloadOpen = !!openPayloads[key];
                          return (
                            <li key={key} className="relative">
                              <span
                                className={`absolute -left-[17px] top-1.5 h-2 w-2 rounded-full ring-2 ring-surface ${
                                  t.is_error ? 'bg-alert' : 'bg-brand'
                                }`}
                              />
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                  <span className="font-semibold text-ink">{summarizeTool(t)}</span>
                                  <span className="ml-1.5 rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-ink-muted ring-1 ring-line">
                                    {t.tool}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => togglePayload(key)}
                                  className="text-[11px] font-semibold text-brand hover:underline"
                                >
                                  {payloadOpen ? 'Hide' : 'Payload'}
                                </button>
                              </div>
                              {payloadOpen && (
                                <pre className="botanical-scroll mt-1.5 max-h-40 overflow-auto rounded-lg border border-line bg-surface p-2 font-mono text-[11px] leading-relaxed text-ink-secondary">
                                  {JSON.stringify({ arguments: t.arguments, result: t.result }, null, 2)}
                                </pre>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {busy && (
          <div className="flex flex-col items-start">
            <span className="mb-1 px-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              Genie Concierge
            </span>
            <div className="inline-flex items-center gap-2.5 rounded-r-lg border border-line border-l-4 border-l-brand bg-surface px-4 py-2.5 shadow-panel">
              <span className="inline-flex items-center gap-1" aria-hidden="true">
                <span className="status-dot" />
                <span className="status-dot status-dot-1" />
                <span className="status-dot status-dot-2" />
              </span>
              <span className="text-xs font-medium text-ink-secondary">
                {statusLabel || `Checking ${city} kitchens…`}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Quick prompt pills */}
      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
        {quickPrompts.map((q) => (
          <button
            key={q}
            type="button"
            disabled={busy}
            onClick={() => onSend(q)}
            className="rounded-full border border-line bg-subtle/60 px-3 py-1 text-[11px] font-semibold text-ink-secondary transition-colors hover:border-brand hover:bg-brand-soft hover:text-brand disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSend();
        }}
        className="mt-3 flex items-center gap-2"
      >
        <input
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder={`Ask for a craving, kitchen, or order update in ${city}…`}
          className="input-arch flex-1 py-2.5"
          disabled={busy}
          aria-label="Message Genie"
        />
        <button
          type="submit"
          className="btn-emerald shrink-0 px-5 py-2.5"
          disabled={busy || !input.trim()}
        >
          <span>{busy ? 'Sending…' : 'Send'}</span>
        </button>
      </form>
    </div>
  );
}
