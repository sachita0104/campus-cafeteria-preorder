/**
 * CampusBite — Student Ordering & Live Order Tracker Script
 * ---------------------------------------------------------
 * Handles menu loading, category/veg/search filtering, interactive cart drawer,
 * order submission (POST /api/orders), and 3-second live order status polling.
 */

(function () {
  "use strict";

  const STORAGE_ORDER_KEY = "campusbite_active_order_id";
  const STORAGE_STUDENT_KEY = "campusbite_student_profile";
  const POLL_INTERVAL_MS = 3000;

  // Application state
  let menuItems = [];
  let activeCategory = "All";
  let vegOnly = false;
  let searchQuery = "";
  const cart = new Map(); // itemId -> quantity

  let activeOrderId = localStorage.getItem(STORAGE_ORDER_KEY) || null;
  let pollTimer = null;

  // DOM References
  const headerTableBadge = document.getElementById("header-table-badge");
  const tableSelect = document.getElementById("table-select");
  const pickupSlotSelect = document.getElementById("pickup-slot");
  const studentNameInput = document.getElementById("student-name");
  const rollNumberInput = document.getElementById("roll-number");

  const categoryPillsEl = document.getElementById("category-pills");
  const vegOnlyToggle = document.getElementById("veg-only-toggle");
  const searchInput = document.getElementById("menu-search");
  const menuGridEl = document.getElementById("menu-grid");

  const cartDrawer = document.getElementById("cart-drawer");
  const cartBackdrop = document.getElementById("cart-backdrop");
  const cartToggleBtn = document.getElementById("cart-toggle-btn");
  const cartCloseBtn = document.getElementById("cart-close-btn");
  const headerCartCount = document.getElementById("header-cart-count");
  const cartItemsList = document.getElementById("cart-items-list");
  const cartSubtitle = document.getElementById("cart-subtitle");
  const cartPrepTime = document.getElementById("cart-prep-time");
  const cartTotalAmount = document.getElementById("cart-total-amount");
  const placeOrderBtn = document.getElementById("place-order-btn");
  const checkoutForm = document.getElementById("checkout-form");
  const checkoutError = document.getElementById("checkout-error");

  const mobileCartBar = document.getElementById("mobile-cart-bar");
  const mobileCartSummary = document.getElementById("mobile-cart-summary");
  const mobileOpenCartBtn = document.getElementById("mobile-open-cart-btn");

  const trackerSection = document.getElementById("live-tracker-section");
  const trackerOrderHeading = document.getElementById("tracker-order-heading");
  const trackerOrderMeta = document.getElementById("tracker-order-meta");
  const trackerStatusPill = document.getElementById("tracker-status-pill");
  const trackerDismissBtn = document.getElementById("tracker-dismiss-btn");
  const progressFill = document.getElementById("progress-fill");
  const step1 = document.getElementById("step-1");
  const step2 = document.getElementById("step-2");
  const step3 = document.getElementById("step-3");
  const trackerItemsSummary = document.getElementById("tracker-items-summary");
  const trackerSyncTime = document.getElementById("tracker-sync-time");
  const toastEl = document.getElementById("toast");

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove("hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastEl.classList.add("hidden");
    }, 2800);
  }

  /**
   * Initialize table number from QR query string (?table=5)
   * and restore saved student name/roll number if available.
   */
  function initContextFromUrlAndStorage() {
    const params = new URLSearchParams(window.location.search);
    const tableParam = params.get("table");

    if (tableParam) {
      const targetValue = `Table ${tableParam}`;
      const optionExists = Array.from(tableSelect.options).some(
        (opt) => opt.value === targetValue
      );
      if (!optionExists) {
        const customOpt = document.createElement("option");
        customOpt.value = targetValue;
        customOpt.textContent = targetValue;
        tableSelect.appendChild(customOpt);
      }
      tableSelect.value = targetValue;
      headerTableBadge.textContent = targetValue;
    } else {
      headerTableBadge.textContent = tableSelect.value;
    }

    tableSelect.addEventListener("change", () => {
      headerTableBadge.textContent = tableSelect.value;
    });

    try {
      const savedProfile = JSON.parse(localStorage.getItem(STORAGE_STUDENT_KEY) || "{}");
      if (savedProfile.name) studentNameInput.value = savedProfile.name;
      if (savedProfile.roll) rollNumberInput.value = savedProfile.roll;
    } catch (_) {
      // Ignore storage errors
    }
  }

  /**
   * Fetch menu items from Flask backend.
   */
  async function loadMenu() {
    try {
      const res = await fetch("/api/menu");
      if (!res.ok) throw new Error("Failed to load menu");
      const data = await res.json();
      menuItems = data.items || [];
      renderMenu();
    } catch (err) {
      menuGridEl.innerHTML = `<div class="loading-state">Unable to load menu. Please refresh.</div>`;
    }
  }

  function getFilteredItems() {
    const query = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      const matchesCat = activeCategory === "All" || item.category === activeCategory;
      const matchesVeg = !vegOnly || item.is_veg;
      const matchesSearch =
        !query ||
        item.name.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query);
      return matchesCat && matchesVeg && matchesSearch;
    });
  }

  /**
   * Render menu cards with veg/non-veg markers, prep-time pills, and live qty controls.
   */
  function renderMenu() {
    const filtered = getFilteredItems();

    if (filtered.length === 0) {
      menuGridEl.innerHTML = `<div class="loading-state">No dishes match your filter. Try clearing search or Veg-Only.</div>`;
      return;
    }

    menuGridEl.innerHTML = filtered
      .map((item) => {
        const qty = cart.get(item.id) || 0;
        const dietBadge = item.is_veg
          ? `<span class="veg-indicator-box" title="Pure Veg"><span class="veg-dot"></span></span>`
          : `<span class="nonveg-indicator-box" title="Non-Veg"><span class="nonveg-triangle"></span></span>`;

        const popularHtml = item.popular
          ? `<span class="popular-tag">Popular</span>`
          : "";

        const actionHtml =
          qty > 0
            ? `<div class="qty-stepper" aria-label="Quantity for ${escapeHtml(item.name)}">
                 <button type="button" data-action="dec" data-id="${escapeHtml(item.id)}" aria-label="Decrease quantity">−</button>
                 <span>${qty}</span>
                 <button type="button" data-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Increase quantity">+</button>
               </div>`
            : `<button type="button" class="btn btn-primary btn-sm" data-action="add" data-id="${escapeHtml(item.id)}">
                 Add to Cart
               </button>`;

        return `
          <article class="menu-card">
            <div class="menu-card-top">
              <div class="menu-emoji-thumb" aria-hidden="true">${escapeHtml(item.emoji)}</div>
              <div>
                <div class="menu-card-badges">
                  ${dietBadge}
                  <span class="prep-pill">⏱ ${item.prep_time} mins</span>
                  ${popularHtml}
                </div>
                <h3 class="menu-item-title">${escapeHtml(item.name)}</h3>
                <p class="menu-item-desc">${escapeHtml(item.description)}</p>
              </div>
            </div>
            <div class="menu-card-bottom">
              <span class="menu-price">₹${item.price}</span>
              ${actionHtml}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function updateCartQuantity(itemId, delta) {
    const current = cart.get(itemId) || 0;
    const next = current + delta;
    if (next <= 0) {
      cart.delete(itemId);
    } else {
      cart.set(itemId, next);
    }
    renderMenu();
    renderCart();
  }

  /**
   * Render cart drawer, totals, header badge, and mobile bottom bar.
   */
  function renderCart() {
    let totalQty = 0;
    let totalAmount = 0;
    let maxPrepTime = 0;
    const rows = [];

    cart.forEach((qty, itemId) => {
      const item = menuItems.find((m) => m.id === itemId);
      if (!item) return;
      totalQty += qty;
      totalAmount += item.price * qty;
      maxPrepTime = Math.max(maxPrepTime, item.prep_time);
      rows.push({ item, qty });
    });

    headerCartCount.textContent = String(totalQty);
    cartPrepTime.textContent = maxPrepTime > 0 ? `~${maxPrepTime} mins` : "0 mins";
    cartTotalAmount.textContent = `₹${totalAmount}`;
    placeOrderBtn.textContent = `Place Order • ₹${totalAmount}`;
    placeOrderBtn.disabled = totalQty === 0;

    if (totalQty === 0) {
      cartSubtitle.textContent = "Ready to preorder";
      cartItemsList.innerHTML = `
        <div class="empty-cart">
          <span class="empty-cart-emoji" aria-hidden="true">🍽️</span>
          <p>Your tray is empty.</p>
          <span>Tap <strong>Add to Cart</strong> on any dish to get started.</span>
        </div>
      `;
      mobileCartBar.classList.add("hidden");
      return;
    }

    cartSubtitle.textContent = `${totalQty} item${totalQty > 1 ? "s" : ""} selected`;
    mobileCartSummary.textContent = `${totalQty} item${totalQty > 1 ? "s" : ""} • ₹${totalAmount}`;
    mobileCartBar.classList.remove("hidden");

    cartItemsList.innerHTML = rows
      .map(
        ({ item, qty }) => `
        <div class="cart-row">
          <div class="cart-row-info">
            <div class="cart-row-name">${escapeHtml(item.emoji)} ${escapeHtml(item.name)}</div>
            <div class="cart-row-price">₹${item.price} × ${qty} = <strong>₹${item.price * qty}</strong></div>
          </div>
          <div class="cart-row-controls">
            <button type="button" class="mini-qty-btn" data-cart-action="dec" data-id="${escapeHtml(item.id)}" aria-label="Remove one">−</button>
            <span><strong>${qty}</strong></span>
            <button type="button" class="mini-qty-btn" data-cart-action="inc" data-id="${escapeHtml(item.id)}" aria-label="Add one">+</button>
          </div>
        </div>
      `
      )
      .join("");
  }

  function openCartDrawer() {
    cartDrawer.classList.add("open");
    cartBackdrop.classList.remove("hidden");
  }

  function closeCartDrawer() {
    cartDrawer.classList.remove("open");
    cartBackdrop.classList.add("hidden");
  }

  /**
   * Submit order to Flask POST /api/orders and activate live tracker.
   */
  async function handleCheckoutSubmit(event) {
    event.preventDefault();
    checkoutError.classList.add("hidden");

    const studentName = studentNameInput.value.trim();
    const rollNumber = rollNumberInput.value.trim().toUpperCase();
    const tableOrSlot = tableSelect.value;
    const pickupSlot = pickupSlotSelect.value;

    if (!studentName || !rollNumber) {
      checkoutError.textContent = "Please enter both your name and roll number.";
      checkoutError.classList.remove("hidden");
      return;
    }

    if (cart.size === 0) {
      checkoutError.textContent = "Your tray is empty.";
      checkoutError.classList.remove("hidden");
      return;
    }

    const itemsPayload = Array.from(cart.entries()).map(([id, quantity]) => ({
      id,
      quantity,
    }));

    placeOrderBtn.disabled = true;
    placeOrderBtn.textContent = "Sending to Kitchen...";

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student_name: studentName,
          roll_number: rollNumber,
          table_or_slot: tableOrSlot,
          pickup_slot: pickupSlot,
          items: itemsPayload,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not place order.");
      }

      // Persist student info and active order ID across refreshes
      localStorage.setItem(
        STORAGE_STUDENT_KEY,
        JSON.stringify({ name: studentName, roll: rollNumber })
      );
      activeOrderId = data.order.order_id;
      localStorage.setItem(STORAGE_ORDER_KEY, activeOrderId);

      cart.clear();
      renderMenu();
      renderCart();
      closeCartDrawer();

      renderOrderTracker(data.order);
      startOrderPolling();
      showToast(`Order ${activeOrderId} sent to kitchen!`);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      checkoutError.textContent = err.message;
      checkoutError.classList.remove("hidden");
      renderCart();
    }
  }

  /**
   * Update the animated Live Order Tracker UI for the student's current order.
   */
  function renderOrderTracker(order) {
    if (!order) return;

    trackerSection.classList.remove("hidden", "state-preparing", "state-ready", "state-completed");
    step1.className = "step-node";
    step2.className = "step-node";
    step3.className = "step-node";

    trackerOrderHeading.textContent = `Order ${order.order_id} • ${order.student_name}`;
    trackerOrderMeta.textContent = `${order.table_or_slot} • ${order.pickup_slot} • ₹${order.total_amount}`;

    const itemsSummary = (order.items || [])
      .map((item) => `${item.quantity}× ${item.name}`)
      .join(", ");
    trackerItemsSummary.textContent = itemsSummary;

    const nowTime = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    trackerSyncTime.textContent = `Synced at ${nowTime} (every 3s)`;

    const status = order.status;
    trackerStatusPill.textContent = status;
    trackerStatusPill.className = "status-badge";

    if (status === "Order Received") {
      progressFill.style.width = "16%";
      step1.classList.add("active");
      trackerStatusPill.classList.add("status-received");
      trackerDismissBtn.classList.add("hidden");
    } else if (status === "Preparing in Kitchen") {
      progressFill.style.width = "54%";
      step1.classList.add("done");
      step2.classList.add("preparing");
      trackerSection.classList.add("state-preparing");
      trackerStatusPill.classList.add("status-preparing");
      trackerDismissBtn.classList.add("hidden");
    } else if (status === "Ready for Pickup") {
      progressFill.style.width = "100%";
      step1.classList.add("done");
      step2.classList.add("done");
      step3.classList.add("done");
      trackerSection.classList.add("state-ready");
      trackerStatusPill.classList.add("status-ready");
      trackerStatusPill.textContent = "Ready for Pickup!";
      trackerDismissBtn.classList.remove("hidden");
    } else {
      // Completed
      progressFill.style.width = "100%";
      step1.classList.add("done");
      step2.classList.add("done");
      step3.classList.add("done");
      trackerSection.classList.add("state-completed");
      trackerStatusPill.classList.add("status-completed");
      trackerStatusPill.textContent = "Picked Up ✓";
      trackerDismissBtn.classList.remove("hidden");
    }
  }

  /**
   * Poll GET /api/orders every 3 seconds for real-time status updates.
   */
  async function fetchActiveOrderStatus() {
    if (!activeOrderId) return;
    try {
      const res = await fetch(`/api/orders?order_id=${encodeURIComponent(activeOrderId)}`);
      if (!res.ok) return;
      const data = await res.json();
      const matched = (data.orders || [])[0];
      if (!matched) {
        // Order no longer exists on server
        clearActiveOrder();
        return;
      }
      renderOrderTracker(matched);
    } catch (_) {
      // Silent retry on next 3s tick
    }
  }

  function startOrderPolling() {
    if (pollTimer) clearInterval(pollTimer);
    if (!activeOrderId) return;
    fetchActiveOrderStatus();
    pollTimer = setInterval(fetchActiveOrderStatus, POLL_INTERVAL_MS);
  }

  function clearActiveOrder() {
    activeOrderId = null;
    localStorage.removeItem(STORAGE_ORDER_KEY);
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    trackerSection.classList.add("hidden");
  }

  // Event Listeners
  categoryPillsEl.addEventListener("click", (e) => {
    const pill = e.target.closest(".cat-pill");
    if (!pill) return;
    activeCategory = pill.dataset.category || "All";
    categoryPillsEl.querySelectorAll(".cat-pill").forEach((el) => {
      el.classList.toggle("active", el === pill);
    });
    renderMenu();
  });

  vegOnlyToggle.addEventListener("change", () => {
    vegOnly = vegOnlyToggle.checked;
    renderMenu();
  });

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    renderMenu();
  });

  menuGridEl.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const itemId = btn.dataset.id;
    const action = btn.dataset.action;
    if (action === "add" || action === "inc") {
      updateCartQuantity(itemId, 1);
    } else if (action === "dec") {
      updateCartQuantity(itemId, -1);
    }
  });

  cartItemsList.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-cart-action]");
    if (!btn) return;
    const itemId = btn.dataset.id;
    const action = btn.dataset.cartAction;
    updateCartQuantity(itemId, action === "inc" ? 1 : -1);
  });

  cartToggleBtn.addEventListener("click", openCartDrawer);
  mobileOpenCartBtn.addEventListener("click", openCartDrawer);
  cartCloseBtn.addEventListener("click", closeCartDrawer);
  cartBackdrop.addEventListener("click", closeCartDrawer);
  checkoutForm.addEventListener("submit", handleCheckoutSubmit);
  trackerDismissBtn.addEventListener("click", clearActiveOrder);

  // Boot
  initContextFromUrlAndStorage();
  loadMenu();
  renderCart();
  if (activeOrderId) {
    startOrderPolling();
  }
})();
