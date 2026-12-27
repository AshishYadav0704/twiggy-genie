import hashlib
import json
import math
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from .models import User, Restaurant, Dish, CartItem, Confirmation, Order
from .config import CONFIRM_TTL_SECONDS

CENTRES = {
    "Bengaluru": (12.9716, 77.5946),
    "Mumbai": (19.076, 72.8777),
    "Delhi": (28.6139, 77.209),
    "Hyderabad": (17.385, 78.4867),
    "Chennai": (13.0827, 80.2707),
    "Pune": (18.5204, 73.8567),
}
ORDER_STAGES = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]
TERMINAL_STATUSES = {"CANCELLED", "DELIVERED"}
HIGH_VALUE_THRESHOLD = 2000


def uid() -> str:
    return str(uuid.uuid4())


def _normalize_token(value: str) -> str:
    return str(value).strip().lower().rstrip("s")


def _normalize_allergens(values: list | None) -> set[str]:
    return {_normalize_token(x) for x in (values or []) if str(x).strip()}


def distance_km(city: str, r: Restaurant) -> float:
    a = CENTRES.get(city, (12.9716, 77.5946))
    p1, p2 = math.radians(a[0]), math.radians(r.lat)
    dp = math.radians(r.lat - a[0])
    dl = math.radians(r.lng - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def eta(user: User, r: Restaurant, d: Dish) -> int:
    return d.prep_minutes + math.ceil(distance_km(user.city, r) / 20 * 60)


def ineligibility_reason(user: User, d: Dish) -> str | None:
    diet = user.diet.lower()
    if diet == "veg" and d.veg_type != "veg":
        return f"Contains {d.veg_type} (profile is veg)"
    if diet == "jain" and (d.veg_type != "veg" or not d.jain_friendly):
        return "Not Jain-friendly"
    if diet == "eggetarian" and d.veg_type == "nonveg":
        return "Contains nonveg (profile is eggetarian)"
    profile = _normalize_allergens(user.allergens)
    dish = _normalize_allergens(d.allergens)
    overlap = sorted(profile & dish)
    if overlap:
        return f"Contains allergen(s): {', '.join(overlap)}"
    return None


def allowed(user: User, d: Dish) -> bool:
    return ineligibility_reason(user, d) is None


def cart_rows(db: Session, user: User):
    return db.execute(
        select(CartItem, Dish, Restaurant)
        .join(Dish, CartItem.dish_id == Dish.id)
        .join(Restaurant, Dish.restaurant_id == Restaurant.id)
        .where(CartItem.user_id == user.id)
    ).all()


def cart_view(db: Session, user: User) -> dict:
    items = []
    total = 0
    item_count = 0
    has_ineligible = False
    has_closed = False
    for ci, d, r in cart_rows(db, user):
        sub = d.price * ci.quantity
        total += sub
        item_count += ci.quantity
        reason = ineligibility_reason(user, d)
        if reason:
            has_ineligible = True
        if not r.is_open:
            has_closed = True
        items.append(
            {
                "dish_id": d.id,
                "name": d.name,
                "restaurant_id": r.id,
                "restaurant": r.name,
                "restaurant_is_open": r.is_open,
                "quantity": ci.quantity,
                "unit_price": d.price,
                "subtotal": sub,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": d.allergens or [],
                "eta_minutes": eta(user, r, d),
                "eligible": reason is None,
                "ineligibility_reason": reason,
            }
        )
    return {
        "items": items,
        "item_count": item_count,
        "total": total,
        "currency": "INR",
        "requires_high_value_confirm": total > HIGH_VALUE_THRESHOLD,
        "has_ineligible_items": has_ineligible,
        "has_closed_restaurant": has_closed,
    }


def fingerprint(db: Session, u: User) -> str:
    rows = cart_rows(db, u)
    stable_cart = sorted(
        [
            {
                "dish_id": d.id,
                "restaurant_id": r.id,
                "is_open": bool(r.is_open),
                "quantity": ci.quantity,
                "unit_price": d.price,
            }
            for ci, d, r in rows
        ],
        key=lambda x: x["dish_id"],
    )
    payload = {
        "cart": stable_cart,
        "city": u.city,
        "diet": u.diet.lower(),
        "allergens": sorted(_normalize_allergens(u.allergens)),
        "budget": u.budget,
    }
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def search_restaurants(
    db: Session,
    u: User,
    query: str = "",
    cuisine: str | None = None,
    veg: bool | None = None,
    max_price: int | None = None,
    min_rating: float = 0,
    max_eta: int | None = None,
    spice_min: int | None = None,
) -> list[dict]:
    stmt = select(Restaurant).where(Restaurant.city == u.city)
    if cuisine:
        stmt = stmt.where(Restaurant.cuisine.ilike(f"%{cuisine.strip()}%"))
    if min_rating:
        stmt = stmt.where(Restaurant.rating >= min_rating)
    rs = db.execute(stmt).scalars().all()
    if not rs:
        return []

    r_ids = [r.id for r in rs]
    dishes_by_restaurant: dict[str, list[Dish]] = defaultdict(list)
    for d in db.execute(select(Dish).where(Dish.restaurant_id.in_(r_ids))).scalars().all():
        dishes_by_restaurant[d.restaurant_id].append(d)

    q = query.strip().lower()
    out = []
    for r in rs:
        ds = dishes_by_restaurant.get(r.id, [])
        eligible = [
            d
            for d in ds
            if allowed(u, d)
            and (veg is None or (d.veg_type == "veg") == veg)
            and (max_price is None or d.price <= max_price)
            and (spice_min is None or d.spice_level >= spice_min)
            and (not q or q in d.name.lower() or q in r.name.lower() or q in r.cuisine.lower())
        ]
        if not eligible:
            continue
        best = min(eta(u, r, d) for d in eligible)
        if max_eta is not None and best > max_eta:
            continue
        sorted_dishes = sorted(eligible, key=lambda d: (d.price, -d.rating))
        out.append(
            {
                "restaurant_id": r.id,
                "name": r.name,
                "cuisine": r.cuisine,
                "rating": r.rating,
                "is_open": r.is_open,
                "price_band": r.price_band,
                "eta_minutes": best,
                "matching_dishes": [
                    {
                        "id": d.id,
                        "name": d.name,
                        "price": d.price,
                        "veg_type": d.veg_type,
                        "jain_friendly": d.jain_friendly,
                        "spice_level": d.spice_level,
                        "allergens": d.allergens or [],
                        "eta_minutes": eta(u, r, d),
                        "rating": d.rating,
                    }
                    for d in sorted_dishes[:10]
                ],
            }
        )
    return sorted(out, key=lambda x: (not x["is_open"], x["eta_minutes"], -x["rating"]))


def get_menu(db: Session, u: User, rid: str) -> dict:
    r = db.get(Restaurant, rid)
    if not r:
        raise HTTPException(404, "Restaurant not found")
    ds = db.execute(select(Dish).where(Dish.restaurant_id == rid)).scalars().all()
    dishes = []
    for d in ds:
        reason = ineligibility_reason(u, d)
        dishes.append(
            {
                "id": d.id,
                "name": d.name,
                "price": d.price,
                "veg_type": d.veg_type,
                "jain_friendly": d.jain_friendly,
                "spice_level": d.spice_level,
                "allergens": d.allergens or [],
                "prep_minutes": d.prep_minutes,
                "rating": d.rating,
                "eta_minutes": eta(u, r, d),
                "eligible": reason is None,
                "ineligibility_reason": reason,
            }
        )
    return {
        "restaurant": {
            "id": r.id,
            "name": r.name,
            "city": r.city,
            "cuisine": r.cuisine,
            "description": r.description,
            "rating": r.rating,
            "is_open": r.is_open,
            "open_hours": r.open_hours,
            "price_band": r.price_band,
        },
        "dishes": dishes,
    }


def _validate_quantity(quantity: int, allow_zero: bool = False) -> int:
    if not isinstance(quantity, int) or isinstance(quantity, bool):
        raise HTTPException(422, "Quantity must be an integer")
    low = 0 if allow_zero else 1
    if quantity < low or quantity > 20:
        raise HTTPException(422, f"Quantity must be between {low} and 20")
    return quantity


def add_to_cart(db: Session, u: User, dish_id: str, quantity: int = 1) -> dict:
    _validate_quantity(quantity, allow_zero=False)
    d = db.get(Dish, dish_id)
    if not d:
        raise HTTPException(404, "Dish not found")
    r = db.get(Restaurant, d.restaurant_id)
    if not r or not r.is_open:
        raise HTTPException(409, "Restaurant is closed")
    reason = ineligibility_reason(u, d)
    if reason:
        raise HTTPException(422, f"Dish violates diet/allergen profile: {reason}")
    ci = db.execute(
        select(CartItem).where(CartItem.user_id == u.id, CartItem.dish_id == dish_id)
    ).scalar_one_or_none()
    if ci:
        new_qty = ci.quantity + quantity
        if new_qty > 20:
            raise HTTPException(422, "Maximum quantity per dish is 20")
        ci.quantity = new_qty
    else:
        db.add(CartItem(id=uid(), user_id=u.id, dish_id=dish_id, quantity=quantity))
    db.commit()
    return cart_view(db, u)


def update_cart_item(db: Session, u: User, dish_id: str, quantity: int) -> dict:
    _validate_quantity(quantity, allow_zero=True)
    ci = db.execute(
        select(CartItem).where(CartItem.user_id == u.id, CartItem.dish_id == dish_id)
    ).scalar_one_or_none()
    if not ci:
        raise HTTPException(404, "Item not in cart")
    if quantity == 0:
        db.delete(ci)
        db.commit()
        return cart_view(db, u)
    d = db.get(Dish, dish_id)
    r = db.get(Restaurant, d.restaurant_id) if d else None
    if not d or not r or not r.is_open:
        raise HTTPException(409, "Restaurant is closed")
    reason = ineligibility_reason(u, d)
    if reason:
        raise HTTPException(422, f"Dish violates diet/allergen profile: {reason}")
    ci.quantity = quantity
    db.commit()
    return cart_view(db, u)


def remove_cart_item(db: Session, u: User, dish_id: str) -> dict:
    ci = db.execute(
        select(CartItem).where(CartItem.user_id == u.id, CartItem.dish_id == dish_id)
    ).scalar_one_or_none()
    if not ci:
        raise HTTPException(404, "Item not in cart")
    db.delete(ci)
    db.commit()
    return cart_view(db, u)


def clear_cart(db: Session, u: User) -> dict:
    db.query(CartItem).filter(CartItem.user_id == u.id).delete()
    db.commit()
    return cart_view(db, u)


def preview(db: Session, u: User, confirm_high_value: bool = False) -> dict:
    rows = cart_rows(db, u)
    if not rows:
        raise HTTPException(400, "Cart is empty")
    for ci, d, r in rows:
        if not r.is_open:
            raise HTTPException(409, f"{r.name} is closed")
        reason = ineligibility_reason(u, d)
        if reason:
            raise HTTPException(422, f"Cart contains an ineligible dish ({d.name}): {reason}")
    cart = cart_view(db, u)
    if cart["total"] > HIGH_VALUE_THRESHOLD and not confirm_high_value:
        raise HTTPException(
            409,
            "Order exceeds ₹2,000; obtain explicit user acknowledgement first",
        )
    cid = uid()
    db.add(
        Confirmation(
            id=cid,
            user_id=u.id,
            fingerprint=fingerprint(db, u),
            expires_at=datetime.now(timezone.utc) + timedelta(seconds=CONFIRM_TTL_SECONDS),
            consumed=False,
        )
    )
    db.commit()
    return {
        "confirmation_id": cid,
        "expires_in_seconds": CONFIRM_TTL_SECONDS,
        "cart": cart,
        "requires_high_value_confirm": False,
        "message": "Display this preview and wait for explicit user confirmation.",
    }


def active_preview(db: Session, u: User) -> dict | None:
    """Return the latest unexpired, unconsumed preview matching the current cart/profile."""
    rows = cart_rows(db, u)
    if not rows:
        return None
    now = datetime.now(timezone.utc)
    current_fp = fingerprint(db, u)
    candidates = (
        db.execute(
            select(Confirmation)
            .where(Confirmation.user_id == u.id, Confirmation.consumed == False)  # noqa: E712
            .order_by(Confirmation.expires_at.desc())
            .limit(10)
        )
        .scalars()
        .all()
    )
    for c in candidates:
        exp = c.expires_at.replace(tzinfo=timezone.utc) if c.expires_at.tzinfo is None else c.expires_at
        if exp < now:
            continue
        if c.fingerprint != current_fp:
            continue
        return {
            "confirmation_id": c.id,
            "expires_in_seconds": max(0, int((exp - now).total_seconds())),
            "cart": cart_view(db, u),
        }
    return None


def place(db: Session, u: User, cid: str) -> dict:
    c = db.get(Confirmation, cid)
    if not c or c.user_id != u.id or c.consumed:
        raise HTTPException(409, "Invalid, foreign, or consumed confirmation")
    exp = c.expires_at.replace(tzinfo=timezone.utc) if c.expires_at.tzinfo is None else c.expires_at
    if exp < datetime.now(timezone.utc):
        raise HTTPException(409, "Confirmation expired")
    rows = cart_rows(db, u)
    if not rows:
        raise HTTPException(400, "Cart is empty")
    for ci, d, r in rows:
        if not r.is_open:
            raise HTTPException(409, f"{r.name} is closed; please update your cart and preview again")
        reason = ineligibility_reason(u, d)
        if reason:
            raise HTTPException(422, f"Cart contains an ineligible dish ({d.name}): {reason}")
    if c.fingerprint != fingerprint(db, u):
        raise HTTPException(409, "Cart/profile changed; preview again")
    cart = cart_view(db, u)
    c.consumed = True
    o = Order(
        id=uid(),
        user_id=u.id,
        status="PLACED",
        total=cart["total"],
        items=cart["items"],
    )
    db.add(o)
    db.query(CartItem).filter(CartItem.user_id == u.id).delete()
    db.commit()
    db.refresh(o)
    return _order_payload(o)


def _advance_status(db: Session, o: Order) -> None:
    if o.status in TERMINAL_STATUSES:
        return
    created = o.created_at.replace(tzinfo=timezone.utc) if o.created_at.tzinfo is None else o.created_at
    age = max(0.0, (datetime.now(timezone.utc) - created).total_seconds())
    new_status = ORDER_STAGES[min(int(age // 20), len(ORDER_STAGES) - 1)]
    if new_status != o.status:
        o.status = new_status
        db.commit()


def _order_payload(o: Order) -> dict:
    created = o.created_at.replace(tzinfo=timezone.utc) if o.created_at.tzinfo is None else o.created_at
    return {
        "order_id": o.id,
        "status": o.status,
        "total": o.total,
        "items": o.items,
        "created_at": created.isoformat(),
        "cancellable": o.status in ("PLACED", "ACCEPTED"),
        "stages": ORDER_STAGES,
    }


def list_orders(db: Session, u: User) -> list[dict]:
    orders = (
        db.execute(
            select(Order)
            .where(Order.user_id == u.id)
            .order_by(Order.created_at.desc())
            .limit(20)
        )
        .scalars()
        .all()
    )
    for o in orders:
        _advance_status(db, o)
    return [_order_payload(o) for o in orders]


def track(db: Session, u: User, oid: str) -> dict:
    o = db.get(Order, oid)
    if not o or o.user_id != u.id:
        raise HTTPException(404, "Order not found")
    _advance_status(db, o)
    return _order_payload(o)


def cancel(db: Session, u: User, oid: str) -> dict:
    o = db.get(Order, oid)
    if not o or o.user_id != u.id:
        raise HTTPException(404, "Order not found")
    _advance_status(db, o)
    if o.status == "CANCELLED":
        return _order_payload(o)
    if o.status not in ("PLACED", "ACCEPTED"):
        raise HTTPException(409, "Order can no longer be cancelled")
    o.status = "CANCELLED"
    db.commit()
    return _order_payload(o)
