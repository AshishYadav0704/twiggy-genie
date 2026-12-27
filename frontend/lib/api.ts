import type {
  Cart,
  GenieResponse,
  LoginPayload,
  MenuResponse,
  Order,
  PreviewResponse,
  Profile,
  RegisterPayload,
  RestaurantResult,
  UserProfile,
} from './types';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000').replace(/\/$/, '');
export const MCP_URL = `${API_URL}/mcp`;

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 401 && token && unauthorizedHandler) {
      unauthorizedHandler();
    }
    const detail =
      (data && typeof data.detail === 'string' && data.detail) ||
      (data && Array.isArray(data.detail) && data.detail[0]?.msg) ||
      `Request failed (${res.status})`;
    const err = new Error(detail) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export function createEvalToken(profile: Profile): Promise<{ token: string }> {
  return request('/api/eval/token', {
    method: 'POST',
    body: JSON.stringify(profile),
  });
}

export function signupAccount(payload: RegisterPayload): Promise<{ token: string }> {
  return request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginAccount(payload: LoginPayload): Promise<{ token: string }> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getProfile(token: string): Promise<UserProfile> {
  return request('/api/profile', {}, token);
}

export function searchRestaurants(
  token: string,
  params: {
    query?: string;
    cuisine?: string | null;
    veg?: boolean | null;
    max_price?: number | null;
    min_rating?: number;
    max_eta?: number | null;
    spice_min?: number | null;
  }
): Promise<{ restaurants: RestaurantResult[] }> {
  return request(
    '/api/restaurants/search',
    { method: 'POST', body: JSON.stringify(params) },
    token
  );
}

export function getMenu(token: string, restaurantId: string): Promise<MenuResponse> {
  return request(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`, {}, token);
}

export function getCart(token: string): Promise<Cart> {
  return request('/api/cart', {}, token);
}

export function addToCart(token: string, dishId: string, quantity = 1): Promise<Cart> {
  return request(
    '/api/cart/items',
    { method: 'POST', body: JSON.stringify({ dish_id: dishId, quantity }) },
    token
  );
}

export function updateCartItem(token: string, dishId: string, quantity: number): Promise<Cart> {
  return request(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    { method: 'PATCH', body: JSON.stringify({ quantity }) },
    token
  );
}

export function removeCartItem(token: string, dishId: string): Promise<Cart> {
  return request(
    `/api/cart/items/${encodeURIComponent(dishId)}`,
    { method: 'DELETE' },
    token
  );
}

export function clearCart(token: string): Promise<Cart> {
  return request('/api/cart', { method: 'DELETE' }, token);
}

export function previewOrder(token: string, confirmHighValue = false): Promise<PreviewResponse> {
  return request(
    '/api/orders/preview',
    { method: 'POST', body: JSON.stringify({ confirm_high_value: confirmHighValue }) },
    token
  );
}

export function placeOrder(token: string, confirmationId: string): Promise<Order> {
  return request(
    '/api/orders',
    { method: 'POST', body: JSON.stringify({ confirmation_id: confirmationId }) },
    token
  );
}

export function listOrders(token: string): Promise<{ orders: Order[] }> {
  return request('/api/orders', {}, token);
}

export function trackOrder(token: string, orderId: string): Promise<Order> {
  return request(`/api/orders/${encodeURIComponent(orderId)}`, {}, token);
}

export function cancelOrder(token: string, orderId: string): Promise<Order> {
  return request(
    `/api/orders/${encodeURIComponent(orderId)}/cancel`,
    { method: 'POST' },
    token
  );
}

export function sendGenieMessage(
  token: string,
  payload: {
    message: string;
    confirmation_id?: string | null;
    confirm_high_value?: boolean;
    history?: { role: 'user' | 'assistant'; content: string }[];
  }
): Promise<GenieResponse> {
  return request(
    '/api/genie/message',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}
