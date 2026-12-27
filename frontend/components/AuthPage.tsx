'use client';

import { useState } from 'react';
import { createEvalToken, getProfile, loginAccount, signupAccount } from '../lib/api';
import { saveSession } from '../lib/auth';
import type { DietType, StoredSession, UserProfile } from '../lib/types';
import { BrandMark, DietIcon } from './DietBadge';

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const COMMON_ALLERGENS = ['peanut', 'dairy', 'gluten', 'egg', 'soy', 'shellfish', 'tree_nut'];

const DIET_OPTIONS: { value: DietType; label: string; iconType: string }[] = [
  { value: 'veg', label: 'Veg', iconType: 'veg' },
  { value: 'jain', label: 'Jain', iconType: 'veg' },
  { value: 'eggetarian', label: 'Eggetarian', iconType: 'egg' },
  { value: 'nonveg', label: 'Non-veg', iconType: 'nonveg' },
];

type AuthMode = 'signin' | 'signup';

interface AuthPageProps {
  initialMode?: AuthMode;
  notice?: string | null;
  onAuthenticated: (session: StoredSession) => void;
}

export function AuthPage({
  initialMode = 'signin',
  notice = null,
  onAuthenticated,
}: AuthPageProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Create Account profile fields matching backend RegisterInput schema.
  const [city, setCity] = useState('Bengaluru');
  const [address, setAddress] = useState('');
  const [diet, setDiet] = useState<DietType>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [customAllergen, setCustomAllergen] = useState('');
  const [budget, setBudget] = useState('500');

  const [busy, setBusy] = useState(false);
  const [guestBusy, setGuestBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const anyBusy = busy || guestBusy;

  function switchMode(next: AuthMode) {
    setMode(next);
    setError(null);
  }

  function toggleAllergen(token: string) {
    setAllergens((prev) =>
      prev.includes(token) ? prev.filter((item) => item !== token) : [...prev, token]
    );
  }

  function collectAllergens(): string[] {
    const extras = customAllergen
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean);
    return Array.from(new Set([...allergens, ...extras]));
  }

  async function finalizeSession(token: string, fallback: UserProfile, isGuest = false) {
    let profile: UserProfile = fallback;
    try {
      const serverProfile = await getProfile(token);
      profile = {
        ...fallback,
        ...serverProfile,
        allergens: Array.isArray(serverProfile.allergens)
          ? serverProfile.allergens
          : fallback.allergens,
      };
    } catch {
      // Keep client-supplied profile if /api/profile is temporarily unavailable.
    }
    const session: StoredSession = { token, profile, isGuest };
    saveSession(session);
    onAuthenticated(session);
  }

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Please enter your email and password.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { token } = await loginAccount({ email: cleanEmail, password });
      await finalizeSession(
        token,
        { email: cleanEmail, city: 'Bengaluru', diet: 'veg', allergens: [], budget: 500 },
        false
      );
    } catch (err: any) {
      if (err?.status === 401) {
        setError('Invalid email or password. Please check your credentials and try again.');
      } else {
        setError(err?.message || 'Could not sign in right now. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    const parsedBudget = Number(budget);
    const safeBudget =
      Number.isFinite(parsedBudget) && parsedBudget >= 1
        ? Math.min(Math.round(parsedBudget), 100000)
        : 500;
    const normalizedAllergens = collectAllergens();

    setBusy(true);
    setError(null);
    try {
      const { token } = await signupAccount({
        email: cleanEmail,
        password,
        city,
        address: address.trim(),
        diet,
        allergens: normalizedAllergens,
        budget: safeBudget,
      });
      await finalizeSession(
        token,
        {
          email: cleanEmail,
          city,
          address: address.trim(),
          diet,
          allergens: normalizedAllergens,
          budget: safeBudget,
        },
        false
      );
    } catch (err: any) {
      setError(err?.message || 'Could not create your account. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGuestSession() {
    setGuestBusy(true);
    setError(null);
    const guestProfile: UserProfile = {
      email: null,
      city,
      address: '',
      diet,
      allergens: collectAllergens(),
      budget: 500,
    };
    try {
      const { token } = await createEvalToken({
        city: guestProfile.city,
        diet: guestProfile.diet,
        allergens: guestProfile.allergens,
        budget: guestProfile.budget,
      });
      await finalizeSession(token, guestProfile, true);
    } catch (err: any) {
      setError(err?.message || 'Could not start a guest session.');
    } finally {
      setGuestBusy(false);
    }
  }

  return (
    <section className="mx-auto flex w-full max-w-xl flex-col items-center py-6 sm:py-10">
      <div className="mb-5 text-center">
        <div className="mb-3 inline-flex items-center gap-2.5 rounded-full border border-brand-border bg-brand-soft px-3.5 py-1.5">
          <BrandMark />
          <span className="font-display text-sm font-bold tracking-tight text-brand">
            Twiggy Genie
          </span>
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {mode === 'signin' ? 'Welcome back to your table.' : 'Create your dining profile.'}
        </h1>
        <p className="mt-1.5 text-sm text-ink-secondary">
          {mode === 'signin'
            ? 'Sign in to restore your saved diet rules, basket, and live orders.'
            : 'Your diet and allergen guardrails are enforced server-side on every order.'}
        </p>
      </div>

      <div className="arch-card arch-accent-top w-full p-5 sm:p-7">
        {/* Segmented Toggle */}
        <div
          className="mb-6 grid grid-cols-2 rounded-full border border-line bg-subtle p-1"
          role="tablist"
          aria-label="Authentication mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signin'}
            disabled={anyBusy}
            onClick={() => switchMode('signin')}
            className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
              mode === 'signin'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            disabled={anyBusy}
            onClick={() => switchMode('signup')}
            className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
              mode === 'signup'
                ? 'bg-brand text-white'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Create Account
          </button>
        </div>

        {notice && !error && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-amberwarn-border bg-amberwarn-soft px-3.5 py-2.5 text-xs font-medium text-amberwarn"
          >
            {notice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-alert-border bg-alert-soft px-3.5 py-2.5 text-xs font-medium text-alert"
          >
            {error}
          </div>
        )}

        {mode === 'signin' ? (
          <form onSubmit={handleSignIn} className="space-y-4">
            <div>
              <label
                htmlFor="auth-signin-email"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
              >
                Email Address
              </label>
              <input
                id="auth-signin-email"
                type="email"
                autoComplete="email"
                required
                disabled={anyBusy}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="input-arch"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="auth-signin-password"
                  className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="text-[11px] font-semibold text-brand hover:underline"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              <input
                id="auth-signin-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={anyBusy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="input-arch"
              />
            </div>

            <button type="submit" disabled={anyBusy} className="btn-emerald w-full py-3">
              {busy ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  <span>Signing in…</span>
                </>
              ) : (
                'Sign In to Ordering Studio'
              )}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignUp} className="space-y-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="auth-signup-email"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                >
                  Email Address
                </label>
                <input
                  id="auth-signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={anyBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="input-arch"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label
                    htmlFor="auth-signup-password"
                    className="text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                  >
                    Password (min 8)
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-[11px] font-semibold text-brand hover:underline"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <input
                  id="auth-signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  disabled={anyBusy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="input-arch"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="auth-signup-city"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                >
                  Delivery City
                </label>
                <select
                  id="auth-signup-city"
                  value={city}
                  disabled={anyBusy}
                  onChange={(e) => setCity(e.target.value)}
                  className="input-arch"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="auth-signup-budget"
                  className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
                >
                  Per-Meal Budget (₹)
                </label>
                <input
                  id="auth-signup-budget"
                  type="number"
                  min={1}
                  max={100000}
                  step={50}
                  disabled={anyBusy}
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  placeholder="500"
                  className="input-arch font-mono"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-signup-address"
                className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary"
              >
                Delivery Address <span className="font-normal normal-case text-ink-muted">(optional)</span>
              </label>
              <input
                id="auth-signup-address"
                type="text"
                autoComplete="street-address"
                disabled={anyBusy}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Apartment, street, landmark"
                className="input-arch"
              />
            </div>

            <div>
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Dietary Preference
              </span>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DIET_OPTIONS.map((opt) => {
                  const active = diet === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={anyBusy}
                      onClick={() => setDiet(opt.value)}
                      className={`flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-brand bg-brand-soft text-brand'
                          : 'border-line bg-surface text-ink-secondary hover:border-brand/50 hover:text-ink'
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
              <span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-ink-secondary">
                Allergens to Block
              </span>
              <div className="flex flex-wrap gap-1.5">
                {COMMON_ALLERGENS.map((token) => {
                  const active = allergens.includes(token);
                  return (
                    <button
                      key={token}
                      type="button"
                      disabled={anyBusy}
                      onClick={() => toggleAllergen(token)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold capitalize transition-colors ${
                        active
                          ? 'border-alert-border bg-alert-soft text-alert'
                          : 'border-line bg-subtle text-ink-secondary hover:border-ink-muted'
                      }`}
                    >
                      {active ? `No ${token.replace('_', ' ')}` : token.replace('_', ' ')}
                    </button>
                  );
                })}
              </div>
              <input
                type="text"
                disabled={anyBusy}
                value={customAllergen}
                onChange={(e) => setCustomAllergen(e.target.value)}
                placeholder="Additional allergens (comma-separated)"
                className="input-arch mt-2 text-xs"
              />
            </div>

            <button type="submit" disabled={anyBusy} className="btn-emerald w-full py-3">
              {busy ? (
                <>
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  <span>Creating account…</span>
                </>
              ) : (
                'Create Account & Start Ordering'
              )}
            </button>
          </form>
        )}

        {/* Quick Guest Option */}
        <div className="my-5 flex items-center gap-3">
          <span className="h-px flex-1 bg-line" />
          <span className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">or</span>
          <span className="h-px flex-1 bg-line" />
        </div>

        <button
          type="button"
          disabled={anyBusy}
          onClick={handleGuestSession}
          className="btn-outline w-full py-2.5 text-xs"
        >
          {guestBusy ? (
            <>
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-brand/30 border-t-brand" />
              <span>Starting guest session…</span>
            </>
          ) : (
            'Continue with Quick Guest Session'
          )}
        </button>
        <p className="mt-2 text-center text-[11px] text-ink-muted">
          Guest sessions use {city} · {diet} defaults (editable anytime in Preferences).
        </p>
      </div>

      <div className="mt-4 grid w-full grid-cols-1 gap-2.5 text-[11px] text-ink-secondary sm:grid-cols-3">
        <div className="arch-card flex items-center gap-2 px-3.5 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-veg" />
          <span>Diet &amp; allergen checks</span>
        </div>
        <div className="arch-card flex items-center gap-2 px-3.5 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-amberwarn" />
          <span>&gt;₹2,000 approval gate</span>
        </div>
        <div className="arch-card flex items-center gap-2 px-3.5 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-alert" />
          <span>Prompt-injection safe</span>
        </div>
      </div>
    </section>
  );
}
