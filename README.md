# CampusBite — Campus Cafeteria Menu & Meal Preorder System

A clean, beginner-friendly prototype for a QR-driven campus cafeteria meal preorder system with a mobile-first Student Ordering experience and a real-time dark-mode Kitchen Staff Dashboard.

## Tech Stack

- **Frontend:** Vanilla HTML5, CSS3, and JavaScript (zero build steps)
- **Backend:** Python 3 + Flask REST API
- **Persistence:** Lightweight local `orders.json` file (no database setup required; survives refreshes)

## Folder Structure

```text
campus-cafeteria/
├── app.py                   # Flask app & REST API endpoints
├── requirements.txt         # Python dependencies (Flask)
├── .gitignore               # Ignores .venv, __pycache__, orders.json
├── README.md                # Setup & usage guide
├── static/
│   ├── css/
│   │   └── style.css        # Responsive styles for Student & Kitchen views
│   └── js/
│       ├── student.js       # Menu filtering, cart drawer & 3s live tracker
│       └── kitchen.js       # 3s polling queue & one-click status updates
└── templates/
    ├── index.html           # Landing / Simulated QR entry & demo launcher
    ├── menu.html            # Mobile-first Student Menu & Live Order Tracker
    └── kitchen.html         # Dark-mode Kitchen Staff Live Dashboard
```

## Local Setup & Run

```bash
cd campus-cafeteria

# 1. Create and activate a virtual environment
python3 -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate

# 2. Install Flask
pip install -r requirements.txt

# 3. Start the server
python app.py
```

Open your browser to:
- **QR Entry & Demo Hub:** `http://127.0.0.1:5050/`
- **Student Menu (Table 5):** `http://127.0.0.1:5050/menu.html?table=5`
- **Kitchen Staff Dashboard:** `http://127.0.0.1:5050/kitchen.html`

## REST API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/menu` | Returns categorized campus cafeteria menu items |
| `GET` | `/api/orders` | Returns all active & recent orders + daily summary KPIs |
| `POST` | `/api/orders` | Creates a new order with a unique `ORD-XXXX` ID & timestamp |
| `PATCH` | `/api/orders/<order_id>` | Updates status (`Order Received` → `Preparing in Kitchen` → `Ready for Pickup` → `Completed`) |
