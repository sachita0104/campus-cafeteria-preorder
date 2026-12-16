"""
CampusBite — Campus Cafeteria Menu & Meal Preorder System
=========================================================
A lightweight, beginner-friendly Flask backend that serves the HTML/CSS/JS
frontend and provides REST APIs for the Student Ordering view and Kitchen
Staff Live Dashboard. Orders persist locally in `orders.json`.
"""

from datetime import datetime, timedelta, timezone
import json
import os
from threading import Lock
from flask import Flask, jsonify, render_template, request

app = Flask(__name__)

# Path to local JSON storage so orders survive page refreshes and server restarts
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ORDERS_FILE = os.path.join(BASE_DIR, "orders.json")

# Thread lock prevents race conditions when Student & Kitchen poll/write simultaneously
orders_lock = Lock()

# Valid order lifecycle states (in exact workflow progression order)
VALID_STATUSES = [
    "Order Received",
    "Preparing in Kitchen",
    "Ready for Pickup",
    "Completed",
]

# Menu categories displayed in the Student Ordering UI
MENU_CATEGORIES = ["Breakfast", "Meals/Thali", "Snacks", "Beverages"]

# Curated campus cafeteria menu (prices in INR ₹)
MENU_ITEMS = [
    # --- Breakfast ---
    {
        "id": "b1",
        "name": "Crispy Masala Dosa",
        "category": "Breakfast",
        "price": 65,
        "prep_time": 8,
        "emoji": "🥞",
        "is_veg": True,
        "description": "Golden rice crepe stuffed with spiced potato masala, coconut chutney & sambar.",
        "popular": True,
    },
    {
        "id": "b2",
        "name": "Poha & Sev Bowl",
        "category": "Breakfast",
        "price": 40,
        "prep_time": 5,
        "emoji": "🥣",
        "is_veg": True,
        "description": "Flattened rice tossed with mustard seeds, peanuts, lemon, and crunchy sev.",
        "popular": False,
    },
    {
        "id": "b3",
        "name": "Paneer & Cheese Grilled Sandwich",
        "category": "Breakfast",
        "price": 75,
        "prep_time": 7,
        "emoji": "🥪",
        "is_veg": True,
        "description": "Toasted multigrain bread layered with spiced paneer cubes and mint chutney.",
        "popular": True,
    },
    {
        "id": "b4",
        "name": "Masala Omelette & Toast",
        "category": "Breakfast",
        "price": 55,
        "prep_time": 6,
        "emoji": "🍳",
        "is_veg": False,
        "description": "Two-egg fluffy omelette with onions, green chillies, and buttered toast.",
        "popular": False,
    },
    # --- Meals/Thali ---
    {
        "id": "m1",
        "name": "Classic Campus Veg Thali",
        "category": "Meals/Thali",
        "price": 120,
        "prep_time": 12,
        "emoji": "🍛",
        "is_veg": True,
        "description": "Dal tadka, paneer butter masala, jeera rice, 3 rotis, raita & gulab jamun.",
        "popular": True,
    },
    {
        "id": "m2",
        "name": "Rajma Chawal Comfort Bowl",
        "category": "Meals/Thali",
        "price": 90,
        "prep_time": 8,
        "emoji": "🍚",
        "is_veg": True,
        "description": "Slow-simmered red kidney bean curry served over steamed basmati rice with onions.",
        "popular": True,
    },
    {
        "id": "m3",
        "name": "Hyderabadi Chicken Biryani",
        "category": "Meals/Thali",
        "price": 150,
        "prep_time": 14,
        "emoji": "🍗",
        "is_veg": False,
        "description": "Aromatic dum-cooked basmati rice with tender spiced chicken and cool boondi raita.",
        "popular": True,
    },
    {
        "id": "m4",
        "name": "Chole Bhature Combo",
        "category": "Meals/Thali",
        "price": 100,
        "prep_time": 10,
        "emoji": "🫓",
        "is_veg": True,
        "description": "Two puffed bhature served with tangy Punjabi chole and pickled green chillies.",
        "popular": False,
    },
    # --- Snacks ---
    {
        "id": "s1",
        "name": "Punjabi Samosa Plate (2 pcs)",
        "category": "Snacks",
        "price": 35,
        "prep_time": 4,
        "emoji": "🥟",
        "is_veg": True,
        "description": "Flaky golden pastry filled with spiced potatoes & peas, with tamarind chutney.",
        "popular": True,
    },
    {
        "id": "s2",
        "name": "Peri-Peri Masala Fries",
        "category": "Snacks",
        "price": 65,
        "prep_time": 6,
        "emoji": "🍟",
        "is_veg": True,
        "description": "Crispy shoestring fries dusted with tangy peri-peri spice and cheese dip.",
        "popular": False,
    },
    {
        "id": "s3",
        "name": "Chicken Tikka Wrap",
        "category": "Snacks",
        "price": 110,
        "prep_time": 9,
        "emoji": "🌯",
        "is_veg": False,
        "description": "Char-grilled chicken tikka, crunchy slaw, and garlic mayo rolled in warm paratha.",
        "popular": True,
    },
    {
        "id": "s4",
        "name": "Veg Hakka Noodles",
        "category": "Snacks",
        "price": 85,
        "prep_time": 10,
        "emoji": "🍜",
        "is_veg": True,
        "description": "Wok-tossed noodles with crisp bell peppers, cabbage, and soy-garlic sauce.",
        "popular": False,
    },
    # --- Beverages ---
    {
        "id": "d1",
        "name": "Adrak Masala Chai",
        "category": "Beverages",
        "price": 20,
        "prep_time": 3,
        "emoji": "☕",
        "is_veg": True,
        "description": "Freshly brewed ginger-cardamom milk tea—campus exam fuel.",
        "popular": True,
    },
    {
        "id": "d2",
        "name": "Iced Cold Coffee",
        "category": "Beverages",
        "price": 55,
        "prep_time": 4,
        "emoji": "🧋",
        "is_veg": True,
        "description": "Thick, frothy blended espresso with chilled milk and chocolate drizzle.",
        "popular": True,
    },
    {
        "id": "d3",
        "name": "Fresh Nimbu Soda",
        "category": "Beverages",
        "price": 30,
        "prep_time": 3,
        "emoji": "🍋",
        "is_veg": True,
        "description": "Sparkling sweet-and-salted lime cooler with crushed mint leaves.",
        "popular": False,
    },
    {
        "id": "d4",
        "name": "Mango Thick Lassi",
        "category": "Beverages",
        "price": 60,
        "prep_time": 4,
        "emoji": "🥭",
        "is_veg": True,
        "description": "Creamy yogurt blended with Alphonso mango pulp and crushed pistachios.",
        "popular": False,
    },
]

# Quick lookup dictionary by item ID for server-side price validation
MENU_BY_ID = {item["id"]: item for item in MENU_ITEMS}


def _now_iso() -> str:
    """Return the current UTC timestamp in ISO 8601 format."""
    return datetime.now(timezone.utc).isoformat()


def _create_initial_demo_orders() -> list[dict]:
    """Create two realistic sample orders when orders.json does not yet exist."""
    now = datetime.now(timezone.utc)
    return [
        {
            "order_id": "ORD-1001",
            "student_name": "Ananya Iyer",
            "roll_number": "23CS018",
            "table_or_slot": "Table 3",
            "pickup_slot": "ASAP (Now)",
            "items": [
                {"id": "m1", "name": "Classic Campus Veg Thali", "price": 120, "quantity": 1, "emoji": "🍛"},
                {"id": "d3", "name": "Fresh Nimbu Soda", "price": 30, "quantity": 1, "emoji": "🍋"},
            ],
            "total_amount": 150,
            "status": "Preparing in Kitchen",
            "created_at": (now - timedelta(minutes=4)).isoformat(),
            "updated_at": (now - timedelta(minutes=2)).isoformat(),
        },
        {
            "order_id": "ORD-1002",
            "student_name": "Kabir Mehta",
            "roll_number": "24EC044",
            "table_or_slot": "Table 8",
            "pickup_slot": "1:00 PM",
            "items": [
                {"id": "b1", "name": "Crispy Masala Dosa", "price": 65, "quantity": 2, "emoji": "🥞"},
                {"id": "d1", "name": "Adrak Masala Chai", "price": 20, "quantity": 2, "emoji": "☕"},
            ],
            "total_amount": 170,
            "status": "Order Received",
            "created_at": (now - timedelta(minutes=1)).isoformat(),
            "updated_at": (now - timedelta(minutes=1)).isoformat(),
        },
    ]


def load_orders() -> list[dict]:
    """Read orders from orders.json, initializing sample orders on first run."""
    with orders_lock:
        if not os.path.exists(ORDERS_FILE):
            initial = _create_initial_demo_orders()
            _write_orders_unlocked(initial)
            return initial

        try:
            with open(ORDERS_FILE, "r", encoding="utf-8") as file:
                data = json.load(file)
                return data if isinstance(data, list) else []
        except (json.JSONDecodeError, OSError):
            return []


def _write_orders_unlocked(orders: list[dict]) -> None:
    """Persist orders list to disk safely using a temporary file."""
    temp_path = f"{ORDERS_FILE}.tmp"
    with open(temp_path, "w", encoding="utf-8") as file:
        json.dump(orders, file, indent=2, ensure_ascii=False)
    os.replace(temp_path, ORDERS_FILE)


def save_orders(orders: list[dict]) -> None:
    """Thread-safe wrapper to write orders to orders.json."""
    with orders_lock:
        _write_orders_unlocked(orders)


def _next_order_id(existing_orders: list[dict]) -> str:
    """Generate a clean sequential Order ID like ORD-1003."""
    max_num = 1000
    for order in existing_orders:
        raw_id = str(order.get("order_id", ""))
        if raw_id.startswith("ORD-"):
            suffix = raw_id.split("-", 1)[1]
            if suffix.isdigit():
                max_num = max(max_num, int(suffix))
    return f"ORD-{max_num + 1}"


def _build_summary(orders: list[dict]) -> dict:
    """Calculate daily KPI totals for the Kitchen Dashboard summary bar."""
    active_orders = sum(1 for o in orders if o.get("status") != "Completed")
    completed_orders = sum(1 for o in orders if o.get("status") == "Completed")
    total_revenue = sum(int(o.get("total_amount", 0)) for o in orders)
    return {
        "active_orders": active_orders,
        "completed_orders": completed_orders,
        "total_revenue": total_revenue,
    }


# =============================================================================
# Page Routes (serve HTML templates)
# =============================================================================

@app.route("/")
@app.route("/index.html")
def index_page():
    """Landing / QR Entry page for demoing Table QR scan and Kitchen Dashboard."""
    return render_template("index.html")


@app.route("/menu")
@app.route("/menu.html")
def menu_page():
    """Mobile-first Student Menu, Cart Drawer & Live Order Tracker."""
    return render_template("menu.html")


@app.route("/kitchen")
@app.route("/kitchen.html")
def kitchen_page():
    """Dark-mode Kitchen Staff Live Order Dashboard."""
    return render_template("kitchen.html")


# =============================================================================
# REST API Endpoints
# =============================================================================

@app.route("/api/menu", methods=["GET"])
def get_menu():
    """Return the categorized campus cafeteria menu items."""
    return jsonify({
        "categories": MENU_CATEGORIES,
        "items": MENU_ITEMS,
    })


@app.route("/api/orders", methods=["GET"])
def get_orders():
    """Return all active and recent orders sorted newest-first, plus summary KPIs."""
    orders = load_orders()
    # Sort newest first so fresh orders appear at the top
    sorted_orders = sorted(orders, key=lambda o: o.get("created_at", ""), reverse=True)

    # Optional filter by single order_id if requested
    requested_id = request.args.get("order_id", "").strip()
    if requested_id:
        matching = [o for o in sorted_orders if o.get("order_id") == requested_id]
        return jsonify({
            "orders": matching,
            "summary": _build_summary(sorted_orders),
        })

    return jsonify({
        "orders": sorted_orders,
        "summary": _build_summary(sorted_orders),
    })


@app.route("/api/orders", methods=["POST"])
def create_order():
    """Create a new student meal order with a unique Order ID and timestamp."""
    payload = request.get_json(silent=True) or {}

    student_name = str(payload.get("student_name", "")).strip()
    roll_number = str(payload.get("roll_number", "")).strip().upper()
    table_or_slot = str(payload.get("table_or_slot", "Table 5")).strip()
    pickup_slot = str(payload.get("pickup_slot", "ASAP (Now)")).strip()
    raw_items = payload.get("items", [])

    if not student_name:
        return jsonify({"error": "Please enter your name."}), 400
    if not roll_number:
        return jsonify({"error": "Please enter your roll number."}), 400
    if not isinstance(raw_items, list) or len(raw_items) == 0:
        return jsonify({"error": "Your cart is empty. Add at least one item."}), 400

    # Validate items against server-side menu so prices cannot be tampered with
    validated_items = []
    total_amount = 0
    for entry in raw_items:
        item_id = str(entry.get("id", "")).strip()
        try:
            quantity = int(entry.get("quantity", 0))
        except (TypeError, ValueError):
            quantity = 0

        menu_item = MENU_BY_ID.get(item_id)
        if not menu_item or quantity <= 0:
            continue

        validated_items.append({
            "id": menu_item["id"],
            "name": menu_item["name"],
            "price": menu_item["price"],
            "quantity": quantity,
            "emoji": menu_item["emoji"],
        })
        total_amount += menu_item["price"] * quantity

    if not validated_items:
        return jsonify({"error": "No valid menu items found in order."}), 400

    with orders_lock:
        if os.path.exists(ORDERS_FILE):
            try:
                with open(ORDERS_FILE, "r", encoding="utf-8") as file:
                    orders = json.load(file)
                    if not isinstance(orders, list):
                        orders = []
            except (json.JSONDecodeError, OSError):
                orders = []
        else:
            orders = _create_initial_demo_orders()

        timestamp = _now_iso()
        new_order = {
            "order_id": _next_order_id(orders),
            "student_name": student_name,
            "roll_number": roll_number,
            "table_or_slot": table_or_slot or "Pickup Counter",
            "pickup_slot": pickup_slot or "ASAP (Now)",
            "items": validated_items,
            "total_amount": total_amount,
            "status": "Order Received",
            "created_at": timestamp,
            "updated_at": timestamp,
        }

        orders.append(new_order)
        _write_orders_unlocked(orders)

    return jsonify({"order": new_order}), 201


@app.route("/api/orders/<order_id>", methods=["PATCH"])
def update_order_status(order_id: str):
    """Update an order's kitchen status (Accept & Cook, Mark Ready, Complete)."""
    payload = request.get_json(silent=True) or {}
    new_status = str(payload.get("status", "")).strip()

    if new_status not in VALID_STATUSES:
        return jsonify({
            "error": f"Invalid status. Must be one of: {', '.join(VALID_STATUSES)}"
        }), 400

    with orders_lock:
        if not os.path.exists(ORDERS_FILE):
            return jsonify({"error": "Order not found."}), 404

        try:
            with open(ORDERS_FILE, "r", encoding="utf-8") as file:
                orders = json.load(file)
        except (json.JSONDecodeError, OSError):
            return jsonify({"error": "Unable to read orders store."}), 500

        updated_order = None
        for order in orders:
            if order.get("order_id") == order_id:
                order["status"] = new_status
                order["updated_at"] = _now_iso()
                updated_order = order
                break

        if not updated_order:
            return jsonify({"error": f"Order {order_id} not found."}), 404

        _write_orders_unlocked(orders)

    return jsonify({"order": updated_order})


if __name__ == "__main__":
    # Ensure orders.json exists on startup so first poll is immediate
    load_orders()
    port = int(os.environ.get("PORT", 5050))
    print(f"CampusBite running at http://127.0.0.1:{port}")
    app.run(host="127.0.0.1", port=port, debug=True)
