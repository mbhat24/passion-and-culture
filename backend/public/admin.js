(() => {
  const TOKEN_KEY = "pc_admin_token";
  const $ = (selector) => document.querySelector(selector);
  const state = {
    token: window.localStorage.getItem(TOKEN_KEY) || "",
    orders: [],
    stats: null,
    filters: { status: "all", payment: "all", search: "" }
  };

  const loginView = $("#login-view");
  const appView = $("#app-view");
  const loginForm = $("#login-form");
  const tokenInput = $("#admin-token");
  const loginError = $("#login-error");
  const ordersList = $("#orders-list");
  const ordersEmpty = $("#orders-empty");
  const ordersCount = $("#orders-count");
  const ordersUpdated = $("#orders-updated");
  const statsGrid = $("#stats-grid");
  const paymentMode = $("#payment-mode");
  const refreshBtn = $("#refresh-btn");
  const logoutBtn = $("#logout-btn");
  const applyFilters = $("#apply-filters");
  const filterStatus = $("#filter-status");
  const filterPayment = $("#filter-payment");
  const filterSearch = $("#filter-search");

  function escapeHTML(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (character) => {
      switch (character) {
        case "&": return "&amp;";
        case "<": return "&lt;";
        case ">": return "&gt;";
        case '"': return "&quot;";
        default: return "&#39;";
      }
    });
  }

  function formatINR(value) {
    return `₹${Number(value || 0).toLocaleString("en-IN")}`;
  }

  function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(date);
  }

  function titleCase(value) {
    return String(value || "").replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
  }

  function showLogin(message = "") {
    loginView.hidden = false;
    appView.hidden = true;
    logoutBtn.hidden = true;
    loginError.textContent = message;
    tokenInput.value = "";
    tokenInput.focus();
  }

  function showApp() {
    loginView.hidden = true;
    appView.hidden = false;
    logoutBtn.hidden = false;
  }

  let toastTimer;
  function toast(message) {
    const element = $("#toast");
    element.textContent = message;
    element.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => element.classList.remove("is-visible"), 2600);
  }

  async function api(path, options = {}) {
    const headers = { ...(options.headers || {}), Authorization: `Bearer ${state.token}` };
    if (options.body) headers["Content-Type"] = "application/json";
    const response = await fetch(path, { ...options, headers });
    let data = {};
    try {
      data = await response.json();
    } catch (error) {
      data = {};
    }
    if (response.status === 401) {
      window.localStorage.removeItem(TOKEN_KEY);
      state.token = "";
      showLogin("Your admin token was not accepted. Please try again.");
      const error = new Error("Unauthorized");
      error.status = 401;
      throw error;
    }
    if (!response.ok) {
      const error = new Error(data.error || `Request failed (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  async function loadHealth() {
    try {
      const response = await fetch("/api/health");
      const data = await response.json();
      const isMock = data.paymentMode === "mock";
      paymentMode.textContent = isMock ? "Mock payments · test mode" : "Razorpay · live mode";
      paymentMode.classList.toggle("mock", isMock);
    } catch (error) {
      paymentMode.textContent = "Backend status unknown";
    }
  }

  function renderStats(stats) {
    const cards = [
      ["Revenue", formatINR(stats.revenue)],
      ["Paid orders", stats.paid],
      ["Total orders", stats.total],
      ["Today", stats.todayOrders],
      ["New / to confirm", stats.newOrders],
      ["Pending payment", stats.pending]
    ];
    statsGrid.innerHTML = cards
      .map(([label, value]) => `<div class="stat-card"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`)
      .join("");
  }

  function contactLinks(order) {
    const links = [];
    if (order.customer_email) {
      links.push(`<a href="mailto:${escapeHTML(order.customer_email)}?subject=${encodeURIComponent(`Your Passion & Culture order ${order.reference}`)}">Email</a>`);
    }
    if (order.customer_phone) {
      links.push(`<a href="tel:${escapeHTML(order.customer_phone)}">Call</a>`);
      const digits = String(order.customer_phone).replace(/\D/g, "");
      const whatsapp = digits.length === 10 ? `91${digits}` : digits;
      links.push(`<a href="https://wa.me/${escapeHTML(whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>`);
    }
    return links.join("");
  }

  function orderCardHTML(order) {
    const items = (order.items || [])
      .map(
        (item) =>
          `<div class="item-line"><span>${escapeHTML(item.name)} × ${item.qty}</span><span>${formatINR(item.lineTotal)}</span></div>`
      )
      .join("");
    const statusOptions = ["new", "confirmed", "packed", "shipped", "delivered", "cancelled"]
      .map((status) => `<option value="${status}"${order.status === status ? " selected" : ""}>${titleCase(status)}</option>`)
      .join("");
    return `
      <article class="order-card" data-id="${order.id}">
        <div class="order-top">
          <div class="order-ref">
            <strong>${escapeHTML(order.reference)}</strong>
            <span class="order-date">${escapeHTML(formatDate(order.created_at))}</span>
            <span class="badge ${escapeHTML(order.payment_status)}">${escapeHTML(titleCase(order.payment_status))} · ${escapeHTML(order.payment_provider)}</span>
            <span class="badge ${escapeHTML(order.status)}">${escapeHTML(titleCase(order.status))}</span>
          </div>
          <div class="order-total">${formatINR(order.total)}</div>
        </div>
        <div class="order-body">
          <div class="order-section">
            <h3>Customer</h3>
            <p><strong>${escapeHTML(order.customer_name)}</strong></p>
            <p>${escapeHTML(order.customer_phone)}${order.customer_email ? ` · ${escapeHTML(order.customer_email)}` : ""}</p>
            <p class="muted">${escapeHTML(order.address)}, ${escapeHTML(order.city)}, ${escapeHTML(order.state)} — ${escapeHTML(order.pincode)}</p>
            ${order.notes ? `<p class="muted"><strong>Notes:</strong> ${escapeHTML(order.notes)}</p>` : ""}
            <div class="contact-links">${contactLinks(order)}</div>
          </div>
          <div class="order-section">
            <h3>Bottles</h3>
            ${items}
            <div class="item-line"><span>Shipping</span><span>${order.shipping === 0 ? "Free" : formatINR(order.shipping)}</span></div>
            ${order.razorpay_payment_id ? `<p class="muted" style="margin-top:8px">Payment ID: ${escapeHTML(order.razorpay_payment_id)}</p>` : ""}
          </div>
        </div>
        <div class="order-controls">
          <div class="field">
            <label for="status-${order.id}">Order status</label>
            <select id="status-${order.id}" data-field="status">${statusOptions}</select>
          </div>
          <div class="field">
            <label for="tracking-${order.id}">Tracking link</label>
            <input id="tracking-${order.id}" data-field="trackingUrl" type="url" placeholder="https://..." value="${escapeHTML(order.tracking_url || "")}">
          </div>
          <div class="field field-full">
            <label for="notes-${order.id}">Internal note</label>
            <textarea id="notes-${order.id}" data-field="adminNotes" placeholder="Packed on Tuesday, courier details, etc.">${escapeHTML(order.admin_notes || "")}</textarea>
          </div>
        </div>
        <div class="order-footer">
          <div class="left">
            <button class="btn btn-gold" type="button" data-action="save">Save changes</button>
            <button class="btn btn-light" type="button" data-action="timeline">Timeline</button>
          </div>
          <span class="meta">Updated ${escapeHTML(formatDate(order.updated_at))}</span>
        </div>
        <ul class="timeline" data-timeline hidden></ul>
      </article>
    `;
  }

  function renderOrders() {
    ordersCount.textContent = `(${state.orders.length})`;
    ordersUpdated.textContent = `Updated ${formatDate(new Date().toISOString())}`;
    if (!state.orders.length) {
      ordersList.innerHTML = "";
      ordersEmpty.hidden = false;
      return;
    }
    ordersEmpty.hidden = true;
    ordersList.innerHTML = state.orders.map(orderCardHTML).join("");
  }

  async function loadOrders() {
    const params = new URLSearchParams();
    if (state.filters.status !== "all") params.set("status", state.filters.status);
    if (state.filters.payment !== "all") params.set("payment", state.filters.payment);
    if (state.filters.search) params.set("search", state.filters.search);
    const data = await api(`/api/admin/orders?${params.toString()}`);
    state.orders = data.orders || [];
    state.stats = data.stats || {};
    renderStats(state.stats);
    renderOrders();
  }

  async function saveOrder(card) {
    const id = card.dataset.id;
    const status = card.querySelector('[data-field="status"]').value;
    const trackingUrl = card.querySelector('[data-field="trackingUrl"]').value.trim();
    const adminNotes = card.querySelector('[data-field="adminNotes"]').value.trim();
    const button = card.querySelector('[data-action="save"]');
    button.disabled = true;
    button.textContent = "Saving...";
    try {
      await api(`/api/admin/orders/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, trackingUrl, adminNotes })
      });
      toast("Order updated");
      await loadOrders();
    } catch (error) {
      toast(error.message || "Could not save order");
      button.disabled = false;
      button.textContent = "Save changes";
    }
  }

  async function toggleTimeline(card) {
    const id = card.dataset.id;
    const timeline = card.querySelector("[data-timeline]");
    if (!timeline.hidden) {
      timeline.hidden = true;
      return;
    }
    timeline.hidden = false;
    timeline.innerHTML = "<li>Loading timeline...</li>";
    try {
      const data = await api(`/api/admin/orders/${id}`);
      timeline.innerHTML = (data.events || [])
        .map(
          (event) =>
            `<li><time>${escapeHTML(formatDate(event.created_at))}</time><span>${escapeHTML(event.message)}</span></li>`
        )
        .join("");
    } catch (error) {
      timeline.innerHTML = `<li>${escapeHTML(error.message || "Could not load timeline")}</li>`;
    }
  }

  async function boot() {
    if (!state.token) {
      showLogin();
      return;
    }
    try {
      showApp();
      await Promise.all([loadHealth(), loadOrders()]);
    } catch (error) {
      if (error.status !== 401) {
        showApp();
        toast(error.message || "Could not load orders");
      }
    }
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const token = tokenInput.value.trim();
    if (!token) return;
    state.token = token;
    window.localStorage.setItem(TOKEN_KEY, token);
    loginError.textContent = "";
    try {
      await loadOrders();
      showApp();
      loadHealth();
    } catch (error) {
      if (error.status !== 401) {
        loginError.textContent = error.message || "Could not connect to the backend.";
      }
    }
  });

  logoutBtn.addEventListener("click", () => {
    window.localStorage.removeItem(TOKEN_KEY);
    state.token = "";
    showLogin();
  });

  refreshBtn.addEventListener("click", async () => {
    try {
      await loadOrders();
      toast("Orders refreshed");
    } catch (error) {
      toast(error.message || "Could not refresh");
    }
  });

  applyFilters.addEventListener("click", async () => {
    state.filters = {
      status: filterStatus.value,
      payment: filterPayment.value,
      search: filterSearch.value.trim()
    };
    try {
      await loadOrders();
    } catch (error) {
      toast(error.message || "Could not filter orders");
    }
  });

  filterSearch.addEventListener("keydown", (event) => {
    if (event.key === "Enter") applyFilters.click();
  });

  ordersList.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const card = button.closest(".order-card");
    if (!card) return;
    if (button.dataset.action === "save") saveOrder(card);
    if (button.dataset.action === "timeline") toggleTimeline(card);
  });

  boot();
})();
