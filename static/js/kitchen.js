/**
 * CampusBite — Kitchen Staff Live Dashboard Script
 * ------------------------------------------------
 * Polls GET /api/orders every 3 seconds, renders color-coded order tickets
 * on the dark command board, highlights newly arrived orders, and dispatches
 * one-click status updates via PATCH /api/orders/<order_id>.
 */

(function () {
  "use strict";

  const POLL_INTERVAL_MS = 3000;

  let allOrders = [];
  let activeFilter = "active"; // "active" | "completed" | "all"
  let knownOrderIds = new Set();
  let isFirstFetch = true;
  const newlyArrivedIds = new Set();

  // DOM References
  const kpiActive = document.getElementById("kpi-active");
  const kpiCompleted = document.getElementById("kpi-completed");
  const kpiRevenue = document.getElementById("kpi-revenue");

  const tabCountActive = document.getElementById("tab-count-active");
  const tabCountCompleted = document.getElementById("tab-count-completed");
  const tabCountAll = document.getElementById("tab-count-all");

  const ordersBoard = document.getElementById("orders-board");
  const kitchenClock = document.getElementById("kitchen-clock");
  const kitchenSyncText = document.getElementById("kitchen-sync-text");
  const refreshBtn = document.getElementById("kitchen-refresh-btn");
  const tabsContainer = document.querySelector(".kitchen-tabs");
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
    }, 3000);
  }

  function formatElapsed(isoString) {
    const createdMs = Date.parse(isoString);
    if (Number.isNaN(createdMs)) return "just now";
    const diffSec = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));

    if (diffSec < 60) return `${diffSec}s ago`;
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    if (mins < 60) return `${mins}m ${secs}s ago`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m ago`;
  }

  function updateClock() {
    kitchenClock.textContent = new Date().toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    // Update elapsed time labels smoothly without full DOM rebuild
    document.querySelectorAll("[data-created-at]").forEach((el) => {
      el.textContent = formatElapsed(el.dataset.createdAt);
    });
  }

  function getStatusMeta(status) {
    switch (status) {
      case "Order Received":
        return {
          cardClass: "ticket-received",
          pillClass: "pill-received",
          nextStatus: "Preparing in Kitchen",
          btnLabel: "Accept & Cook",
          btnClass: "btn-cook",
          isNew: true,
        };
      case "Preparing in Kitchen":
        return {
          cardClass: "ticket-preparing",
          pillClass: "pill-preparing",
          nextStatus: "Ready for Pickup",
          btnLabel: "Mark Ready",
          btnClass: "btn-ready",
          isNew: false,
        };
      case "Ready for Pickup":
        return {
          cardClass: "ticket-ready",
          pillClass: "pill-ready",
          nextStatus: "Completed",
          btnLabel: "Complete / Picked Up",
          btnClass: "btn-complete",
          isNew: false,
        };
      default:
        return {
          cardClass: "ticket-completed",
          pillClass: "pill-completed",
          nextStatus: null,
          btnLabel: "Picked Up ✓",
          btnClass: "",
          isNew: false,
        };
    }
  }

  function getFilteredOrders() {
    if (activeFilter === "active") {
      return allOrders.filter((o) => o.status !== "Completed");
    }
    if (activeFilter === "completed") {
      return allOrders.filter((o) => o.status === "Completed");
    }
    return allOrders;
  }

  function renderSummary(summary) {
    const activeCount = summary?.active_orders ?? allOrders.filter((o) => o.status !== "Completed").length;
    const completedCount = summary?.completed_orders ?? allOrders.filter((o) => o.status === "Completed").length;
    const totalRevenue = summary?.total_revenue ?? allOrders.reduce((acc, o) => acc + (o.total_amount || 0), 0);

    kpiActive.textContent = String(activeCount);
    kpiCompleted.textContent = String(completedCount);
    kpiRevenue.textContent = `₹${totalRevenue}`;

    tabCountActive.textContent = String(activeCount);
    tabCountCompleted.textContent = String(completedCount);
    tabCountAll.textContent = String(allOrders.length);
  }

  function renderOrdersBoard() {
    const visibleOrders = getFilteredOrders();

    if (visibleOrders.length === 0) {
      const emptyMsg =
        activeFilter === "active"
          ? "No active orders in the queue right now. New student orders appear automatically every 3 seconds."
          : "No orders to show in this view yet.";
      ordersBoard.innerHTML = `<div class="kitchen-empty">${emptyMsg}</div>`;
      return;
    }

    ordersBoard.innerHTML = visibleOrders
      .map((order) => {
        const meta = getStatusMeta(order.status);
        const pulseClass = newlyArrivedIds.has(order.order_id) ? "ticket-new-pulse" : "";
        const newTag = meta.isNew ? `<span class="new-badge">NEW</span>` : "";

        const itemsHtml = (order.items || [])
          .map(
            (item) => `
            <li>
              <span>
                <span class="ticket-item-qty">${item.quantity}×</span>
                ${escapeHtml(item.emoji || "")} ${escapeHtml(item.name)}
              </span>
              <span>₹${item.price * item.quantity}</span>
            </li>
          `
          )
          .join("");

        const actionControl = meta.nextStatus
          ? `<button
               type="button"
               class="btn ${meta.btnClass}"
               data-order-id="${escapeHtml(order.order_id)}"
               data-next-status="${escapeHtml(meta.nextStatus)}"
             >
               ${meta.btnLabel}
             </button>`
          : `<span class="ticket-status-pill pill-completed">Picked Up ✓</span>`;

        return `
          <article class="ticket-card ${meta.cardClass} ${pulseClass}">
            <div class="ticket-header">
              <div>
                <div class="ticket-id-row">
                  <span class="ticket-id">${escapeHtml(order.order_id)}</span>
                  ${newTag}
                </div>
                <span class="ticket-elapsed" data-created-at="${escapeHtml(order.created_at)}">
                  ${formatElapsed(order.created_at)}
                </span>
              </div>
              <span class="ticket-status-pill ${meta.pillClass}">${escapeHtml(order.status)}</span>
            </div>

            <div class="ticket-student-bar">
              <div>
                <div class="ticket-student-name">${escapeHtml(order.student_name)}</div>
                <div class="ticket-roll">Roll: ${escapeHtml(order.roll_number)}</div>
              </div>
              <span class="ticket-slot-tag">${escapeHtml(order.table_or_slot)} • ${escapeHtml(order.pickup_slot)}</span>
            </div>

            <ul class="ticket-items">
              ${itemsHtml}
            </ul>

            <div class="ticket-footer">
              <span class="ticket-total">Total: ₹${order.total_amount}</span>
              ${actionControl}
            </div>
          </article>
        `;
      })
      .join("");
  }

  /**
   * Fetch all orders from Flask GET /api/orders.
   */
  async function fetchOrders() {
    try {
      const res = await fetch("/api/orders");
      if (!res.ok) throw new Error("Failed to fetch orders");
      const data = await res.json();
      const incomingOrders = data.orders || [];

      if (!isFirstFetch) {
        incomingOrders.forEach((order) => {
          if (!knownOrderIds.has(order.order_id)) {
            newlyArrivedIds.add(order.order_id);
            showToast(`New order ${order.order_id} from ${order.student_name}!`);
            setTimeout(() => newlyArrivedIds.delete(order.order_id), 4500);
          }
        });
      }

      knownOrderIds = new Set(incomingOrders.map((o) => o.order_id));
      isFirstFetch = false;
      allOrders = incomingOrders;

      renderSummary(data.summary);
      renderOrdersBoard();

      const timeStr = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      kitchenSyncText.textContent = `LIVE • Synced ${timeStr}`;
    } catch (_) {
      kitchenSyncText.textContent = "Reconnecting...";
    }
  }

  /**
   * Send one-click status update via PATCH /api/orders/<order_id>.
   */
  async function updateOrderStatus(orderId, nextStatus, btnEl) {
    if (btnEl) btnEl.disabled = true;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Update failed");

      showToast(`${orderId} → ${nextStatus}`);
      await fetchOrders();
    } catch (err) {
      showToast(err.message || "Could not update order");
      if (btnEl) btnEl.disabled = false;
    }
  }

  // Event Listeners
  tabsContainer.addEventListener("click", (e) => {
    const tab = e.target.closest(".k-tab");
    if (!tab) return;
    activeFilter = tab.dataset.filter || "active";
    tabsContainer.querySelectorAll(".k-tab").forEach((el) => {
      el.classList.toggle("active", el === tab);
    });
    renderOrdersBoard();
  });

  ordersBoard.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-order-id]");
    if (!btn) return;
    const orderId = btn.dataset.orderId;
    const nextStatus = btn.dataset.nextStatus;
    if (orderId && nextStatus) {
      updateOrderStatus(orderId, nextStatus, btn);
    }
  });

  refreshBtn.addEventListener("click", fetchOrders);

  // Boot
  updateClock();
  setInterval(updateClock, 1000);
  fetchOrders();
  setInterval(fetchOrders, POLL_INTERVAL_MS);
})();
