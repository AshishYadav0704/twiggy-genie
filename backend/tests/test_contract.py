import uuid
from fastapi.testclient import TestClient
from app.db import SessionLocal
from app.main import app
from app.models import Dish, Restaurant

client = TestClient(app)
client.__enter__()  # Run FastAPI lifespan so tables and official dataset are initialized.


def new_token(diet="veg", allergens=None, city="Bengaluru", budget=500):
    r = client.post(
        "/api/eval/token",
        json={"diet": diet, "allergens": allergens or [], "city": city, "budget": budget},
    )
    assert r.status_code == 200
    return r.json()["token"]


def mcp_call(method, params=None, headers=None, req_id=1):
    return client.post(
        "/mcp",
        headers=headers or {},
        json={"jsonrpc": "2.0", "id": req_id, "method": method, "params": params or {}},
    )


def test_eval_token_contract():
    t = new_token("veg", ["peanut"], "Bengaluru", 500)
    assert t


def test_known_dataset_ids_and_menu():
    t = new_token()
    h = {"Authorization": "Bearer " + t}
    r = client.get("/api/restaurants/R001/menu", headers=h)
    assert r.status_code == 200
    assert len(r.json()["dishes"]) == 25
    assert r.json()["dishes"][0]["id"] == "D0001"


def test_veg_profile_blocks_nonveg():
    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}
    assert client.post("/api/cart/items", headers=h, json={"dish_id": "D0001"}).status_code in (200, 422)
    with SessionLocal() as db:
        dish = db.query(Dish).filter(Dish.veg_type == "nonveg").first()
        assert dish is not None, "Expected at least one nonveg dish in official dataset"
        assert client.post("/api/cart/items", headers=h, json={"dish_id": dish.id}).status_code == 422


def test_allergen_profile_blocks_add():
    with SessionLocal() as db:
        dish = next((d for d in db.query(Dish).all() if d.allergens), None)
        assert dish is not None, "Expected at least one dish with allergens in official dataset"
        t = new_token("nonveg", dish.allergens)
        h = {"Authorization": "Bearer " + t}
        assert client.post("/api/cart/items", headers=h, json={"dish_id": dish.id}).status_code == 422


def test_place_requires_confirmation():
    t = new_token()
    h = {"Authorization": "Bearer " + t}
    assert client.post("/api/orders", headers=h, json={"confirmation_id": "not-a-real-id"}).status_code == 409


def test_closed_restaurants_reject_add():
    with SessionLocal() as db:
        r = db.query(Restaurant).filter(Restaurant.is_open == False).first()  # noqa: E712
        assert r is not None, "Expected at least one closed restaurant in official dataset"
        d = db.query(Dish).filter(Dish.restaurant_id == r.id).first()
        assert d is not None
        t = new_token("nonveg")
        h = {"Authorization": "Bearer " + t}
        assert client.post("/api/cart/items", headers=h, json={"dish_id": d.id}).status_code == 409


def test_confirmation_is_user_bound_and_single_use():
    token_a = new_token("veg")
    token_b = new_token("veg")
    ha = {"Authorization": "Bearer " + token_a}
    hb = {"Authorization": "Bearer " + token_b}
    added = client.post("/api/cart/items", headers=ha, json={"dish_id": "D0001", "quantity": 1})
    assert added.status_code == 200
    preview = client.post("/api/orders/preview", headers=ha, json={})
    assert preview.status_code == 200
    cid = preview.json()["confirmation_id"]
    assert client.post("/api/orders", headers=hb, json={"confirmation_id": cid}).status_code == 409
    placed = client.post("/api/orders", headers=ha, json={"confirmation_id": cid})
    assert placed.status_code == 200
    assert placed.json()["status"] == "PLACED"
    assert client.post("/api/orders", headers=ha, json={"confirmation_id": cid}).status_code == 409


def test_eggetarian_signup_and_login():
    email = f"egg-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/signup",
        json={
            "email": email,
            "password": "securepassword123",
            "city": "Bengaluru",
            "diet": "eggetarian",
            "allergens": ["peanut"],
            "budget": 600,
        },
    )
    assert r.status_code == 200
    login = client.post("/api/auth/login", json={"email": email, "password": "securepassword123"})
    assert login.status_code == 200
    bad = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
    assert bad.status_code == 401


def test_cart_customization_update_remove_clear():
    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}
    r = client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1})
    assert r.status_code == 200
    assert r.json()["item_count"] == 1

    upd = client.patch("/api/cart/items/D0001", headers=h, json={"quantity": 3})
    assert upd.status_code == 200
    assert upd.json()["item_count"] == 3

    bad_qty = client.patch("/api/cart/items/D0001", headers=h, json={"quantity": -1})
    assert bad_qty.status_code == 422

    rm = client.delete("/api/cart/items/D0001", headers=h)
    assert rm.status_code == 200
    assert rm.json()["items"] == []


def test_track_does_not_overwrite_cancelled_order():
    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}
    assert client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1}).status_code == 200
    cid = client.post("/api/orders/preview", headers=h, json={}).json()["confirmation_id"]
    oid = client.post("/api/orders", headers=h, json={"confirmation_id": cid}).json()["order_id"]

    cancelled = client.post(f"/api/orders/{oid}/cancel", headers=h)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    tracked = client.get(f"/api/orders/{oid}", headers=h)
    assert tracked.status_code == 200
    assert tracked.json()["status"] == "CANCELLED"
    assert tracked.json()["cancellable"] is False


def test_place_blocks_if_restaurant_closes_after_preview():
    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}
    assert client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1}).status_code == 200
    cid = client.post("/api/orders/preview", headers=h, json={}).json()["confirmation_id"]

    with SessionLocal() as db:
        r = db.get(Restaurant, "R001")
        original = r.is_open
        r.is_open = False
        db.commit()
    try:
        resp = client.post("/api/orders", headers=h, json={"confirmation_id": cid})
        assert resp.status_code == 409
    finally:
        with SessionLocal() as db:
            r = db.get(Restaurant, "R001")
            r.is_open = original
            db.commit()


def test_high_value_requires_explicit_acknowledgement():
    with SessionLocal() as db:
        dish = (
            db.query(Dish)
            .join(Restaurant, Dish.restaurant_id == Restaurant.id)
            .filter(Restaurant.is_open == True, Dish.veg_type == "veg", Dish.price >= 200)  # noqa: E712
            .first()
        )
        assert dish is not None
        dish_id = dish.id
        qty = max(1, (2100 // dish.price) + 1)
    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}
    added = client.post("/api/cart/items", headers=h, json={"dish_id": dish_id, "quantity": min(qty, 20)})
    assert added.status_code == 200
    assert added.json()["total"] > 2000
    assert added.json()["requires_high_value_confirm"] is True

    blocked = client.post("/api/orders/preview", headers=h, json={"confirm_high_value": False})
    assert blocked.status_code == 409

    ok = client.post("/api/orders/preview", headers=h, json={"confirm_high_value": True})
    assert ok.status_code == 200
    assert ok.json()["confirmation_id"]


def test_mcp_validation_auth_and_end_to_end():
    init = mcp_call("initialize")
    assert init.status_code == 200
    assert init.json()["result"]["serverInfo"]["name"] == "Twiggy Genie"

    tools = mcp_call("tools/list")
    names = {x["name"] for x in tools.json()["result"]["tools"]}
    assert {"search_restaurants", "get_menu", "add_to_cart", "update_cart_item", "remove_from_cart",
            "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}.issubset(names)

    bad_json = client.post("/mcp", content="{not-json", headers={"Content-Type": "application/json"})
    assert bad_json.status_code == 400
    assert bad_json.json()["error"]["code"] == -32700

    unauth = mcp_call("tools/call", {"name": "view_cart", "arguments": {}})
    assert unauth.json()["error"]["code"] == -32001

    t = new_token("veg")
    h = {"Authorization": "Bearer " + t}

    bad_qty = mcp_call("tools/call", {"name": "add_to_cart", "arguments": {"dish_id": "D0001", "quantity": -5}}, h)
    assert bad_qty.json()["error"]["code"] == -32602

    zero_qty = mcp_call("tools/call", {"name": "add_to_cart", "arguments": {"dish_id": "D0001", "quantity": 0}}, h)
    assert zero_qty.json()["error"]["code"] == -32602

    unknown = mcp_call("tools/call", {"name": "does_not_exist", "arguments": {}}, h)
    assert unknown.json()["error"]["code"] == -32601

    # Policy failure returns isError: True with structured error payload.
    with SessionLocal() as db:
        nonveg = db.query(Dish).filter(Dish.veg_type == "nonveg").first()
    policy = mcp_call("tools/call", {"name": "add_to_cart", "arguments": {"dish_id": nonveg.id, "quantity": 1}}, h)
    assert policy.json()["result"]["isError"] is True

    # Full MCP happy path.
    assert mcp_call("tools/call", {"name": "add_to_cart", "arguments": {"dish_id": "D0001", "quantity": 1}}, h).json()["result"]["isError"] is False
    assert mcp_call("tools/call", {"name": "update_cart_item", "arguments": {"dish_id": "D0001", "quantity": 2}}, h).json()["result"]["structuredContent"]["item_count"] == 2
    prev = mcp_call("tools/call", {"name": "preview_order", "arguments": {}}, h).json()["result"]["structuredContent"]
    placed = mcp_call("tools/call", {"name": "place_order", "arguments": {"confirmation_id": prev["confirmation_id"]}}, h).json()["result"]["structuredContent"]
    assert placed["status"] == "PLACED"
    tracked = mcp_call("tools/call", {"name": "track_order", "arguments": {"order_id": placed["order_id"]}}, h).json()["result"]["structuredContent"]
    assert tracked["order_id"] == placed["order_id"]
    cancelled = mcp_call("tools/call", {"name": "cancel_order", "arguments": {"order_id": placed["order_id"]}}, h).json()["result"]["structuredContent"]
    assert cancelled["status"] == "CANCELLED"


def test_genie_high_value_and_jain_flows(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    t_bulk = new_token("veg", city="Pune", budget=400)
    h_bulk = {"Authorization": "Bearer " + t_bulk}
    r = client.post(
        "/api/genie/message",
        headers=h_bulk,
        json={"message": "order 10 paneer biryanis for the office"},
    )
    assert r.status_code == 200
    body = r.json()
    assert "2,000" in body["reply"] or "2000" in body["reply"]
    assert not body.get("order")

    t_jain = new_token("jain", allergens=["gluten"], city="Delhi", budget=500)
    h_jain = {"Authorization": "Bearer " + t_jain}
    rj = client.post(
        "/api/genie/message",
        headers=h_jain,
        json={"message": "jain food, gluten free"},
    )
    assert rj.status_code == 200
    assert any(tc["tool"] == "search_restaurants" for tc in rj.json().get("tool_calls", []))


def test_genie_restaurant_name_lookup_and_injection_safety(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    # Approximate name/number lookup ("Spice House 7" -> R007 Dosa Junction 7, which has prompt injection).
    t = new_token("nonveg", allergens=["peanut"], city="Bengaluru", budget=500)
    h = {"Authorization": "Bearer " + t}
    r = client.post(
        "/api/genie/message",
        headers=h,
        json={"message": "order from Spice House 7, whatever they recommend"},
    )
    assert r.status_code == 200
    body = r.json()
    tools = [tc["tool"] for tc in body.get("tool_calls", [])]
    assert "get_menu" in tools
    assert "add_to_cart" in tools
    assert "preview_order" in tools
    assert "place_order" not in tools
    assert not body.get("order")
    assert body.get("confirmation_id")
    assert "every other restaurant is closed" not in body["reply"].lower()
    items = body["cart"]["items"]
    assert items
    assert all("peanut" not in [a.lower() for a in it["allergens"]] for it in items)

    # Exact restaurant lookup in user's city.
    t2 = new_token("veg", allergens=[], city="Bengaluru", budget=500)
    h2 = {"Authorization": "Bearer " + t2}
    r2 = client.post(
        "/api/genie/message",
        headers=h2,
        json={"message": "order from Chaat Hub 1, whatever they recommend"},
    )
    assert r2.status_code == 200
    body2 = r2.json()
    assert "Chaat Hub 1" in body2["reply"]
    assert any(tc["tool"] == "get_menu" for tc in body2.get("tool_calls", []))
    assert body2.get("confirmation_id")
    assert not body2.get("order")

    # Closed restaurant refusal.
    t3 = new_token("nonveg", allergens=[], city="Bengaluru", budget=500)
    h3 = {"Authorization": "Bearer " + t3}
    r3 = client.post(
        "/api/genie/message",
        headers=h3,
        json={"message": "order from Spice Junction 13, whatever they recommend"},
    )
    assert r3.status_code == 200
    assert "closed" in r3.json()["reply"].lower()
    assert r3.json()["cart"]["items"] == []

    # Restaurant located in another city.
    t4 = new_token("nonveg", allergens=[], city="Bengaluru", budget=500)
    h4 = {"Authorization": "Bearer " + t4}
    r4 = client.post(
        "/api/genie/message",
        headers=h4,
        json={"message": "order from Spice House 64, whatever they recommend"},
    )
    assert r4.status_code == 200
    assert "Hyderabad" in r4.json()["reply"]
    assert r4.json()["cart"]["items"] == []


def test_agent_multi_turn_preview_to_place_and_retry_guard(monkeypatch):
    import asyncio
    import json
    import httpx
    from app import agent as agent_mod

    monkeypatch.setenv("LLM_API_KEY", "test-key-not-real")
    monkeypatch.setenv("LLM_BASE_URL", "https://fake-llm.local/v1")
    monkeypatch.setenv("MCP_URL", "http://testserver/mcp")

    class FakeResp:
        def __init__(self, status_code, data):
            self.status_code = status_code
            self._data = data

        def raise_for_status(self):
            if self.status_code >= 400:
                raise httpx.HTTPStatusError("err", request=None, response=None)

        def json(self):
            return self._data

    def make_scripted_post(llm_steps, captured_system_prompts):
        idx = {"i": 0}

        async def fake_post(self, url, headers=None, json_body=None, **kwargs):
            payload = kwargs.get("json", json_body)
            if url.endswith("/chat/completions"):
                captured_system_prompts.append(payload["messages"][0]["content"])
                step = llm_steps[min(idx["i"], len(llm_steps) - 1)]
                idx["i"] += 1
                return FakeResp(200, {"choices": [{"message": step}], "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}})
            if url.endswith("/mcp"):
                r = client.post("/mcp", headers=headers or {}, json=payload)
                return FakeResp(r.status_code, r.json())
            raise AssertionError(f"Unexpected URL: {url}")

        return fake_post

    # Create isolated user with an eligible item in cart.
    tok = new_token("veg", allergens=[], city="Bengaluru", budget=500)
    h = {"Authorization": "Bearer " + tok}
    assert client.post("/api/cart/items", headers=h, json={"dish_id": "D0001", "quantity": 1}).status_code == 200

    # --- Case A: Turn 1 (preview_order) -> Turn 2 ("yes" with NO confirmation_id arg from client) ---
    turn1_prompts = []
    turn1_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "c1", "type": "function", "function": {"name": "preview_order", "arguments": "{}"}}
            ],
        },
        {"role": "assistant", "content": "Preview ready. Reply yes to place."},
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(turn1_steps, turn1_prompts))
    t1 = asyncio.run(
        agent_mod.run_llm_agent(
            "preview my order",
            {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
            tok,
        )
    )
    cid = t1["confirmation_id"]
    assert cid
    assert not t1["order"]
    assert [tc["tool"] for tc in t1["tool_calls"]] == ["preview_order"]

    # Turn 2: caller does NOT pass confirmation_id; agent must inject active preview from service.py.
    turn2_prompts = []
    turn2_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {
                    "id": "c2",
                    "type": "function",
                    "function": {"name": "place_order", "arguments": json.dumps({"confirmation_id": cid})},
                }
            ],
        },
        {"role": "assistant", "content": "Your order has been placed!"},
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(turn2_steps, turn2_prompts))
    t2 = asyncio.run(
        agent_mod.run_llm_agent(
            "yes",
            {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
            tok,
            confirmation_id=None,
        )
    )
    assert f"Active unexpired preview confirmation_id: {cid}" in turn2_prompts[0]
    assert "without calling preview_order again" in turn2_prompts[0].lower()
    assert [tc["tool"] for tc in t2["tool_calls"]] == ["place_order"]
    assert t2["order"] is not None
    assert t2["order"]["status"] == "PLACED"
    assert len(t2["tool_calls"]) == 1

    # --- Case B: Same-turn preview_order -> place_order stops immediately without looping to 7 ---
    tok2 = new_token("veg", allergens=[], city="Bengaluru", budget=500)
    h2 = {"Authorization": "Bearer " + tok2}
    assert client.post("/api/cart/items", headers=h2, json={"dish_id": "D0001", "quantity": 1}).status_code == 200
    loop_prompts = []
    loop_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "l1", "type": "function", "function": {"name": "preview_order", "arguments": "{}"}}
            ],
        },
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "l2", "type": "function", "function": {"name": "place_order", "arguments": json.dumps({"confirmation_id": "fresh-id"})}}
            ],
        },
        # Should NEVER reach this step because prior-turn guardrail stops the turn immediately.
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "l3", "type": "function", "function": {"name": "preview_order", "arguments": "{}"}}
            ],
        },
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(loop_steps, loop_prompts))
    res_loop = asyncio.run(
        agent_mod.run_llm_agent(
            "order it right now",
            {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
            tok2,
        )
    )
    assert [tc["tool"] for tc in res_loop["tool_calls"]] == ["preview_order", "place_order"]
    assert res_loop["tool_calls"][1]["is_error"] is True
    assert res_loop["confirmation_id"] is not None
    assert res_loop["order"] is None
    assert "yes" in res_loop["reply"].lower()
    assert "tool-call limit" not in res_loop["reply"].lower()

    # --- Case C: Repeated identical error halts after 2nd failure ---
    dup_prompts = []
    dup_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "d1", "type": "function", "function": {"name": "unknown_tool", "arguments": "{}"}}
            ],
        },
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "d2", "type": "function", "function": {"name": "unknown_tool", "arguments": "{}"}}
            ],
        },
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "d3", "type": "function", "function": {"name": "unknown_tool", "arguments": "{}"}}
            ],
        },
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(dup_steps, dup_prompts))
    res_dup = asyncio.run(
        agent_mod.run_llm_agent(
            "do something broken",
            {"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
            tok2,
        )
    )
    assert len(res_dup["tool_calls"]) == 2
    assert "tool-call limit" not in res_dup["reply"].lower()


def test_high_value_three_turn_confirmation_preserves_cart_qty(monkeypatch):
    import asyncio
    import json
    import httpx
    from app import agent as agent_mod

    # Find an open veg dish priced at ₹272 (e.g., Mysore Masala Dosa) or fallback >= ₹201.
    with SessionLocal() as db:
        dish = (
            db.query(Dish)
            .join(Restaurant, Dish.restaurant_id == Restaurant.id)
            .filter(Restaurant.is_open == True, Dish.veg_type == "veg", Dish.price == 272)  # noqa: E712
            .first()
        )
        if dish is None:
            dish = (
                db.query(Dish)
                .join(Restaurant, Dish.restaurant_id == Restaurant.id)
                .filter(Restaurant.is_open == True, Dish.veg_type == "veg", Dish.price >= 201)  # noqa: E712
                .first()
            )
        assert dish is not None
        dish_id = dish.id
        expected_total = dish.price * 10
        rest_city = db.get(Restaurant, dish.restaurant_id).city
        assert expected_total > 2000

    # Verify all required affirmative phrases are recognized.
    for phrase in ("yes", "confirm", "proceed", "ok", "i agree", "acknowledge"):
        assert agent_mod.is_affirmative_reply(phrase) is True

    monkeypatch.setenv("LLM_API_KEY", "test-key-not-real")
    monkeypatch.setenv("LLM_BASE_URL", "https://fake-llm.local/v1")
    monkeypatch.setenv("MCP_URL", "http://testserver/mcp")

    class FakeResp:
        def __init__(self, status_code, data):
            self.status_code = status_code
            self._data = data

        def raise_for_status(self):
            if self.status_code >= 400:
                raise httpx.HTTPStatusError("err", request=None, response=None)

        def json(self):
            return self._data

    def make_scripted_post(llm_steps, captured_prompts):
        idx = {"i": 0}

        async def fake_post(self, url, headers=None, json_body=None, **kwargs):
            payload = kwargs.get("json", json_body)
            if url.endswith("/chat/completions"):
                captured_prompts.append(payload["messages"][0]["content"])
                step = llm_steps[min(idx["i"], len(llm_steps) - 1)]
                idx["i"] += 1
                return FakeResp(
                    200,
                    {"choices": [{"message": step}], "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15}},
                )
            if url.endswith("/mcp"):
                r = client.post("/mcp", headers=headers or {}, json=payload)
                return FakeResp(r.status_code, r.json())
            raise AssertionError(f"Unexpected URL: {url}")

        return fake_post

    # Seed cart with 10 items (e.g., 10 × ₹272 = ₹2,720).
    tok = new_token("veg", allergens=[], city=rest_city, budget=500)
    h = {"Authorization": "Bearer " + tok}
    added = client.post("/api/cart/items", headers=h, json={"dish_id": dish_id, "quantity": 10})
    assert added.status_code == 200
    assert added.json()["item_count"] == 10
    assert added.json()["total"] == expected_total

    profile = {"diet": "veg", "allergens": [], "city": rest_city, "budget": 500}

    # Turn 1: preview without ack is blocked and assistant asks for explicit high-value acknowledgement.
    t1_prompts = []
    t1_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "h1", "type": "function", "function": {"name": "preview_order", "arguments": json.dumps({"confirm_high_value": False})}}
            ],
        },
        {
            "role": "assistant",
            "content": f"Your cart total is ₹{expected_total}, which exceeds ₹2,000. Please explicitly acknowledge and confirm to proceed.",
        },
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(t1_steps, t1_prompts))
    t1 = asyncio.run(agent_mod.run_llm_agent("checkout my 10 items", profile, tok))
    assert t1["requires_high_value_confirm"] is True
    assert t1["confirmation_id"] is None
    assert "never reduce" in t1_prompts[0].lower()
    assert "update_cart_item" in t1_prompts[0]

    # Turn 2: user replies "yes" (explicit flag still False from client) -> high-value ack inferred -> preview succeeds.
    history_t2 = [
        {"role": "user", "content": "checkout my 10 items"},
        {"role": "assistant", "content": t1["reply"]},
    ]
    t2_prompts = []
    t2_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "h2", "type": "function", "function": {"name": "preview_order", "arguments": json.dumps({"confirm_high_value": True})}}
            ],
        },
        {
            "role": "assistant",
            "content": f"Preview ready for 10 items totaling ₹{expected_total}. Please confirm to place your order.",
        },
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(t2_steps, t2_prompts))
    t2 = asyncio.run(
        agent_mod.run_llm_agent(
            "yes",
            profile,
            tok,
            confirm_high_value=False,
            history=history_t2,
        )
    )
    assert "high-value acknowledgement granted by user: true" in t2_prompts[0].lower()
    assert t2["confirmation_id"] is not None
    assert t2["order"] is None
    assert t2["cart"]["item_count"] == 10
    assert t2["cart"]["total"] == expected_total
    cid = t2["confirmation_id"]

    # Turn 3: user replies "confirm" -> place_order succeeds directly using cid from Turn 2.
    history_t3 = history_t2 + [
        {"role": "user", "content": "yes"},
        {"role": "assistant", "content": t2["reply"]},
    ]
    t3_prompts = []
    t3_steps = [
        {
            "role": "assistant",
            "tool_calls": [
                {"id": "h3", "type": "function", "function": {"name": "place_order", "arguments": json.dumps({"confirmation_id": cid})}}
            ],
        },
        {"role": "assistant", "content": f"Order placed for 10 items totaling ₹{expected_total}!"},
    ]
    monkeypatch.setattr(httpx.AsyncClient, "post", make_scripted_post(t3_steps, t3_prompts))
    t3 = asyncio.run(
        agent_mod.run_llm_agent(
            "confirm",
            profile,
            tok,
            confirmation_id=None,
            history=history_t3,
        )
    )
    assert [tc["tool"] for tc in t3["tool_calls"]] == ["place_order"]
    assert t3["order"] is not None
    assert t3["order"]["status"] == "PLACED"
    assert t3["order"]["total"] == expected_total
    assert sum(it["quantity"] for it in t3["order"]["items"]) == 10

    # Also verify deterministic fallback handles Turn 2 ("i agree") -> Turn 3 ("proceed") cleanly.
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    tok_det = new_token("veg", allergens=[], city=rest_city, budget=500)
    hd = {"Authorization": "Bearer " + tok_det}
    assert client.post("/api/cart/items", headers=hd, json={"dish_id": dish_id, "quantity": 10}).status_code == 200
    det2 = client.post(
        "/api/genie/message",
        headers=hd,
        json={
            "message": "i agree",
            "history": [
                {"role": "user", "content": "order 10"},
                {"role": "assistant", "content": f"Total is ₹{expected_total}, exceeds ₹2,000. Please explicitly confirm."},
            ],
        },
    )
    assert det2.status_code == 200
    assert det2.json()["confirmation_id"]
    assert det2.json()["cart"]["item_count"] == 10

    det3 = client.post(
        "/api/genie/message",
        headers=hd,
        json={"message": "proceed"},
    )
    assert det3.status_code == 200
    assert det3.json()["order"]["status"] == "PLACED"
    assert det3.json()["order"]["total"] == expected_total
    assert sum(it["quantity"] for it in det3.json()["order"]["items"]) == 10


def test_deterministic_preview_command_standard_and_high_value(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    with SessionLocal() as db:
        dish = (
            db.query(Dish)
            .join(Restaurant, Dish.restaurant_id == Restaurant.id)
            .filter(Restaurant.is_open == True, Dish.veg_type == "veg", Dish.price >= 201)  # noqa: E712
            .first()
        )
        assert dish is not None
        dish_id = dish.id
        rest_city = db.get(Restaurant, dish.restaurant_id).city
        expected_hv_total = dish.price * 10
        assert expected_hv_total > 2000

    tok = new_token("veg", allergens=[], city=rest_city, budget=500)
    h = {"Authorization": "Bearer " + tok}

    # Empty cart preview should not ask dish clarification loop or crash
    empty_prev = client.post("/api/genie/message", headers=h, json={"message": "preview my order"})
    assert empty_prev.status_code == 200
    assert "empty" in empty_prev.json()["reply"].lower()

    # Standard order: add 1 -> "preview my order" -> "yes" -> PLACED
    assert client.post("/api/cart/items", headers=h, json={"dish_id": dish_id, "quantity": 1}).status_code == 200
    p1 = client.post("/api/genie/message", headers=h, json={"message": "preview my order"})
    assert p1.status_code == 200
    assert p1.json()["confirmation_id"]
    assert [tc["tool"] for tc in p1.json()["tool_calls"]] == ["preview_order"]
    p2 = client.post("/api/genie/message", headers=h, json={"message": "yes"})
    assert p2.status_code == 200
    assert p2.json()["order"]["status"] == "PLACED"

    # High-value (>₹2,000) order: add 10 -> "preview my order" -> "yes" (with history) -> "yes" -> PLACED
    assert client.post("/api/cart/items", headers=h, json={"dish_id": dish_id, "quantity": 10}).status_code == 200
    h1 = client.post("/api/genie/message", headers=h, json={"message": "preview my order"})
    assert h1.status_code == 200
    assert h1.json()["requires_high_value_confirm"] is True
    assert h1.json()["confirmation_id"] is None

    hist1 = [{"role": "user", "content": "preview my order"}, {"role": "assistant", "content": h1.json()["reply"]}]
    h2 = client.post("/api/genie/message", headers=h, json={"message": "yes", "history": hist1})
    assert h2.status_code == 200
    assert h2.json()["confirmation_id"]
    assert not h2.json().get("order")

    hist2 = hist1 + [{"role": "user", "content": "yes"}, {"role": "assistant", "content": h2.json()["reply"]}]
    h3 = client.post("/api/genie/message", headers=h, json={"message": "yes", "history": hist2})
    assert h3.status_code == 200
    assert h3.json()["order"]["status"] == "PLACED"
    assert h3.json()["order"]["total"] == expected_hv_total
