'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthPage } from '../components/AuthPage';
import { CartCheckoutPanel } from '../components/CartCheckoutPanel';
import { ChatPanel } from '../components/ChatPanel';
import { BrandMark, DietIcon } from '../components/DietBadge';
import { MenuBrowser } from '../components/MenuBrowser';
import { OrderTracker } from '../components/OrderTracker';
import { PreferencesDrawer } from '../components/PreferencesDrawer';
import {
  addToCart,
  cancelOrder,
  clearCart,
  createEvalToken,
  getCart,
  getProfile,
  listOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  sendGenieMessage,
  setUnauthorizedHandler,
  updateCartItem,
} from '../lib/api';
import { clearSession, loadSession, saveSession } from '../lib/auth';
import type { Cart, ChatMessage, DietType, Order, Profile, StoredSession } from '../lib/types';

type WorkspaceMode = 'split' | 'menu';
type MobileTab = 'workspace' | 'menu' | 'basket' | 'orders';

const DIET_LABELS: Record<DietType, string> = {
  veg: 'Veg',
  jain: 'Jain',
  eggetarian: 'Egg',
  nonveg: 'Non-veg',
};

export default function Home() {
  const [token, setToken] = useState('');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [city, setCity] = useState('Bengaluru');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState('peanut');
  const [budget, setBudget] = useState('500');
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [prefsOpen, setPrefsOpen] = useState(false);

  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('split');
  const [mobileTab, setMobileTab] = useState<MobileTab>('workspace');
  const railRef = useRef<HTMLDivElement>(null);

  const [input, setInput] = useState('');
  const [chatBusy, setChatBusy] = useState(false);
  const [agentStatus, setAgentStatus] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      text: 'Welcome! Set your preferences above to unlock safe menus and personalized recommendations.',
    },
  ]);

  const [cart, setCart] = useState<Cart | null>(null);
  const [confirmationId, setConfirmationId] = useState('');
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [requiresHighValueConfirm, setRequiresHighValueConfirm] = useState(false);
  const [highValueAck, setHighValueAck] = useState(false);
  const [cartBusy, setCartBusy] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  const [orders, setOrders] = useState<Order[]>([]);
  const [orderBusyId, setOrderBusyId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  const clearPreviewState = () => {
    setConfirmationId('');
    setExpiresAtMs(null);
  };

  const syncCart = useCallback(async (activeToken: string) => {
    const fresh = await getCart(activeToken);
    setCart(fresh);
    setRequiresHighValueConfirm(Boolean(fresh.requires_high_value_confirm));
    if (!fresh.requires_high_value_confirm) setHighValueAck(false);
    return fresh;
  }, []);

  const syncOrders = useCallback(async (activeToken: string) => {
    const data = await listOrders(activeToken);
    setOrders(data.orders);
    return data.orders;
  }, []);

  const resetWorkspaceState = useCallback(() => {
    setCart(null);
    setOrders([]);
    setConfirmationId('');
    setExpiresAtMs(null);
    setHighValueAck(false);
    setRequiresHighValueConfirm(false);
    setCartError(null);
    setOrderError(null);
    setPrefsOpen(false);
    setInput('');
    setWorkspaceMode('split');
    setMobileTab('workspace');
  }, []);

  const handleLogout = useCallback(
    (notice?: string) => {
      clearSession();
      setToken('');
      setUserEmail(null);
      setIsGuest(false);
      setAuthNotice(notice || null);
      resetWorkspaceState();
      setMessages([
        {
          role: 'assistant',
          text: 'Welcome! Sign in or create an account to unlock safe menus and personalized recommendations.',
        },
      ]);
    },
    [resetWorkspaceState]
  );

  // Register global 401 handler so stale/expired tokens clear cleanly and return to Login.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      handleLogout('Your session expired. Please sign in again.');
    });
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  const applyAuthenticatedSession = useCallback(
    async (session: StoredSession) => {
      const p = session.profile;
      setToken(session.token);
      setUserEmail(p.email ?? null);
      setIsGuest(Boolean(session.isGuest));
      setAuthNotice(null);
      setCity(p.city);
      setDiet(p.diet);
      setAllergens((p.allergens || []).join(', '));
      setBudget(String(p.budget || 500));
      resetWorkspaceState();
      setMessages([
        {
          role: 'assistant',
          text: `Ready for ${DIET_LABELS[p.diet].toLowerCase()} dining in ${p.city}${
            p.allergens?.length ? ` (blocking ${p.allergens.join(', ')})` : ''
          }. Browse the live menu strip above or tell me what you’re in the mood for.`,
        },
      ]);
      await Promise.all([syncCart(session.token), syncOrders(session.token)]);
    },
    [resetWorkspaceState, syncCart, syncOrders]
  );

  // Hydrate persisted session from localStorage on initial load.
  useEffect(() => {
    let active = true;
    const saved = loadSession();
    if (!saved) {
      setAuthReady(true);
      return;
    }

    (async () => {
      setToken(saved.token);
      setUserEmail(saved.profile.email ?? null);
      setIsGuest(Boolean(saved.isGuest));
      setCity(saved.profile.city);
      setDiet(saved.profile.diet);
      setAllergens(saved.profile.allergens.join(', '));
      setBudget(String(saved.profile.budget));
      setMessages([
        {
          role: 'assistant',
          text: `Welcome back${saved.profile.email ? `, ${saved.profile.email}` : ''}! Your ${DIET_LABELS[saved.profile.diet].toLowerCase()} preferences for ${saved.profile.city} are loaded.`,
        },
      ]);
      try {
        const [freshProfile] = await Promise.all([
          getProfile(saved.token),
          syncCart(saved.token),
          syncOrders(saved.token),
        ]);
        if (!active) return;
        const mergedProfile = {
          ...saved.profile,
          ...freshProfile,
          allergens: Array.isArray(freshProfile.allergens)
            ? freshProfile.allergens
            : saved.profile.allergens,
        };
        setUserEmail(mergedProfile.email ?? null);
        setCity(mergedProfile.city);
        setDiet(mergedProfile.diet);
        setAllergens(mergedProfile.allergens.join(', '));
        setBudget(String(mergedProfile.budget));
        saveSession({ token: saved.token, profile: mergedProfile, isGuest: saved.isGuest });
      } catch (e: any) {
        if (e?.status === 401) {
          handleLogout('Your session expired. Please sign in again.');
        }
      } finally {
        if (active) setAuthReady(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [handleLogout, syncCart, syncOrders]);

  // Poll active (non-terminal) orders every 5s so the progress bar updates live.
  useEffect(() => {
    if (!token) return;
    const hasActive = orders.some((o) => o.status !== 'DELIVERED' && o.status !== 'CANCELLED');
    if (!hasActive) return;
    const id = setInterval(() => {
      syncOrders(token).catch(() => {});
    }, 5000);
    return () => clearInterval(id);
  }, [token, orders, syncOrders]);

  async function handleCreateSession(profile: Profile) {
    setSessionBusy(true);
    setSessionError(null);
    try {
      const data = await createEvalToken(profile);
      const nextSession: StoredSession = {
        token: data.token,
        profile: { ...profile, email: null, address: '' },
        isGuest: true,
      };
      saveSession(nextSession);
      await applyAuthenticatedSession(nextSession);
    } catch (e: any) {
      setSessionError(e.message || 'Could not save preferences');
    } finally {
      setSessionBusy(false);
    }
  }

  async function handleSend(overrideText?: string) {
    const msg = (overrideText ?? input).trim();
    if (!msg || !token || chatBusy) return;
    if (!overrideText) setInput('');
    const history = messages.slice(-10).map((m) => ({ role: m.role, content: m.text }));
    setMessages((m) => [...m, { role: 'user', text: msg }]);
    setChatBusy(true);
    setCartError(null);

    const low = msg.toLowerCase();
    if (low.includes('track') || low.includes('status')) {
      setAgentStatus('Checking order status…');
    } else if (low.includes('cancel')) {
      setAgentStatus('Updating order status…');
    } else if (['yes', 'confirm', 'place it', 'place order'].includes(low)) {
      setAgentStatus('Verifying preview & placing order…');
    } else {
      setAgentStatus(`Scanning ${city} kitchens…`);
    }

    try {
      const d = await sendGenieMessage(token, {
        message: msg,
        confirmation_id: confirmationId || null,
        confirm_high_value: highValueAck,
        history,
      });
      setMessages((m) => [...m, { role: 'assistant', text: d.reply, tools: d.tool_calls || [] }]);

      if (d.cart) {
        setCart(d.cart);
        setRequiresHighValueConfirm(
          Boolean(d.requires_high_value_confirm || d.cart.requires_high_value_confirm)
        );
      } else {
        await syncCart(token);
      }

      if (d.confirmation_id) {
        setConfirmationId(d.confirmation_id);
        setExpiresAtMs(Date.now() + (d.expires_in_seconds ?? 300) * 1000);
        setRequiresHighValueConfirm(false);
      } else if (d.order) {
        clearPreviewState();
        setHighValueAck(false);
        setRequiresHighValueConfirm(false);
        await syncOrders(token);
      } else if (d.requires_high_value_confirm) {
        clearPreviewState();
        setRequiresHighValueConfirm(true);
      }
    } catch (e: any) {
      setMessages((m) => [
        ...m,
        { role: 'assistant', text: `Sorry — ${e.message || 'request failed'}.`, isError: true },
      ]);
      syncCart(token).catch(() => {});
    } finally {
      setChatBusy(false);
      setAgentStatus('');
    }
  }

  async function handleAddDish(dishId: string, name: string) {
    if (!token) return;
    setAddingDishId(dishId);
    setCartError(null);
    try {
      const updated = await addToCart(token, dishId, 1);
      setCart(updated);
      clearPreviewState();
      setRequiresHighValueConfirm(Boolean(updated.requires_high_value_confirm));
      setMessages((m) => [
        ...m,
        { role: 'assistant', text: `Added ${name} to your basket (total ₹${updated.total}).` },
      ]);
    } catch (e: any) {
      setCartError(e.message || 'Could not add item');
    } finally {
      setAddingDishId(null);
    }
  }

  async function handleUpdateQty(dishId: string, qty: number) {
    if (!token) return;
    setCartBusy('qty');
    setCartError(null);
    try {
      const updated =
        qty <= 0 ? await removeCartItem(token, dishId) : await updateCartItem(token, dishId, qty);
      setCart(updated);
      clearPreviewState();
      setRequiresHighValueConfirm(Boolean(updated.requires_high_value_confirm));
      if (!updated.requires_high_value_confirm) setHighValueAck(false);
    } catch (e: any) {
      setCartError(e.message || 'Could not update basket item');
    } finally {
      setCartBusy(null);
    }
  }

  async function handleRemoveItem(dishId: string) {
    if (!token) return;
    setCartBusy('remove');
    setCartError(null);
    try {
      const updated = await removeCartItem(token, dishId);
      setCart(updated);
      clearPreviewState();
      setRequiresHighValueConfirm(Boolean(updated.requires_high_value_confirm));
      if (!updated.requires_high_value_confirm) setHighValueAck(false);
    } catch (e: any) {
      setCartError(e.message || 'Could not remove item');
    } finally {
      setCartBusy(null);
    }
  }

  async function handleClearCart() {
    if (!token) return;
    setCartBusy('clear');
    setCartError(null);
    try {
      const updated = await clearCart(token);
      setCart(updated);
      clearPreviewState();
      setHighValueAck(false);
      setRequiresHighValueConfirm(false);
    } catch (e: any) {
      setCartError(e.message || 'Could not clear basket');
    } finally {
      setCartBusy(null);
    }
  }

  async function handleRefreshCart() {
    if (!token) return;
    setCartBusy('refresh');
    setCartError(null);
    try {
      await syncCart(token);
    } catch (e: any) {
      setCartError(e.message || 'Could not refresh basket');
    } finally {
      setCartBusy(null);
    }
  }

  async function handlePreview() {
    if (!token) return;
    setCartBusy('preview');
    setCartError(null);
    try {
      const p = await previewOrder(token, highValueAck);
      setCart(p.cart);
      setConfirmationId(p.confirmation_id);
      setExpiresAtMs(Date.now() + p.expires_in_seconds * 1000);
      setRequiresHighValueConfirm(false);
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          text: `Basket preview verified (total ₹${p.cart.total}). Click "Place Order" in the left rail or reply "yes".`,
        },
      ]);
    } catch (e: any) {
      const msg = e.message || 'Could not create preview';
      setCartError(msg);
      if (msg.includes('2,000')) setRequiresHighValueConfirm(true);
    } finally {
      setCartBusy(null);
    }
  }

  async function handlePlace() {
    if (!token || !confirmationId) return;
    setCartBusy('place');
    setCartError(null);
    try {
      const placed = await placeOrder(token, confirmationId);
      clearPreviewState();
      setHighValueAck(false);
      setRequiresHighValueConfirm(false);
      await Promise.all([syncCart(token), syncOrders(token)]);
      setMobileTab('orders');
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          text: `Order confirmed! #${placed.order_id.slice(0, 8)} · ₹${placed.total}. Live status is updating in the tracker.`,
        },
      ]);
    } catch (e: any) {
      setCartError(e.message || 'Could not place order');
      if (e.status === 409) clearPreviewState();
      syncCart(token).catch(() => {});
    } finally {
      setCartBusy(null);
    }
  }

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    setOrderBusyId(orderId);
    setOrderError(null);
    try {
      await cancelOrder(token, orderId);
      await syncOrders(token);
      setMessages((m) => [
        ...m,
        { role: 'assistant', text: `Order #${orderId.slice(0, 8)} has been cancelled.` },
      ]);
    } catch (e: any) {
      setOrderError(e.message || 'Could not cancel order');
      syncOrders(token).catch(() => {});
    } finally {
      setOrderBusyId(null);
    }
  }

  const cartCount = cart?.item_count || 0;
  const cartTotal = cart?.total || 0;
  const activeAllergenSummary = allergens
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  const accountLabel = userEmail || (isGuest ? 'Guest' : 'Account');
  const accountInitial = (userEmail ? userEmail[0] : 'G').toUpperCase();

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      {/* Top Architectural Utility Bar */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <div className="flex items-baseline gap-2">
              <span className="font-display text-base font-bold tracking-tight text-ink">
                Twiggy Genie
              </span>
              <span className="hidden rounded-full bg-limechip px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-limechip-text sm:inline-block">
                Ordering Studio
              </span>
            </div>
          </div>

          {token && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPrefsOpen(true)}
                className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:border-brand hover:bg-brand-soft"
              >
                <span className="h-2 w-2 rounded-full bg-brand" />
                <span>{city}</span>
                <span className="hidden h-3 w-px bg-line sm:inline-block" />
                <span className="hidden items-center gap-1.5 sm:inline-flex">
                  <DietIcon vegType={diet === 'nonveg' ? 'nonveg' : diet === 'eggetarian' ? 'egg' : 'veg'} />
                  <span>{DIET_LABELS[diet]}</span>
                  {activeAllergenSummary.length > 0 && (
                    <span className="text-alert">· No {activeAllergenSummary[0]}</span>
                  )}
                </span>
                <span className="text-[10px] text-brand underline sm:ml-1">Edit</span>
              </button>

              {/* Account Pill + Logout */}
              <div className="hidden items-center gap-1.5 rounded-full border border-line bg-surface py-1 pl-1.5 pr-1 md:flex">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-brand-soft font-mono text-[11px] font-bold text-brand">
                  {accountInitial}
                </span>
                <span
                  className="max-w-[140px] truncate text-xs font-semibold text-ink"
                  title={accountLabel}
                >
                  {accountLabel}
                </span>
                <button
                  type="button"
                  onClick={() => handleLogout()}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold text-alert transition-colors hover:bg-alert-soft"
                >
                  Log out
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleLogout()}
                className="inline-flex items-center rounded-full border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-alert transition-colors hover:bg-alert-soft md:hidden"
              >
                Log out
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileTab('basket');
                  railRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="inline-flex items-center gap-2 rounded-full bg-brand px-3.5 py-1.5 text-xs font-bold text-white transition-colors hover:bg-brand-hover"
              >
                <span className="hidden sm:inline">Basket</span>
                <span className="rounded-full bg-limechip px-1.5 py-0.5 font-mono text-[10px] font-bold text-limechip-text">
                  {cartCount}
                </span>
                {cartTotal > 0 && (
                  <span className="hidden font-mono text-[11px] md:inline">₹{cartTotal}</span>
                )}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pb-24 pt-5 sm:px-6 lg:pb-10">
        {!authReady ? (
          <div className="flex min-h-[50vh] items-center justify-center">
            <div className="flex items-center gap-2.5 rounded-full border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink-secondary shadow-panel">
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-brand/25 border-t-brand" />
              <span>Restoring your session…</span>
            </div>
          </div>
        ) : !token ? (
          <AuthPage
            initialMode="signin"
            notice={authNotice}
            onAuthenticated={(session) => {
              applyAuthenticatedSession(session).catch(() => {});
            }}
          />
        ) : (
          /* Inverted 2-Column Layout: Fixed Left Rail (~340px) + Right Main Workspace */
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
            {/* LEFT FIXED RAIL: Your Basket & Live Order Tracker */}
            <div ref={railRef} className="space-y-4 lg:sticky lg:top-[74px]">
              <div className={mobileTab === 'basket' ? 'block' : 'hidden lg:block'}>
                <CartCheckoutPanel
                  cart={cart}
                  confirmationId={confirmationId}
                  expiresAtMs={expiresAtMs}
                  requiresHighValueConfirm={requiresHighValueConfirm}
                  highValueAck={highValueAck}
                  busyAction={cartBusy}
                  error={cartError}
                  disabled={!token}
                  onHighValueAckChange={setHighValueAck}
                  onUpdateQty={handleUpdateQty}
                  onRemoveItem={handleRemoveItem}
                  onClearCart={handleClearCart}
                  onRefresh={handleRefreshCart}
                  onPreview={handlePreview}
                  onPlace={handlePlace}
                />
              </div>

              <div className={mobileTab === 'orders' ? 'block' : 'hidden lg:block'}>
                <OrderTracker
                  orders={orders}
                  busyOrderId={orderBusyId}
                  error={orderError}
                  onRefresh={() => syncOrders(token).catch((e: any) => setOrderError(e.message))}
                  onCancel={handleCancelOrder}
                />
              </div>
            </div>

            {/* RIGHT MAIN WORKSPACE: Segmented Split-View Dock (Live Menu Strip + Genie Chat) */}
            <section
              className={`space-y-4 ${
                mobileTab === 'basket' || mobileTab === 'orders' ? 'hidden lg:block' : 'block'
              }`}
            >
              {/* Compact Workspace Header & Dock Switcher */}
              <div className="arch-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <h1 className="font-display text-lg font-bold tracking-tight text-ink">
                    {workspaceMode === 'split' ? 'Split Workspace' : `Menu Explorer · ${city}`}
                  </h1>
                  <p className="text-xs text-ink-muted">
                    {workspaceMode === 'split'
                      ? 'Browse live dish rows alongside Genie—add dishes or ask in chat seamlessly.'
                      : 'Inspect full menus, allergen flags, spice levels, and ETAs.'}
                  </p>
                </div>

                <div
                  className="inline-flex rounded-full border border-line bg-subtle p-0.5"
                  role="tablist"
                  aria-label="Workspace view"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={workspaceMode === 'split'}
                    onClick={() => {
                      setWorkspaceMode('split');
                      setMobileTab('workspace');
                    }}
                    className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                      workspaceMode === 'split'
                        ? 'bg-brand text-white'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Split View
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={workspaceMode === 'menu'}
                    onClick={() => {
                      setWorkspaceMode('menu');
                      setMobileTab('menu');
                    }}
                    className={`rounded-full px-3.5 py-1 text-xs font-bold transition-colors ${
                      workspaceMode === 'menu'
                        ? 'bg-brand text-white'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Full Menu
                  </button>
                </div>
              </div>

              {workspaceMode === 'menu' ? (
                <div className="arch-card arch-accent-top p-4">
                  <MenuBrowser
                    token={token}
                    city={city}
                    cart={cart}
                    addingDishId={addingDishId}
                    mode="full"
                    onAddDish={handleAddDish}
                    onUpdateQty={handleUpdateQty}
                  />
                </div>
              ) : (
                <>
                  {/* Simultaneous Live Menu Strip (no tab switch needed!) */}
                  <div className="arch-card p-4">
                    <MenuBrowser
                      token={token}
                      city={city}
                      cart={cart}
                      addingDishId={addingDishId}
                      mode="strip"
                      onAddDish={handleAddDish}
                      onUpdateQty={handleUpdateQty}
                      onExpandFull={() => {
                        setWorkspaceMode('menu');
                        setMobileTab('menu');
                      }}
                    />
                  </div>

                  {/* Genie Concierge Chat */}
                  <div className="arch-card arch-accent-top p-4">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
                      <div className="flex items-center gap-2">
                        <h2 className="font-display text-sm font-bold uppercase tracking-wide text-ink">
                          Genie Concierge
                        </h2>
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[10px] font-bold text-brand">
                          Confirms before ordering
                        </span>
                      </div>
                      <span className="text-[11px] text-ink-muted">
                        Profile: <strong className="text-ink">{DIET_LABELS[diet]}</strong>
                        {activeAllergenSummary.length > 0 && (
                          <>
                            {' '}
                            · No <strong className="text-alert">{activeAllergenSummary.join(', ')}</strong>
                          </>
                        )}
                      </span>
                    </div>

                    <ChatPanel
                      messages={messages}
                      input={input}
                      busy={chatBusy}
                      statusLabel={agentStatus}
                      city={city}
                      onInputChange={setInput}
                      onSend={handleSend}
                    />
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Mobile Bottom Dock */}
      {token && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-line bg-surface px-2 py-2 lg:hidden"
          aria-label="Mobile navigation"
        >
          {(
            [
              { id: 'workspace', label: 'Split' },
              { id: 'menu', label: 'Menu' },
              { id: 'basket', label: `Basket (${cartCount})` },
              { id: 'orders', label: `Orders (${orders.length})` },
            ] as { id: MobileTab; label: string }[]
          ).map((item) => {
            const active = mobileTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileTab(item.id);
                  if (item.id === 'workspace') setWorkspaceMode('split');
                  if (item.id === 'menu') setWorkspaceMode('menu');
                }}
                className={`rounded-full px-2 py-1.5 text-xs font-bold transition-colors ${
                  active ? 'bg-brand text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      )}

      <footer className="hidden border-t border-line bg-surface py-3.5 lg:block">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-2 px-6 text-[11px] text-ink-muted">
          <span>Twiggy Genie · Botanical Ordering Studio</span>
          <span>Diet, allergen, closed-kitchen &amp; confirmation guardrails enforced server-side</span>
        </div>
      </footer>

      <PreferencesDrawer
        open={prefsOpen}
        city={city}
        diet={diet}
        allergens={allergens}
        budget={budget}
        busy={sessionBusy}
        error={sessionError}
        onClose={() => setPrefsOpen(false)}
        onCityChange={setCity}
        onDietChange={setDiet}
        onAllergensChange={setAllergens}
        onBudgetChange={setBudget}
        onSubmit={handleCreateSession}
      />
    </div>
  );
}
