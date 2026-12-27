export type DietType = 'veg' | 'jain' | 'eggetarian' | 'nonveg';

export interface Profile {
  city: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}

export interface UserProfile extends Profile {
  id?: string;
  email?: string | null;
  address?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  city: string;
  address?: string;
  diet: DietType;
  allergens: string[];
  budget: number;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface StoredSession {
  token: string;
  profile: UserProfile;
  isGuest?: boolean;
}

export interface DishSummary {
  id: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  eta_minutes: number;
  rating: number;
  eligible?: boolean;
  ineligibility_reason?: string | null;
  prep_minutes?: number;
}

export interface RestaurantResult {
  restaurant_id: string;
  name: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
  price_band: number;
  eta_minutes: number;
  matching_dishes: DishSummary[];
}

export interface MenuResponse {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    rating: number;
    is_open: boolean;
    open_hours: string;
    price_band: number;
  };
  dishes: DishSummary[];
}

export interface CartItem {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant: string;
  restaurant_is_open: boolean;
  quantity: number;
  unit_price: number;
  subtotal: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  eta_minutes: number;
  eligible: boolean;
  ineligibility_reason?: string | null;
}

export interface Cart {
  items: CartItem[];
  item_count: number;
  total: number;
  currency: string;
  requires_high_value_confirm: boolean;
  has_ineligible_items: boolean;
  has_closed_restaurant: boolean;
}

export interface Order {
  order_id: string;
  status: string;
  total: number;
  items: CartItem[];
  created_at: string;
  cancellable: boolean;
  stages: string[];
}

export interface ToolTrace {
  tool: string;
  arguments?: Record<string, unknown>;
  result?: unknown;
  is_error?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  text: string;
  tools?: ToolTrace[];
  isError?: boolean;
}

export interface GenieResponse {
  reply: string;
  tool_calls?: ToolTrace[];
  cart?: Cart;
  confirmation_id?: string | null;
  expires_in_seconds?: number;
  requires_high_value_confirm?: boolean;
  order?: Order;
}

export interface PreviewResponse {
  confirmation_id: string;
  expires_in_seconds: number;
  cart: Cart;
  requires_high_value_confirm: boolean;
  message: string;
}
