import type { StoredSession } from './types';

export const SESSION_STORAGE_KEY = 'twiggy_genie_session_v1';

export function loadSession(): StoredSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (!parsed || typeof parsed.token !== 'string' || !parsed.token.trim()) {
      return null;
    }
    if (!parsed.profile || typeof parsed.profile.city !== 'string') {
      return null;
    }
    return {
      token: parsed.token,
      profile: {
        id: parsed.profile.id,
        email: parsed.profile.email ?? null,
        address: parsed.profile.address ?? '',
        city: parsed.profile.city,
        diet: parsed.profile.diet || 'veg',
        allergens: Array.isArray(parsed.profile.allergens) ? parsed.profile.allergens : [],
        budget: Number.isFinite(parsed.profile.budget) ? parsed.profile.budget : 500,
      },
      isGuest: Boolean(parsed.isGuest),
    };
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or privacy-mode errors cleanly.
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors cleanly.
  }
}
