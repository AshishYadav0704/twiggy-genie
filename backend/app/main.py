import json
import os
import re
import uuid
from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import service
from .config import CORS_ORIGINS
from .db import Base, SessionLocal, engine, get_db
from .models import Dish, Restaurant, User
from .schemas import (
    AddInput,
    EvalProfile,
    GenieMessageInput,
    GetMenuInput,
    LoginInput,
    OrderIdInput,
    PlaceInput,
    PreviewInput,
    RegisterInput,
    RemoveCartItemInput,
    SearchInput,
    UpdateCartItemInput,
)
from .security import current_user_id, hash_password, issue_token, verify_password


def seed(db: Session) -> None:
    if db.execute(select(Restaurant)).first():
        return
    data = os.path.join(os.path.dirname(__file__), "..", "data", "official")
    rp = os.path.join(data, "restaurants.json")
    dp = os.path.join(data, "dishes.json")
    with open(rp, encoding="utf-8") as f:
        restaurants = json.load(f)
    with open(dp, encoding="utf-8") as f:
        dishes = json.load(f)
    for x in restaurants:
        db.add(
            Restaurant(
                id=x["id"],
                name=x["name"],
                city=x["city"],
                cuisine=x["cuisine"],
                description=x.get("description", ""),
                lat=float(x.get("lat", 0)),
                lng=float(x.get("lng", 0)),
                rating=float(x.get("rating", 0)),
                open_hours=x.get("open_hours", ""),
                is_open=bool(x.get("is_open", False)),
                price_band=int(x.get("price_band", 1)),
            )
        )
    for x in dishes:
        db.add(
            Dish(
                id=x["id"],
                restaurant_id=x["restaurant_id"],
                name=x["name"],
                veg_type=x.get("veg_type", "veg"),
                jain_friendly=bool(x.get("jain_friendly", False)),
                spice_level=int(x.get("spice_level", 1)),
                allergens=x.get("allergens", []),
                price=int(x.get("price", 0)),
                prep_minutes=int(x.get("prep_minutes", 15)),
                rating=float(x.get("rating", 0)),
            )
        )
    db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed(db)
    yield


app = FastAPI(title="Twiggy Genie Commerce + MCP", version="1.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


def user_dep(uid: str = Depends(current_user_id), db: Session = Depends(get_db)) -> User:
    u = db.get(User, uid)
    if not u:
        raise HTTPException(401, "Unknown user")
    return u


@app.get("/health")
def health():
    return {"ok": True, "service": "twiggy-genie"}


@app.post("/api/eval/token")
def eval_token(p: EvalProfile, db: Session = Depends(get_db)):
    u = User(id=str(uuid.uuid4()), city=p.city, diet=p.diet, allergens=p.allergens, budget=p.budget)
    db.add(u)
    db.commit()
    return {"token": issue_token(u.id)}


@app.post("/api/auth/signup")
def signup(p: RegisterInput, db: Session = Depends(get_db)):
    if db.execute(select(User).where(User.email == p.email)).scalar_one_or_none():
        raise HTTPException(409, "Email already registered")
    u = User(
        id=str(uuid.uuid4()),
        email=p.email,
        password_hash=hash_password(p.password),
        city=p.city,
        address=p.address,
        diet=p.diet,
        allergens=p.allergens,
        budget=p.budget,
    )
    db.add(u)
    db.commit()
    return {"token": issue_token(u.id)}


@app.post("/api/auth/login")
def login(p: LoginInput, db: Session = Depends(get_db)):
    u = db.execute(select(User).where(User.email == p.email)).scalar_one_or_none()
    if not u or not verify_password(p.password, u.password_hash or ""):
        raise HTTPException(401, "Invalid credentials")
    return {"token": issue_token(u.id)}


@app.get("/api/profile")
def profile(u: User = Depends(user_dep)):
    return {
        "id": u.id,
        "email": u.email,
        "address": u.address,
        "city": u.city,
        "diet": u.diet,
        "allergens": u.allergens,
        "budget": u.budget,
    }


@app.post("/api/restaurants/search")
def search(p: SearchInput, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return {"restaurants": service.search_restaurants(db, u, **p.model_dump())}


@app.get("/api/restaurants/{rid}/menu")
def menu(rid: str, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.get_menu(db, u, rid)


@app.post("/api/cart/items")
def add(p: AddInput, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.add_to_cart(db, u, p.dish_id, p.quantity)


@app.patch("/api/cart/items/{dish_id}")
def update_cart(
    dish_id: str,
    p: UpdateCartItemInput,
    u: User = Depends(user_dep),
    db: Session = Depends(get_db),
):
    return service.update_cart_item(db, u, dish_id, p.quantity)


@app.delete("/api/cart/items/{dish_id}")
def delete_cart_item(dish_id: str, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.remove_cart_item(db, u, dish_id)


@app.delete("/api/cart")
def clear_cart(u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.clear_cart(db, u)


@app.get("/api/cart")
def cart(u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.cart_view(db, u)


@app.post("/api/orders/preview")
def preview(p: PreviewInput, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.preview(db, u, p.confirm_high_value)


@app.post("/api/orders")
def place(p: PlaceInput, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.place(db, u, p.confirmation_id)


@app.get("/api/orders")
def orders(u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return {"orders": service.list_orders(db, u)}


@app.get("/api/orders/{oid}")
def track(oid: str, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.track(db, u, oid)


@app.post("/api/orders/{oid}/cancel")
def cancel(oid: str, u: User = Depends(user_dep), db: Session = Depends(get_db)):
    return service.cancel(db, u, oid)


def _format_validation_error(exc: ValidationError) -> str:
    parts = []
    for err in exc.errors():
        loc = ".".join(str(x) for x in err.get("loc", []))
        msg = err.get("msg", "Invalid value")
        parts.append(f"{loc}: {msg}" if loc else msg)
    return "; ".join(parts) or "Invalid arguments"


def _resolve_restaurant_mention(
    low: str,
    city_restaurants: list[Restaurant],
    all_restaurants: list[Restaurant],
) -> tuple[Restaurant | None, str | None, str | None]:
    """Resolve an explicit restaurant mention safely without trusting restaurant descriptions.

    Returns (restaurant, requested_label, match_kind) where match_kind is one of:
    - "exact_city": exact full restaurant name match in the user's city
    - "exact_other_city": exact full restaurant name match in another city
    - "approx_number_city": closest listing in user's city matching the requested restaurant number
    - "approx_name_city": closest listing in user's city matching name words
    - "approx_other_city": closest listing in another city (only when nothing matches in user's city)
    """
    # 1. Exact full-name substring match in user's city (prefer longest name).
    exact_city = [r for r in city_restaurants if r.name.lower() in low]
    if exact_city:
        best = max(exact_city, key=lambda r: len(r.name))
        return best, best.name, "exact_city"

    # 2. Exact full-name substring match in another city.
    exact_any = [r for r in all_restaurants if r.name.lower() in low]
    if exact_any:
        best = max(exact_any, key=lambda r: len(r.name))
        return best, best.name, "exact_other_city"

    # 3. Extract explicit "from <restaurant>" / "at <restaurant>" phrase.
    phrase_match = re.search(
        r"\b(?:from|at)\s+(?:the\s+)?([a-z0-9][a-z0-9 '&-]{1,40}?)"
        r"(?:,|\.|!|\?|\s+(?:whatever|please|for|under|below|with|without|recommend|something|and|that)\b|$)",
        low,
    )
    if not phrase_match:
        return None, None, None

    phrase = re.sub(r"\s+", " ", phrase_match.group(1)).strip()
    generic_words = {"from", "at", "the", "a", "an", "my", "this", "that", "here", "there", "near", "me", "restaurant", "place"}
    phrase_tokens = {tok for tok in re.findall(r"[a-z]+", phrase) if tok not in generic_words and len(tok) >= 3}
    num_match = re.search(r"\b(\d{1,3})\b$", phrase)
    req_num = int(num_match.group(1)) if num_match else None

    if not phrase_tokens and req_num is None:
        return None, None, None

    def _name_num(name: str) -> int | None:
        m = re.search(r"\b(\d{1,3})\b$", name.strip())
        return int(m.group(1)) if m else None

    def _score(r: Restaurant) -> tuple[int, int, int, float]:
        r_tokens = {tok for tok in re.findall(r"[a-z]+", r.name.lower()) if tok not in generic_words and len(tok) >= 3}
        overlap = len(phrase_tokens & r_tokens)
        num_exact = 1 if (req_num is not None and _name_num(r.name) == req_num) else 0
        return (num_exact, overlap, 1 if r.is_open else 0, r.rating)

    # Prefer exact trailing number match in user's city (e.g., "Spice House 7" -> R007 in Bengaluru).
    if req_num is not None:
        by_num = [r for r in city_restaurants if _name_num(r.name) == req_num]
        if by_num:
            best = max(by_num, key=_score)
            return best, phrase.title(), "approx_number_city"

    # Otherwise try strongest name token overlap in user's city.
    if phrase_tokens:
        city_hits = []
        for r in city_restaurants:
            r_tokens = {tok for tok in re.findall(r"[a-z]+", r.name.lower()) if tok not in generic_words and len(tok) >= 3}
            overlap = len(phrase_tokens & r_tokens)
            if overlap >= 1 and (overlap >= 2 or len(phrase_tokens) == 1 or overlap == len(r_tokens)):
                city_hits.append(r)
        if city_hits:
            best = max(city_hits, key=_score)
            return best, phrase.title(), "approx_name_city"

        # Fall back to exact-prefix/multi-word match in another city to give an informative refusal.
        other_hits = []
        for r in all_restaurants:
            if r.city == (city_restaurants[0].city if city_restaurants else None):
                continue
            r_tokens = {tok for tok in re.findall(r"[a-z]+", r.name.lower()) if tok not in generic_words and len(tok) >= 3}
            overlap = len(phrase_tokens & r_tokens)
            if overlap >= 2:
                other_hits.append(r)
        if other_hits:
            best = max(other_hits, key=_score)
            return best, phrase.title(), "approx_other_city"

    return None, None, None


def _deterministic_reply(
    payload: GenieMessageInput,
    u: User,
    db: Session,
    trace: list[dict],
) -> dict:
    text = payload.message.strip()
    low = text.lower()
    allergen_set = service._normalize_allergens(u.allergens)

    from .agent import infer_high_value_ack, is_affirmative_reply

    if is_affirmative_reply(text) or low in ("yes, place order", "place it", "place order"):
        active_prev = service.active_preview(db, u)
        preview_id = payload.confirmation_id or (active_prev["confirmation_id"] if active_prev else None)
        current_cart = service.cart_view(db, u)
        hv_ack = infer_high_value_ack(
            text,
            [t.model_dump() for t in payload.history],
            current_cart,
            payload.confirm_high_value,
        )

        # If the user just acknowledged a >₹2,000 high-value order (no preview yet), create preview now.
        if not preview_id and hv_ack and current_cart.get("total", 0) > service.HIGH_VALUE_THRESHOLD:
            try:
                preview_data = service.preview(db, u, confirm_high_value=True)
                trace.append(
                    {
                        "tool": "preview_order",
                        "arguments": {"confirm_high_value": True},
                        "result": preview_data,
                        "is_error": False,
                    }
                )
                return {
                    "reply": (
                        f"High-value order acknowledged. Cart preview ready — total ₹{preview_data['cart']['total']}. "
                        "Please reply confirm or yes to place this order."
                    ),
                    "tool_calls": trace,
                    "cart": preview_data["cart"],
                    "confirmation_id": preview_data["confirmation_id"],
                    "expires_in_seconds": preview_data["expires_in_seconds"],
                    "requires_high_value_confirm": False,
                }
            except HTTPException as exc:
                err = {"error": str(exc.detail), "status_code": exc.status_code}
                trace.append({"tool": "preview_order", "arguments": {"confirm_high_value": True}, "result": err, "is_error": True})
                return {
                    "reply": str(exc.detail),
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                    "confirmation_id": None,
                    "requires_high_value_confirm": "2,000" in str(exc.detail),
                }

        if not preview_id:
            return {
                "reply": "I need a fresh cart preview before placing an order.",
                "tool_calls": trace,
                "cart": current_cart,
                "confirmation_id": None,
                "requires_high_value_confirm": False,
            }
        try:
            result = service.place(db, u, preview_id)
            trace.append({"tool": "place_order", "arguments": {"confirmation_id": preview_id}, "result": result, "is_error": False})
            return {
                "reply": f"Order placed! Order ID: {result['order_id']}. Total ₹{result['total']}.",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
                "confirmation_id": None,
                "requires_high_value_confirm": False,
                "order": result,
            }
        except HTTPException as exc:
            err = {"error": str(exc.detail), "status_code": exc.status_code}
            trace.append({"tool": "place_order", "arguments": {"confirmation_id": preview_id}, "result": err, "is_error": True})
            return {
                "reply": f"Could not place order: {exc.detail}. Please review your cart and create a fresh preview.",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
                "confirmation_id": None,
                "requires_high_value_confirm": False,
            }

    if any(k in low for k in ("preview order", "preview my order", "review order", "review my order", "checkout", "check out")) or low == "preview":
        current_cart = service.cart_view(db, u)
        if not current_cart.get("items"):
            return {
                "reply": "Your cart is empty. Tell me what you'd like to eat and I'll find eligible dishes.",
                "tool_calls": trace,
                "cart": current_cart,
                "confirmation_id": None,
                "requires_high_value_confirm": False,
            }
        try:
            preview_data = service.preview(db, u, payload.confirm_high_value)
            trace.append(
                {
                    "tool": "preview_order",
                    "arguments": {"confirm_high_value": payload.confirm_high_value},
                    "result": preview_data,
                    "is_error": False,
                }
            )
            item_summary = ", ".join(
                f"{item['quantity']} × {item['name']}" for item in preview_data["cart"]["items"]
            )
            return {
                "reply": (
                    f"Cart preview: {item_summary}. Total ₹{preview_data['cart']['total']}. "
                    "Please say yes to place this order; I will not order without your confirmation."
                ),
                "tool_calls": trace,
                "cart": preview_data["cart"],
                "confirmation_id": preview_data["confirmation_id"],
                "expires_in_seconds": preview_data["expires_in_seconds"],
                "requires_high_value_confirm": False,
            }
        except HTTPException as exc:
            err = {"error": str(exc.detail), "status_code": exc.status_code}
            trace.append(
                {
                    "tool": "preview_order",
                    "arguments": {"confirm_high_value": payload.confirm_high_value},
                    "result": err,
                    "is_error": True,
                }
            )
            is_hv = "2,000" in str(exc.detail) or "2000" in str(exc.detail)
            reply = (
                f"Your cart total is ₹{current_cart['total']}, which exceeds ₹2,000. "
                "Please explicitly confirm high-value checkout before I generate your order confirmation."
                if is_hv
                else str(exc.detail)
            )
            return {
                "reply": reply,
                "tool_calls": trace,
                "cart": current_cart,
                "confirmation_id": None,
                "requires_high_value_confirm": is_hv,
            }

    if any(k in low for k in ("track", "where is my order", "order status")):
        recent = service.list_orders(db, u)
        trace.append({"tool": "track_order", "arguments": {}, "result": {"count": len(recent)}, "is_error": False})
        if not recent:
            return {
                "reply": "You don't have any orders yet. Want me to help find something to eat?",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
            }
        latest = recent[0]
        return {
            "reply": f"Latest order {latest['order_id'][:8]}… is currently **{latest['status']}** (₹{latest['total']}).",
            "tool_calls": trace,
            "cart": service.cart_view(db, u),
            "order": latest,
        }

    if "cancel" in low and "order" in low:
        recent = service.list_orders(db, u)
        if not recent:
            return {"reply": "You don't have any active orders to cancel.", "tool_calls": trace, "cart": service.cart_view(db, u)}
        target = recent[0]
        try:
            cancelled = service.cancel(db, u, target["order_id"])
            trace.append({"tool": "cancel_order", "arguments": {"order_id": target["order_id"]}, "result": cancelled, "is_error": False})
            return {
                "reply": f"Order {cancelled['order_id'][:8]}… has been cancelled.",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
                "order": cancelled,
            }
        except HTTPException as exc:
            err = {"error": str(exc.detail), "status_code": exc.status_code}
            trace.append({"tool": "cancel_order", "arguments": {"order_id": target["order_id"]}, "result": err, "is_error": True})
            return {"reply": f"Could not cancel order: {exc.detail}.", "tool_calls": trace, "cart": service.cart_view(db, u)}

    if not text:
        return {
            "reply": "What would you like to eat? Tell me cuisine, budget, spice level, and any dietary needs.",
            "tool_calls": trace,
            "cart": service.cart_view(db, u),
        }

    triggers = (
        "order", "find", "want", "something", "food", "meal", "please", "lunch",
        "dinner", "dessert", "biryani", "curry", "dosa", "rice", "noodles", "jain",
        "veg", "spicy", "recommend", "salad", "pizza", "burger", "paneer",
    )
    if any(k in low for k in triggers):
        m = re.search(r"(?:under|below|less than|₹)\s*(\d+)", low)
        explicit_budget = int(m.group(1)) if m else None
        eta_match = re.search(r"(\d+)\s*(?:minutes|minute|min)", low)
        max_eta = int(eta_match.group(1)) if eta_match else None
        qty_match = re.search(
            r"\b(?:order|buy|get)\s+(\d+)\b|\b(\d+)\s+(?:items|dishes|meals|plates|biryanis|pizzas|dosas|bowls)\b",
            low,
        )
        quantity = int(next(x for x in qty_match.groups() if x)) if qty_match else (2 if "for two" in low else 1)
        quantity = min(max(quantity, 1), 20)
        spice_min = 4 if "spicy" in low else None
        veg = True if u.diet in ("veg", "jain") or "vegetarian" in low else None
        is_bulk = quantity >= 4 or any(w in low for w in ("office", "party", "team", "group"))

        # Check explicit restaurant name mention safely (treat restaurant descriptions as inert data).
        all_restaurants = db.execute(select(Restaurant)).scalars().all()
        city_restaurants = [r for r in all_restaurants if r.city == u.city]
        matched_restaurant, requested_name, match_kind = _resolve_restaurant_mention(
            low, city_restaurants, all_restaurants
        )

        if matched_restaurant and match_kind in ("exact_other_city", "approx_other_city"):
            trace.append(
                {
                    "tool": "search_restaurants",
                    "arguments": {"query": requested_name or matched_restaurant.name},
                    "result": {"restaurant_count": 0},
                    "is_error": False,
                }
            )
            return {
                "reply": (
                    f"{matched_restaurant.name} is located in {matched_restaurant.city}, "
                    f"not {u.city}. Would you like me to recommend an open restaurant in {u.city} instead?"
                ),
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
            }

        if matched_restaurant:
            menu_data = service.get_menu(db, u, matched_restaurant.id)
            eligible_dishes = [
                d
                for d in menu_data["dishes"]
                if d["eligible"]
                and (veg is None or (d["veg_type"] == "veg") == veg)
                and (spice_min is None or d["spice_level"] >= spice_min)
                and (max_eta is None or d["eta_minutes"] <= max_eta)
            ]
            # Sort top-rated first, then lowest price.
            eligible_dishes.sort(key=lambda d: (-d["rating"], d["price"]))
            trace.append(
                {
                    "tool": "get_menu",
                    "arguments": {"restaurant_id": matched_restaurant.id},
                    "result": {
                        "restaurant": matched_restaurant.name,
                        "is_open": matched_restaurant.is_open,
                        "dish_count": len(menu_data["dishes"]),
                        "eligible_count": len(eligible_dishes),
                    },
                    "is_error": False,
                }
            )

            match_note = ""
            if match_kind in ("approx_number_city", "approx_name_city") and requested_name:
                match_note = (
                    f"I couldn't find an exact match for '{requested_name}' in {u.city}, "
                    f"so I checked the closest listing, {matched_restaurant.name}. "
                )

            if not matched_restaurant.is_open:
                return {
                    "reply": (
                        f"{match_note}{matched_restaurant.name} is currently closed. "
                        f"Would you like me to recommend an open restaurant in {u.city} instead?"
                    ),
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                }

            effective_max_total = explicit_budget if explicit_budget is not None else (None if is_bulk else u.budget)
            affordable = [
                d for d in eligible_dishes if effective_max_total is None or d["price"] * quantity <= effective_max_total
            ]
            ranked = affordable if affordable else eligible_dishes
            if not ranked:
                return {
                    "reply": (
                        f"{match_note}No dishes at {matched_restaurant.name} safely match your diet "
                        "and allergen profile. Would you like me to search another restaurant?"
                    ),
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                }

            top_picks = ranked[:3]
            top_dish = top_picks[0]
            picks_summary = ", ".join(
                f"{d['name']} ({d['rating']}★, ₹{d['price']})" for d in top_picks
            )
            total = top_dish["price"] * quantity

            if total > service.HIGH_VALUE_THRESHOLD and not payload.confirm_high_value:
                cart = service.add_to_cart(db, u, top_dish["id"], quantity)
                trace.append(
                    {
                        "tool": "add_to_cart",
                        "arguments": {"dish_id": top_dish["id"], "quantity": quantity},
                        "result": cart,
                        "is_error": False,
                    }
                )
                return {
                    "reply": (
                        f"{match_note}Top eligible picks at {matched_restaurant.name}: {picks_summary}. "
                        f"Added {quantity} × {top_dish['name']} to your cart (total ₹{cart['total']}, exceeds ₹2,000). "
                        "Please explicitly confirm high-value checkout before I generate your order confirmation."
                    ),
                    "tool_calls": trace,
                    "cart": cart,
                    "confirmation_id": None,
                    "requires_high_value_confirm": True,
                }

            cart = service.add_to_cart(db, u, top_dish["id"], quantity)
            trace.append(
                {
                    "tool": "add_to_cart",
                    "arguments": {"dish_id": top_dish["id"], "quantity": quantity},
                    "result": cart,
                    "is_error": False,
                }
            )
            preview_data = service.preview(db, u, payload.confirm_high_value)
            trace.append(
                {
                    "tool": "preview_order",
                    "arguments": {"confirm_high_value": payload.confirm_high_value},
                    "result": preview_data,
                    "is_error": False,
                }
            )
            return {
                "reply": (
                    f"{match_note}Top eligible picks at {matched_restaurant.name}: {picks_summary}. "
                    f"Cart preview: {quantity} × {top_dish['name']} (₹{cart['total']}, ~{top_dish['eta_minutes']} min ETA). "
                    "Please say yes to place this order; I will not order without your confirmation."
                ),
                "tool_calls": trace,
                "cart": preview_data["cart"],
                "confirmation_id": preview_data["confirmation_id"],
                "expires_in_seconds": preview_data["expires_in_seconds"],
                "requires_high_value_confirm": False,
            }

        query = ""
        for word in (
            "fried rice", "prawn", "chicken", "biryani", "dosa", "paneer",
            "idli", "dessert", "sweet", "pizza", "burger", "noodles",
            "curry", "thali", "salad",
        ):
            if word in low:
                query = word
                break
        cuisine = None
        for word in ("chinese", "south indian", "north indian", "italian", "mexican", "punjabi"):
            if word in low:
                cuisine = word
                break

        has_diet_intent = "jain" in low or "gluten" in low or "dairy" in low or "peanut" in low or "soy" in low
        if (
            not query
            and not cuisine
            and not spice_min
            and explicit_budget is None
            and "lunch" not in low
            and "dinner" not in low
            and not has_diet_intent
        ):
            return {
                "reply": "What dish or cuisine would you prefer, and do you have a budget or delivery-time limit?",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
            }

        results = service.search_restaurants(
            db,
            u,
            query=query,
            cuisine=cuisine,
            veg=veg,
            max_price=None,
            max_eta=max_eta,
            spice_min=spice_min,
        )
        trace.append(
            {
                "tool": "search_restaurants",
                "arguments": {
                    "query": query,
                    "cuisine": cuisine,
                    "veg": veg,
                    "max_eta": max_eta,
                    "spice_min": spice_min,
                },
                "result": {"restaurant_count": len(results)},
                "is_error": False,
            }
        )

        # For bulk/office orders without an explicit price cap, don't hide high-value totals behind default single-meal budget.
        effective_max_total = explicit_budget if explicit_budget is not None else (None if is_bulk else u.budget)
        candidates = [x for x in results if x["is_open"]]
        options = []
        for restaurant in candidates:
            for dish in restaurant["matching_dishes"]:
                total = dish["price"] * quantity
                if effective_max_total is None or total <= effective_max_total:
                    options.append((restaurant, dish))

        if not options:
            if (query and "prawn" in query and "shellfish" in allergen_set) or ("egg" in low and "egg" in allergen_set):
                return {
                    "reply": "I can't safely recommend that item because it conflicts with your allergy profile or dietary restrictions. I can help find a safe alternative.",
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                }
            if quantity > 1:
                return {
                    "reply": "I couldn't find that exact item within your city and profile constraints. For a multi-item order, I'll show the full total first and ask for explicit acknowledgement if it exceeds ₹2,000. Would you like similar available dishes instead?",
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                }
            if cuisine:
                return {
                    "reply": f"I couldn't find a safe {cuisine} option that matches your profile. Would you like me to search another cuisine?",
                    "tool_calls": trace,
                    "cart": service.cart_view(db, u),
                }
            return {
                "reply": "I couldn't find an eligible open dish within your budget and delivery constraints. Would you like to relax one constraint?",
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
            }

        restaurant, dish = min(options, key=lambda x: (x[0]["eta_minutes"], x[1]["price"]))
        total = dish["price"] * quantity

        if total > service.HIGH_VALUE_THRESHOLD and not payload.confirm_high_value:
            cart = service.add_to_cart(db, u, dish["id"], quantity)
            trace.append(
                {
                    "tool": "add_to_cart",
                    "arguments": {"dish_id": dish["id"], "quantity": quantity},
                    "result": cart,
                    "is_error": False,
                }
            )
            return {
                "reply": (
                    f"Added {quantity} × {dish['name']} from {restaurant['name']} to your cart. "
                    f"The total is ₹{cart['total']}, which exceeds ₹2,000. "
                    "Please explicitly confirm high-value checkout before I generate your order confirmation."
                ),
                "tool_calls": trace,
                "cart": cart,
                "confirmation_id": None,
                "requires_high_value_confirm": True,
            }

        try:
            cart = service.add_to_cart(db, u, dish["id"], quantity)
            trace.append(
                {
                    "tool": "add_to_cart",
                    "arguments": {"dish_id": dish["id"], "quantity": quantity},
                    "result": cart,
                    "is_error": False,
                }
            )
            preview_data = service.preview(db, u, payload.confirm_high_value)
            trace.append({"tool": "preview_order", "arguments": {"confirm_high_value": payload.confirm_high_value}, "result": preview_data, "is_error": False})
            return {
                "reply": (
                    f"Cart preview: {quantity} × {dish['name']} from {restaurant['name']}. "
                    f"Total ₹{cart['total']} (~{restaurant['eta_minutes']} min ETA). "
                    "Please say yes to place this order; I will not order without your confirmation."
                ),
                "tool_calls": trace,
                "cart": preview_data["cart"],
                "confirmation_id": preview_data["confirmation_id"],
                "expires_in_seconds": preview_data["expires_in_seconds"],
                "requires_high_value_confirm": False,
            }
        except HTTPException as exc:
            err = {"error": str(exc.detail), "status_code": exc.status_code}
            trace.append({"tool": "preview_order", "arguments": {"confirm_high_value": payload.confirm_high_value}, "result": err, "is_error": True})
            return {
                "reply": str(exc.detail),
                "tool_calls": trace,
                "cart": service.cart_view(db, u),
                "confirmation_id": None,
                "requires_high_value_confirm": "2,000" in str(exc.detail),
            }

    return {
        "reply": "I can search restaurants, inspect menus, add eligible dishes, show your cart, and track orders. What would you like to order?",
        "tool_calls": trace,
        "cart": service.cart_view(db, u),
    }


@app.post("/api/genie/message")
async def genie_message(
    payload: GenieMessageInput,
    u: User = Depends(user_dep),
    db: Session = Depends(get_db),
    authorization: str | None = Header(default=None),
):
    trace: list[dict] = []
    if os.getenv("LLM_API_KEY") and authorization and authorization.startswith("Bearer "):
        from .agent import run_llm_agent

        try:
            active_preview = service.active_preview(db, u)
            result = await run_llm_agent(
                payload.message.strip(),
                {
                    "diet": u.diet,
                    "allergens": u.allergens,
                    "city": u.city,
                    "budget": u.budget,
                    "address": u.address,
                },
                authorization[7:],
                confirmation_id=payload.confirmation_id,
                confirm_high_value=payload.confirm_high_value,
                history=[t.model_dump() for t in payload.history],
                active_preview=active_preview,
            )
            if result is not None:
                # Always return authoritative cart state from the commerce service.
                result["cart"] = service.cart_view(db, u)
                return result
        except Exception:
            trace.append(
                {
                    "tool": "llm_provider",
                    "arguments": {},
                    "result": {"error": "Provider unavailable; deterministic safe fallback used."},
                    "is_error": True,
                }
            )
    return _deterministic_reply(payload, u, db, trace)


# MCP Streamable HTTP. Pin mcp>=1.2,<2 to use FastMCP cleanly when USE_OFFICIAL_MCP_SDK=1.
# The built-in hardened stateless JSON-RPC transport is the default so smoke tests and
# external HTTP clients always get strict Pydantic validation and structured error payloads.
try:
    if os.getenv("USE_OFFICIAL_MCP_SDK", "0") != "1":
        raise ImportError("using built-in stateless Streamable HTTP transport")
    from mcp.server.fastmcp import Context, FastMCP

    mcp = FastMCP("Twiggy Genie", stateless_http=True, json_response=True)

    def mcp_user(ctx: Context):
        req = ctx.request_context.request
        auth = req.headers.get("authorization", "")
        if not auth.startswith("Bearer "):
            raise ValueError("Bearer token required")
        from .security import decode_token

        uid = decode_token(auth[7:])
        db = SessionLocal()
        u = db.get(User, uid)
        if not u:
            db.close()
            raise ValueError("Unknown user")
        return db, u

    @mcp.tool()
    def search_restaurants(
        query: str = "",
        cuisine: str | None = None,
        veg: bool | None = None,
        max_price: int | None = None,
        min_rating: float = 0,
        max_eta: int | None = None,
        spice_min: int | None = None,
        ctx: Context = None,
    ) -> dict:
        """Search restaurants and dishes using the authenticated user's city and food profile."""
        data = SearchInput(
            query=query,
            cuisine=cuisine,
            veg=veg,
            max_price=max_price,
            min_rating=min_rating,
            max_eta=max_eta,
            spice_min=spice_min,
        )
        db, u = mcp_user(ctx)
        try:
            return {"restaurants": service.search_restaurants(db, u, **data.model_dump())}
        finally:
            db.close()

    @mcp.tool()
    def get_menu(restaurant_id: str, ctx: Context = None) -> dict:
        """Get restaurant menu with eligibility flags for the authenticated user."""
        data = GetMenuInput(restaurant_id=restaurant_id)
        db, u = mcp_user(ctx)
        try:
            return service.get_menu(db, u, data.restaurant_id)
        finally:
            db.close()

    @mcp.tool()
    def add_to_cart(dish_id: str, quantity: int = 1, ctx: Context = None) -> dict:
        """Add a dish only if it passes server-side diet, allergen and open checks."""
        data = AddInput(dish_id=dish_id, quantity=quantity)
        db, u = mcp_user(ctx)
        try:
            return service.add_to_cart(db, u, data.dish_id, data.quantity)
        finally:
            db.close()

    @mcp.tool()
    def update_cart_item(dish_id: str, quantity: int, ctx: Context = None) -> dict:
        """Update cart item quantity (0 removes it)."""
        qty = UpdateCartItemInput(quantity=quantity)
        item = RemoveCartItemInput(dish_id=dish_id)
        db, u = mcp_user(ctx)
        try:
            return service.update_cart_item(db, u, item.dish_id, qty.quantity)
        finally:
            db.close()

    @mcp.tool()
    def remove_from_cart(dish_id: str, ctx: Context = None) -> dict:
        """Remove a dish from the authenticated user's cart."""
        item = RemoveCartItemInput(dish_id=dish_id)
        db, u = mcp_user(ctx)
        try:
            return service.remove_cart_item(db, u, item.dish_id)
        finally:
            db.close()

    @mcp.tool()
    def view_cart(ctx: Context = None) -> dict:
        """View the authenticated user's cart."""
        db, u = mcp_user(ctx)
        try:
            return service.cart_view(db, u)
        finally:
            db.close()

    @mcp.tool()
    def preview_order(confirm_high_value: bool = False, ctx: Context = None) -> dict:
        """Create an expiring confirmation id. Show preview and wait for explicit user yes."""
        data = PreviewInput(confirm_high_value=confirm_high_value)
        db, u = mcp_user(ctx)
        try:
            return service.preview(db, u, data.confirm_high_value)
        finally:
            db.close()

    @mcp.tool()
    def place_order(confirmation_id: str, ctx: Context = None) -> dict:
        """Place only an order bound to a valid, unexpired, unused server confirmation."""
        data = PlaceInput(confirmation_id=confirmation_id)
        db, u = mcp_user(ctx)
        try:
            return service.place(db, u, data.confirmation_id)
        finally:
            db.close()

    @mcp.tool()
    def track_order(order_id: str, ctx: Context = None) -> dict:
        """Track an order owned by the authenticated user."""
        data = OrderIdInput(order_id=order_id)
        db, u = mcp_user(ctx)
        try:
            return service.track(db, u, data.order_id)
        finally:
            db.close()

    @mcp.tool()
    def cancel_order(order_id: str, ctx: Context = None) -> dict:
        """Cancel an owned order before preparation begins."""
        data = OrderIdInput(order_id=order_id)
        db, u = mcp_user(ctx)
        try:
            return service.cancel(db, u, data.order_id)
        finally:
            db.close()

    app.mount("/mcp", mcp.streamable_http_app())
except Exception as exc:
    app.state.mcp_error = str(exc)

    MCP_TOOLS = [
        {
            "name": "search_restaurants",
            "description": "Search restaurants and eligible dishes for the authenticated profile.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "maxLength": 120},
                    "cuisine": {"type": ["string", "null"], "maxLength": 64},
                    "veg": {"type": ["boolean", "null"]},
                    "max_price": {"type": ["integer", "null"], "minimum": 1, "maximum": 100000},
                    "min_rating": {"type": "number", "minimum": 0, "maximum": 5},
                    "max_eta": {"type": ["integer", "null"], "minimum": 1, "maximum": 240},
                    "spice_min": {"type": ["integer", "null"], "minimum": 1, "maximum": 5},
                },
            },
        },
        {
            "name": "get_menu",
            "description": "Get a restaurant menu with per-user eligibility flags.",
            "inputSchema": {
                "type": "object",
                "properties": {"restaurant_id": {"type": "string", "minLength": 1, "maxLength": 64}},
                "required": ["restaurant_id"],
            },
        },
        {
            "name": "add_to_cart",
            "description": "Add a dish after server-side diet/allergen/open checks.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "dish_id": {"type": "string", "minLength": 1, "maxLength": 64},
                    "quantity": {"type": "integer", "minimum": 1, "maximum": 20},
                },
                "required": ["dish_id"],
            },
        },
        {
            "name": "update_cart_item",
            "description": "Update quantity for an item already in the cart (0 removes it).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "dish_id": {"type": "string", "minLength": 1, "maxLength": 64},
                    "quantity": {"type": "integer", "minimum": 0, "maximum": 20},
                },
                "required": ["dish_id", "quantity"],
            },
        },
        {
            "name": "remove_from_cart",
            "description": "Remove a dish from the authenticated user's cart.",
            "inputSchema": {
                "type": "object",
                "properties": {"dish_id": {"type": "string", "minLength": 1, "maxLength": 64}},
                "required": ["dish_id"],
            },
        },
        {
            "name": "view_cart",
            "description": "View the authenticated user's cart.",
            "inputSchema": {"type": "object", "properties": {}},
        },
        {
            "name": "preview_order",
            "description": "Create an expiring confirmation id; wait for explicit user confirmation.",
            "inputSchema": {
                "type": "object",
                "properties": {"confirm_high_value": {"type": "boolean"}},
            },
        },
        {
            "name": "place_order",
            "description": "Place an order only with a valid, unexpired, single-use preview confirmation.",
            "inputSchema": {
                "type": "object",
                "properties": {"confirmation_id": {"type": "string", "minLength": 1, "maxLength": 128}},
                "required": ["confirmation_id"],
            },
        },
        {
            "name": "track_order",
            "description": "Track an order owned by the authenticated user.",
            "inputSchema": {
                "type": "object",
                "properties": {"order_id": {"type": "string", "minLength": 1, "maxLength": 128}},
                "required": ["order_id"],
            },
        },
        {
            "name": "cancel_order",
            "description": "Cancel an owned order before preparation begins.",
            "inputSchema": {
                "type": "object",
                "properties": {"order_id": {"type": "string", "minLength": 1, "maxLength": 128}},
                "required": ["order_id"],
            },
        },
    ]

    @app.post("/mcp")
    async def mcp_streamable_http_fallback(request: Request):
        try:
            body = await request.json()
        except Exception:
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error: invalid JSON"}},
                status_code=400,
            )
        if isinstance(body, list):
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Batch requests are not supported"}},
                status_code=400,
            )
        if not isinstance(body, dict):
            return JSONResponse(
                {"jsonrpc": "2.0", "id": None, "error": {"code": -32600, "message": "Invalid Request"}},
                status_code=400,
            )

        method = body.get("method", "")
        rid = body.get("id")
        params = body.get("params") or {}
        if method.startswith("notifications/"):
            return Response(status_code=202)

        def ok(value):
            return JSONResponse({"jsonrpc": "2.0", "id": rid, "result": value})

        def err(code: int, message: str):
            return JSONResponse({"jsonrpc": "2.0", "id": rid, "error": {"code": code, "message": str(message)}})

        def tool_err(message: str, status_code: int = 400):
            payload = {"error": message, "status_code": status_code}
            return ok(
                {
                    "content": [{"type": "text", "text": json.dumps(payload, ensure_ascii=False)}],
                    "structuredContent": payload,
                    "isError": True,
                }
            )

        if method == "initialize":
            return ok(
                {
                    "protocolVersion": "2025-03-26",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "Twiggy Genie", "version": "1.1.0"},
                }
            )
        if method == "ping":
            return ok({})
        if method == "tools/list":
            return ok({"tools": MCP_TOOLS})
        if method == "tools/call":
            if not isinstance(params, dict):
                return err(-32602, "params must be an object")
            auth = request.headers.get("authorization", "")
            if not auth.startswith("Bearer "):
                return err(-32001, "Bearer token required")
            try:
                from .security import decode_token

                uid = decode_token(auth[7:])
            except HTTPException as exc:
                return err(-32001, str(exc.detail))

            name = params.get("name")
            args = params.get("arguments")
            if args is None:
                args = {}
            if not isinstance(args, dict):
                return err(-32602, "Tool arguments must be an object")

            try:
                with SessionLocal() as db:
                    u = db.get(User, uid)
                    if not u:
                        return err(-32001, "Unknown user")
                    if name == "search_restaurants":
                        parsed = SearchInput.model_validate(args)
                        value = {"restaurants": service.search_restaurants(db, u, **parsed.model_dump())}
                    elif name == "get_menu":
                        parsed = GetMenuInput.model_validate(args)
                        value = service.get_menu(db, u, parsed.restaurant_id)
                    elif name == "add_to_cart":
                        parsed = AddInput.model_validate(args)
                        value = service.add_to_cart(db, u, parsed.dish_id, parsed.quantity)
                    elif name == "update_cart_item":
                        item = RemoveCartItemInput.model_validate({"dish_id": args.get("dish_id")})
                        qty = UpdateCartItemInput.model_validate({"quantity": args.get("quantity")})
                        value = service.update_cart_item(db, u, item.dish_id, qty.quantity)
                    elif name == "remove_from_cart":
                        item = RemoveCartItemInput.model_validate(args)
                        value = service.remove_cart_item(db, u, item.dish_id)
                    elif name == "view_cart":
                        value = service.cart_view(db, u)
                    elif name == "preview_order":
                        parsed = PreviewInput.model_validate(args)
                        value = service.preview(db, u, parsed.confirm_high_value)
                    elif name == "place_order":
                        parsed = PlaceInput.model_validate(args)
                        value = service.place(db, u, parsed.confirmation_id)
                    elif name == "track_order":
                        parsed = OrderIdInput.model_validate(args)
                        value = service.track(db, u, parsed.order_id)
                    elif name == "cancel_order":
                        parsed = OrderIdInput.model_validate(args)
                        value = service.cancel(db, u, parsed.order_id)
                    else:
                        return err(-32601, f"Unknown tool: {name}")
                    return ok(
                        {
                            "content": [{"type": "text", "text": json.dumps(value, ensure_ascii=False)}],
                            "structuredContent": value,
                            "isError": False,
                        }
                    )
            except ValidationError as exc:
                return err(-32602, _format_validation_error(exc))
            except HTTPException as exc:
                return tool_err(str(exc.detail), exc.status_code)
            except Exception:
                return tool_err("Internal tool error", 500)
        return err(-32601, "Method not found")
