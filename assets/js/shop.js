(() => {
  const config = window.PASSION_CULTURE || {};
  const apiBase = String(config.apiBaseUrl || "").replace(/\/$/, "");
  const products = Array.isArray(window.PASSION_PRODUCTS) ? window.PASSION_PRODUCTS : [];
  const productMap = new Map(products.map((product) => [product.id, product]));
  const storageKey = "passion-culture-cart-v1";
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

  const productGrid = document.getElementById("product-grid");
  if (!productGrid) return;

  const shopStatus = document.getElementById("shop-status");
  const searchInput = document.getElementById("product-search");
  const sortSelect = document.getElementById("sort-select");
  const filterPills = Array.from(document.querySelectorAll(".pill[data-filter]"));
  const bagDrawer = document.getElementById("bag-drawer");
  const bagOverlay = document.getElementById("overlay");
  const bagItems = document.getElementById("bag-items");
  const bagFooter = document.getElementById("bag-footer");
  const bagTitle = document.getElementById("bag-title");
  const bagOpenButton = document.getElementById("bag-open");
  const bagCloseButton = document.getElementById("bag-close");
  const bagCount = document.getElementById("bag-count");
  const bagSubtotal = document.getElementById("bag-subtotal");
  const bagShipping = document.getElementById("bag-shipping");
  const bagTotal = document.getElementById("bag-total");
  const shippingMessage = document.getElementById("shipping-message");
  const shippingFill = document.getElementById("shipping-fill");
  const checkoutButton = document.getElementById("checkout-btn");
  const quickView = document.getElementById("quick-view");
  const quickViewContent = document.getElementById("quick-view-content");
  const checkoutModal = document.getElementById("checkout-modal");
  const checkoutForm = document.getElementById("checkout-form");
  const orderLines = document.getElementById("order-lines");
  const orderSubtotal = document.getElementById("order-subtotal");
  const orderShipping = document.getElementById("order-shipping");
  const orderTotal = document.getElementById("order-total");
  const orderOptions = document.getElementById("order-options");
  const orderMessage = document.getElementById("order-message");
  const orderChannelNote = document.getElementById("order-channel-note");
  const sendWhatsapp = document.getElementById("send-whatsapp");
  const sendEmail = document.getElementById("send-email");
  const copyOrderButton = document.getElementById("copy-order");
  const payOnlineButton = document.getElementById("pay-online");
  const paymentNote = document.getElementById("payment-note");
  const paymentSuccess = document.getElementById("payment-success");
  const paymentSuccessRef = document.getElementById("payment-success-ref");
  const continueShoppingButton = document.getElementById("continue-shopping");
  const stylingForm = document.getElementById("styling-form");
  const stylingStatus = document.getElementById("styling-status");

  const state = {
    category: "All",
    search: "",
    sort: "featured",
    cart: loadStored(storageKey, [])
  };

  state.cart = state.cart
    .filter((item) => item && productMap.has(item.id) && Number(item.qty) > 0)
    .map((item) => ({ id: item.id, qty: Math.min(99, Math.max(1, Math.floor(Number(item.qty)))) }));

  let lastOrderMessage = "";
  let currentOrderData = null;
  let onlinePaymentBusy = false;
  const layerFocus = new Map();

  function loadStored(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function saveStored(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // The bag still works for this session if storage is unavailable.
    }
  }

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
    return currency.format(Number(value) || 0).replace(/\u00a0/g, " ");
  }

  function getCartItems() {
    return state.cart
      .map((item) => {
        const product = productMap.get(item.id);
        return product ? { ...product, qty: item.qty } : null;
      })
      .filter(Boolean);
  }

  function cartCount() {
    return state.cart.reduce((sum, item) => sum + item.qty, 0);
  }

  function cartSubtotal() {
    return getCartItems().reduce((sum, item) => sum + item.price * item.qty, 0);
  }

  function shippingFor(subtotal) {
    if (subtotal <= 0) return 0;
    return subtotal >= Number(config.freeShippingThreshold || 999) ? 0 : Number(config.flatShippingRate || 79);
  }

  function saveCart() {
    saveStored(storageKey, state.cart);
  }

  function updateCartBadge() {
    const count = cartCount();
    if (!bagCount) return;
    bagCount.textContent = String(count);
    bagCount.hidden = count === 0;
  }

  function updatePills() {
    filterPills.forEach((pill) => {
      const active = pill.dataset.filter === state.category;
      pill.classList.toggle("is-active", active);
      pill.setAttribute("aria-pressed", String(active));
    });
  }

  function productCardHTML(product) {
    return `
      <article class="product-card" data-product-id="${escapeHTML(product.id)}">
        <div class="product-media">
          <img src="${escapeHTML(product.image)}" width="720" height="900" alt="${escapeHTML(product.alt)}" loading="lazy" decoding="async">
          ${product.badge ? `<span class="product-badge">${escapeHTML(product.badge)}</span>` : ""}
          <button class="quick-view-btn" type="button" data-action="quick-view" data-id="${escapeHTML(product.id)}">Quick view</button>
        </div>
        <div class="product-info">
          <span class="product-cat">${escapeHTML(product.category)} · ${escapeHTML(product.size)}</span>
          <h3 class="product-name">${escapeHTML(product.name)}</h3>
          <p class="product-meta">${escapeHTML(product.flavor)}</p>
          <div class="product-price-row">
            <div class="price-group">
              <span class="price">${formatINR(product.price)}</span>
              ${product.mrp ? `<span class="mrp">${formatINR(product.mrp)}</span>` : ""}
            </div>
            <button class="add-btn" type="button" data-action="add" data-id="${escapeHTML(product.id)}">Add to bag</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderProducts() {
    const query = state.search;
    let filtered = products.filter((product) => {
      const matchesCategory = state.category === "All" || product.category === state.category;
      if (!matchesCategory) return false;
      if (!query) return true;
      const haystack = [
        product.name,
        product.category,
        product.size,
        product.flavor,
        product.tasting,
        product.description,
        product.ingredients,
        product.badge
      ].join(" ").toLowerCase();
      return haystack.includes(query);
    });

    const originalIndex = new Map(products.map((product, index) => [product.id, index]));
    if (state.sort === "price-asc") {
      filtered = filtered.slice().sort((a, b) => a.price - b.price);
    } else if (state.sort === "price-desc") {
      filtered = filtered.slice().sort((a, b) => b.price - a.price);
    } else if (state.sort === "name-asc") {
      filtered = filtered.slice().sort((a, b) => a.name.localeCompare(b.name));
    } else {
      filtered = filtered.slice().sort((a, b) => originalIndex.get(a.id) - originalIndex.get(b.id));
    }

    if (!filtered.length) {
      const heading = state.search ? "No brews match that search" : "Nothing brewing here yet";
      const message = state.search
        ? "Try a different fruit, flavour or pack, or browse the full range."
        : "Try a different category, or browse the full range.";
      productGrid.innerHTML = `
        <div class="empty-state">
          <h3>${heading}</h3>
          <p>${message}</p>
          <button class="btn btn-plum" type="button" data-action="reset-filters">Browse all brews</button>
        </div>
      `;
    } else {
      productGrid.innerHTML = filtered.map(productCardHTML).join("");
    }

    if (shopStatus) {
      const count = filtered.length;
      let label = `Showing ${count} ${count === 1 ? "brew" : "brews"}`;
      if (state.category !== "All") label += ` in ${state.category === "Bottle" ? "Bottles" : "Packs"}`;
      if (state.search) label += ` for “${state.search}”`;
      shopStatus.textContent = label;
    }
  }

  function resetFilters() {
    state.category = "All";
    state.search = "";
    state.sort = "featured";
    if (searchInput) searchInput.value = "";
    if (sortSelect) sortSelect.value = "featured";
    updatePills();
    renderProducts();
  }

  function setCategory(category) {
    const valid = ["All", "Bottle", "Pack"];
    state.category = valid.includes(category) ? category : "All";
    updatePills();
    renderProducts();
  }

  function addToCart(id, quantity = 1) {
    const product = productMap.get(id);
    if (!product) return;
    const existing = state.cart.find((item) => item.id === id);
    if (existing) {
      existing.qty = Math.min(99, existing.qty + quantity);
    } else {
      state.cart.push({ id, qty: quantity });
    }
    saveCart();
    renderCart();
    if (window.showToast) window.showToast(`${product.name} added to your bag`);
  }

  function updateCartQty(id, delta) {
    const item = state.cart.find((entry) => entry.id === id);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) {
      state.cart = state.cart.filter((entry) => entry.id !== id);
    }
    saveCart();
    renderCart();
  }

  function removeFromCart(id) {
    const product = productMap.get(id);
    state.cart = state.cart.filter((entry) => entry.id !== id);
    saveCart();
    renderCart();
    if (product && window.showToast) window.showToast(`${product.name} removed from your bag`);
  }

  function renderCart() {
    const items = getCartItems();
    const count = cartCount();
    const subtotal = cartSubtotal();
    const shipping = shippingFor(subtotal);
    const total = subtotal + shipping;

    updateCartBadge();

    if (!bagItems) return;

    if (!items.length) {
      bagTitle.textContent = "Your bag";
      bagItems.innerHTML = `
        <div class="cart-empty">
          <img class="empty-mark" src="assets/images/logo-mark.svg" width="66" height="66" alt="">
          <h3>Your bag is thirsty</h3>
          <p>Explore the brews and add a bottle or a box. We'll keep it here while you browse.</p>
          <button class="btn btn-gold" type="button" data-cart-action="browse">Explore the brews</button>
        </div>
      `;
      if (bagFooter) bagFooter.hidden = true;
      return;
    }

    bagTitle.textContent = `Your bag (${count})`;
    bagItems.innerHTML = items.map((item) => `
      <article class="cart-item">
        <img class="cart-item-img" src="${escapeHTML(item.image)}" width="78" height="98" alt="${escapeHTML(item.alt)}">
        <div>
          <h3>${escapeHTML(item.name)}</h3>
          <p class="item-meta">${escapeHTML(item.category)} · ${escapeHTML(item.size)}</p>
          <span class="item-price">${formatINR(item.price * item.qty)}</span>
          <div class="item-actions">
            <div class="qty" role="group" aria-label="Quantity for ${escapeHTML(item.name)}">
              <button type="button" data-cart-action="decrease" data-id="${escapeHTML(item.id)}" aria-label="Decrease quantity of ${escapeHTML(item.name)}">−</button>
              <span>${item.qty}</span>
              <button type="button" data-cart-action="increase" data-id="${escapeHTML(item.id)}" aria-label="Increase quantity of ${escapeHTML(item.name)}">+</button>
            </div>
            <button class="remove-btn" type="button" data-cart-action="remove" data-id="${escapeHTML(item.id)}">Remove</button>
          </div>
        </div>
      </article>
    `).join("");

    if (bagFooter) bagFooter.hidden = false;
    if (bagSubtotal) bagSubtotal.textContent = formatINR(subtotal);
    if (bagShipping) {
      bagShipping.textContent = shipping === 0 ? "Free" : formatINR(shipping);
      bagShipping.classList.toggle("free", shipping === 0);
    }
    if (bagTotal) bagTotal.textContent = formatINR(total);

    const threshold = Number(config.freeShippingThreshold || 999);
    if (shippingMessage && shippingFill) {
      if (subtotal >= threshold) {
        shippingMessage.textContent = "You've unlocked free Karnataka shipping.";
        shippingFill.style.width = "100%";
      } else {
        shippingMessage.textContent = `Add ${formatINR(threshold - subtotal)} more for free Karnataka shipping.`;
        shippingFill.style.width = `${Math.min(100, (subtotal / threshold) * 100)}%`;
      }
    }
  }

  function getFocusable(container) {
    return Array.from(container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter((element) => !element.hidden && element.getClientRects().length > 0);
  }

  function lockBody() {
    document.body.classList.add("is-locked");
  }

  function maybeUnlockBody() {
    if (!document.querySelector(".modal.is-open, .drawer.is-open")) {
      document.body.classList.remove("is-locked");
    }
  }

  function openBag() {
    if (!bagDrawer) return;
    renderCart();
    layerFocus.set("bag-drawer", document.activeElement);
    if (bagOverlay) bagOverlay.classList.add("is-open");
    bagDrawer.classList.add("is-open");
    bagDrawer.inert = false;
    lockBody();
    window.setTimeout(() => {
      if (bagCloseButton) bagCloseButton.focus();
    }, 120);
  }

  function closeBag(options = {}) {
    if (!bagDrawer) return;
    if (bagOverlay) bagOverlay.classList.remove("is-open");
    bagDrawer.classList.remove("is-open");
    bagDrawer.inert = true;
    maybeUnlockBody();
    if (options.restoreFocus !== false) {
      const previous = layerFocus.get("bag-drawer");
      layerFocus.delete("bag-drawer");
      if (previous && typeof previous.focus === "function") previous.focus();
    }
  }

  function openModal(modal, focusTarget) {
    if (!modal) return;
    layerFocus.set(modal.id, document.activeElement);
    modal.classList.add("is-open");
    modal.inert = false;
    lockBody();
    window.setTimeout(() => {
      const target = focusTarget && typeof focusTarget.focus === "function" ? focusTarget : getFocusable(modal)[0];
      if (target) target.focus();
    }, 120);
  }

  function closeModal(modal, options = {}) {
    if (!modal) return;
    modal.classList.remove("is-open");
    modal.inert = true;
    maybeUnlockBody();
    if (options.restoreFocus !== false) {
      const previous = layerFocus.get(modal.id);
      layerFocus.delete(modal.id);
      if (previous && typeof previous.focus === "function") previous.focus();
    }
  }

  function quickViewHTML(product) {
    return `
      <div class="quick-view-media">
        <img src="${escapeHTML(product.image)}" width="720" height="900" alt="${escapeHTML(product.alt)}">
      </div>
      <div class="quick-view-copy">
        <span class="product-cat">${escapeHTML(product.category)}${product.badge ? ` · ${escapeHTML(product.badge)}` : ""}</span>
        <h2 class="product-name">${escapeHTML(product.name)}</h2>
        <p class="product-meta">${escapeHTML(product.size)} · ${escapeHTML(product.flavor)}</p>
        <div class="price-row">
          <span class="price">${formatINR(product.price)}</span>
          ${product.mrp ? `<span class="mrp">${formatINR(product.mrp)}</span>` : ""}
        </div>
        <p class="product-desc">${escapeHTML(product.description)}</p>
        <div class="detail-grid">
          <div><strong>Size</strong>${escapeHTML(product.size)}</div>
          <div><strong>Tasting notes</strong>${escapeHTML(product.tasting)}</div>
          <div><strong>Serve</strong>${escapeHTML(product.serving)}</div>
          <div><strong>Storage</strong>${escapeHTML(product.storage)}</div>
        </div>
        <ul class="detail-list">
          <li>${escapeHTML(product.ingredients)}</li>
          ${(product.details || []).map((detail) => `<li>${escapeHTML(detail)}</li>`).join("")}
        </ul>
        <div class="modal-actions">
          <button class="btn btn-gold" type="button" data-quick-action="add" data-id="${escapeHTML(product.id)}">Add to bag</button>
          <button class="btn btn-outline" type="button" data-quick-action="buy" data-id="${escapeHTML(product.id)}">Buy now</button>
        </div>
      </div>
    `;
  }

  function openQuickView(id) {
    const product = productMap.get(id);
    if (!product || !quickView || !quickViewContent) return;
    closeBag({ restoreFocus: false });
    quickViewContent.innerHTML = quickViewHTML(product);
    openModal(quickView, quickView.querySelector(".modal-close"));
  }

  function resetOrderOptions() {
    if (orderOptions) orderOptions.classList.remove("is-visible");
    if (orderMessage) {
      orderMessage.classList.remove("is-visible");
      orderMessage.textContent = "";
    }
    if (orderChannelNote) orderChannelNote.textContent = "";
    if (sendWhatsapp) sendWhatsapp.hidden = true;
    if (sendEmail) sendEmail.className = "btn btn-gold btn-block";
    if (payOnlineButton) {
      payOnlineButton.hidden = true;
      payOnlineButton.disabled = false;
      payOnlineButton.textContent = "Pay securely online";
    }
    if (paymentNote) paymentNote.hidden = true;
    if (paymentSuccess) paymentSuccess.hidden = true;
    currentOrderData = null;
    onlinePaymentBusy = false;
    lastOrderMessage = "";
  }

  function renderCheckoutSummary() {
    const items = getCartItems();
    const subtotal = cartSubtotal();
    const shipping = shippingFor(subtotal);
    const total = subtotal + shipping;

    if (orderLines) {
      orderLines.innerHTML = items.map((item) => `
        <div class="order-line">
          <span><strong>${escapeHTML(item.name)}</strong> × ${item.qty}</span>
          <span>${formatINR(item.price * item.qty)}</span>
        </div>
      `).join("");
    }
    if (orderSubtotal) orderSubtotal.textContent = formatINR(subtotal);
    if (orderShipping) {
      orderShipping.textContent = shipping === 0 ? "Free" : formatINR(shipping);
      orderShipping.classList.toggle("free", shipping === 0);
    }
    if (orderTotal) orderTotal.textContent = formatINR(total);
  }

  function openCheckout() {
    if (!checkoutModal || !checkoutForm) return;
    if (!getCartItems().length) {
      if (window.showToast) window.showToast("Your bag is empty");
      return;
    }
    closeBag({ restoreFocus: false });
    closeModal(quickView, { restoreFocus: false });
    resetOrderOptions();
    renderCheckoutSummary();
    const nameInput = document.getElementById("order-name");
    const target = nameInput && !nameInput.value.trim() ? nameInput : checkoutModal.querySelector(".modal-close");
    openModal(checkoutModal, target);
  }

  function setFieldError(input, message) {
    if (!input) return;
    const field = input.closest(".field");
    if (!field) return;
    const error = field.querySelector(".field-error");
    field.classList.toggle("has-error", Boolean(message));
    input.setAttribute("aria-invalid", message ? "true" : "false");
    if (!error) return;
    if (message) {
      if (!error.id) error.id = `${input.id || "field"}-error`;
      error.textContent = message;
      error.hidden = false;
      input.setAttribute("aria-describedby", error.id);
    } else {
      error.textContent = "";
      error.hidden = true;
      input.removeAttribute("aria-describedby");
    }
  }

  function validateCheckoutForm() {
    const name = document.getElementById("order-name");
    const phone = document.getElementById("order-phone");
    const email = document.getElementById("order-email");
    const pincode = document.getElementById("order-pincode");
    const city = document.getElementById("order-city");
    const stateInput = document.getElementById("order-state");
    const address = document.getElementById("order-address");

    let valid = true;
    const check = (input, message) => {
      setFieldError(input, message);
      if (message) valid = false;
    };

    check(name, name.value.trim().length < 2 ? "Please enter your full name." : "");
    const phoneDigits = phone.value.replace(/\D/g, "");
    check(phone, phoneDigits.length < 10 || phoneDigits.length > 15 ? "Please enter a valid phone number." : "");
    check(email, email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) ? "Please enter a valid email address." : "");
    check(pincode, /^\d{6}$/.test(pincode.value.trim()) ? "" : "Please enter a 6-digit PIN code.");
    check(city, city.value.trim().length < 2 ? "Please enter your city or town." : "");
    check(stateInput, stateInput.value.trim().length < 2 ? "Please enter your state." : "");
    check(address, address.value.trim().length < 8 ? "Please enter your full delivery address." : "");

    return valid;
  }

  function getCheckoutData() {
    const value = (id) => {
      const field = document.getElementById(id);
      return field ? field.value.trim() : "";
    };
    return {
      name: value("order-name"),
      phone: value("order-phone"),
      email: value("order-email"),
      pincode: value("order-pincode"),
      city: value("order-city"),
      state: value("order-state"),
      address: value("order-address"),
      notes: value("order-notes")
    };
  }

  function buildOrderMessage(data) {
    const items = getCartItems();
    const subtotal = cartSubtotal();
    const shipping = shippingFor(subtotal);
    const total = subtotal + shipping;
    const reference = `PC-${Date.now().toString(36).toUpperCase().slice(-6)}`;

    return {
      reference,
      text: [
        `New order request — ${config.brandName || "Passion & Culture"}`,
        `Order reference: ${reference}`,
        "",
        "Items:",
        ...items.map((item) => `• ${item.name} × ${item.qty} — ${formatINR(item.price * item.qty)}`),
        "",
        `Subtotal: ${formatINR(subtotal)}`,
        `Shipping: ${shipping === 0 ? "Free" : formatINR(shipping)}`,
        `Total: ${formatINR(total)}`,
        "",
        "Customer:",
        `Name: ${data.name}`,
        `Phone: ${data.phone}`,
        `Email: ${data.email || "Not provided"}`,
        `Address: ${data.address}, ${data.city}, ${data.state} — ${data.pincode}`,
        `Notes: ${data.notes || "None"}`,
        "",
        "Please confirm availability and share payment details. Thank you!"
      ].join("\n")
    };
  }

  function showOrderOptions(order, data) {
    lastOrderMessage = order.text;
    currentOrderData = data || null;
    onlinePaymentBusy = false;
    if (paymentSuccess) paymentSuccess.hidden = true;
    if (orderMessage) {
      orderMessage.textContent = order.text;
      orderMessage.classList.add("is-visible");
    }
    if (orderOptions) orderOptions.classList.add("is-visible");
    if (payOnlineButton) {
      payOnlineButton.hidden = !apiBase;
      payOnlineButton.disabled = false;
      payOnlineButton.textContent = "Pay securely online";
    }
    if (paymentNote) paymentNote.hidden = !apiBase;

    const subject = encodeURIComponent(`New order request ${order.reference} — ${config.brandName || "Passion & Culture"}`);
    const body = encodeURIComponent(order.text);
    const email = config.email || "";
    if (sendEmail) {
      sendEmail.href = `mailto:${email}?subject=${subject}&body=${body}`;
    }

    const whatsapp = String(config.whatsappNumber || "").replace(/\D/g, "");
    if (sendWhatsapp) {
      if (whatsapp) {
        sendWhatsapp.hidden = false;
        sendWhatsapp.href = `https://wa.me/${whatsapp}?text=${encodeURIComponent(order.text)}`;
      } else {
        sendWhatsapp.hidden = true;
      }
    }

    if (apiBase) {
      if (sendEmail) sendEmail.className = "btn btn-outline btn-block";
      if (sendWhatsapp && !sendWhatsapp.hidden) sendWhatsapp.className = "btn btn-outline btn-block";
      if (orderChannelNote) orderChannelNote.textContent = "Pay securely online with UPI, cards or netbanking. Prefer to talk first? Send your order by email or WhatsApp and we'll confirm personally.";
    } else if (whatsapp) {
      if (sendWhatsapp) sendWhatsapp.className = "btn btn-gold btn-block";
      if (sendEmail) sendEmail.className = "btn btn-outline btn-block";
      if (orderChannelNote) orderChannelNote.textContent = "We'll reply on WhatsApp or email to confirm availability and share payment details.";
    } else {
      if (sendEmail) sendEmail.className = "btn btn-gold btn-block";
      if (orderChannelNote) orderChannelNote.textContent = "Email is our current ordering channel. You can also copy the details and send them to us directly.";
    }

    window.setTimeout(() => {
      const primary = apiBase && payOnlineButton ? payOnlineButton : (sendWhatsapp && !sendWhatsapp.hidden ? sendWhatsapp : sendEmail);
      if (primary) primary.focus();
    }, 80);
  }

  function resetPaymentButton() {
    onlinePaymentBusy = false;
    if (payOnlineButton) {
      payOnlineButton.disabled = false;
      payOnlineButton.textContent = "Pay securely online";
    }
  }

  function showPaymentSuccess(order) {
    onlinePaymentBusy = false;
    state.cart = [];
    saveCart();
    renderCart();
    if (orderOptions) orderOptions.classList.remove("is-visible");
    if (orderMessage) orderMessage.classList.remove("is-visible");
    if (paymentSuccess) paymentSuccess.hidden = false;
    if (paymentSuccessRef) paymentSuccessRef.textContent = order.reference;
    if (window.showToast) window.showToast(`Payment received — order ${order.reference} confirmed`);
    if (continueShoppingButton) continueShoppingButton.focus();
  }

  function loadRazorpayScript() {
    return new Promise((resolve, reject) => {
      if (window.Razorpay) return resolve();
      const existing = document.querySelector('script[data-razorpay-checkout="true"]');
      if (existing) {
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", () => reject(new Error("Could not load Razorpay checkout.")), { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = "https://checkout.razorpay.com/v1/checkout.js";
      script.async = true;
      script.dataset.razorpayCheckout = "true";
      script.addEventListener("load", resolve, { once: true });
      script.addEventListener("error", () => reject(new Error("Could not load Razorpay checkout.")), { once: true });
      document.head.appendChild(script);
    });
  }

  async function verifyRazorpayPayment(reference, response) {
    const verifyResponse = await fetch(`${apiBase}/api/payments/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        reference,
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature
      })
    });
    const data = await verifyResponse.json().catch(() => ({}));
    if (!verifyResponse.ok) throw new Error(data.error || "We could not verify your payment.");
    showPaymentSuccess(data.order);
  }

  async function completeMockPayment(reference) {
    const response = await fetch(`${apiBase}/api/payments/mock-complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Test payment could not be completed.");
    showPaymentSuccess(data.order);
  }

  async function openRazorpayCheckout(data) {
    await loadRazorpayScript();
    if (!window.Razorpay) throw new Error("Razorpay checkout is unavailable.");
    const payment = data.payment;
    const razorpay = new window.Razorpay({
      key: payment.keyId,
      amount: payment.amount,
      currency: payment.currency,
      name: payment.name,
      description: payment.description,
      order_id: payment.razorpayOrderId,
      prefill: payment.prefill,
      notes: payment.notes,
      theme: payment.theme,
      handler: async (response) => {
        try {
          await verifyRazorpayPayment(data.order.reference, response);
        } catch (error) {
          resetPaymentButton();
          if (orderChannelNote) orderChannelNote.textContent = `${error.message || "We could not verify your payment."} Please email us with order ${data.order.reference}.`;
          if (window.showToast) window.showToast(error.message || "Payment verification failed.");
        }
      },
      modal: {
        ondismiss: () => {
          resetPaymentButton();
          if (window.showToast) window.showToast("Payment cancelled. You can try again or send the order by email.");
        }
      }
    });
    razorpay.on("payment.failed", (response) => {
      resetPaymentButton();
      const description = response && response.error && response.error.description ? response.error.description : "Payment failed.";
      if (orderChannelNote) orderChannelNote.textContent = `${description} You can try again or send the order by email.`;
      if (window.showToast) window.showToast("Payment failed. Please try again or email us.");
    });
    razorpay.open();
  }

  async function startOnlinePayment() {
    if (!apiBase || !currentOrderData || onlinePaymentBusy) return;
    onlinePaymentBusy = true;
    if (payOnlineButton) {
      payOnlineButton.disabled = true;
      payOnlineButton.textContent = "Starting secure checkout...";
    }
    try {
      const response = await fetch(`${apiBase}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: state.cart.map(({ id, qty }) => ({ id, qty })),
          customer: currentOrderData
        })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Online payment is unavailable.");
      if (data.payment && data.payment.provider === "razorpay") {
        await openRazorpayCheckout(data);
      } else if (data.payment && data.payment.mock) {
        await completeMockPayment(data.order.reference);
      } else {
        throw new Error("Online payment is unavailable.");
      }
    } catch (error) {
      resetPaymentButton();
      if (orderChannelNote) orderChannelNote.textContent = `${error.message || "Online payment is unavailable."} Please send your order by email or WhatsApp and we'll confirm personally.`;
      if (window.showToast) window.showToast(error.message || "Online payment is unavailable. Please use email or WhatsApp.");
    }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (error) {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      let copied = false;
      try {
        copied = document.execCommand("copy");
      } catch (copyError) {
        copied = false;
      }
      textarea.remove();
      return copied;
    }
  }

  function handleCartAction(event) {
    const button = event.target.closest("[data-cart-action]");
    if (!button) return;
    const action = button.dataset.cartAction;
    const id = button.dataset.id;
    if (action === "increase") updateCartQty(id, 1);
    if (action === "decrease") updateCartQty(id, -1);
    if (action === "remove") removeFromCart(id);
    if (action === "browse") {
      closeBag();
      resetFilters();
      const brews = document.getElementById("brews");
      if (brews) brews.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
    }
  }

  function handleProductAction(event) {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;
    if (action === "add") addToCart(id);
    if (action === "quick-view") openQuickView(id);
    if (action === "reset-filters") resetFilters();
  }

  function handleQuickAction(event) {
    const button = event.target.closest("[data-quick-action]");
    if (!button) return;
    const action = button.dataset.quickAction;
    const id = button.dataset.id;
    if (action === "add") {
      addToCart(id);
      closeModal(quickView);
    }
    if (action === "buy") {
      addToCart(id);
      closeModal(quickView, { restoreFocus: false });
      openBag();
    }
  }

  function validateStylingForm() {
    const name = document.getElementById("styling-name");
    const contact = document.getElementById("styling-contact");
    const city = document.getElementById("styling-city");
    const flavour = document.getElementById("styling-flavour");
    const message = document.getElementById("styling-message");
    let valid = true;
    const check = (input, errorMessage) => {
      setFieldError(input, errorMessage);
      if (errorMessage) valid = false;
    };

    check(name, name.value.trim().length < 2 ? "Please tell us your name." : "");
    const contactValue = contact.value.trim();
    if (!contactValue) {
      check(contact, "Please share an email address or phone number.");
    } else if (contactValue.includes("@") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactValue)) {
      check(contact, "Please enter a valid email address.");
    } else {
      check(contact, "");
    }
    check(city, city.value.trim().length < 2 ? "Please tell us your city or town." : "");
    check(flavour, flavour.value ? "" : "Please choose a brew.");
    check(message, message.value.trim().length < 5 ? "Please tell us a little more." : "");

    return valid;
  }

  function initEvents() {
    filterPills.forEach((pill) => {
      pill.addEventListener("click", () => setCategory(pill.dataset.filter));
    });

    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.search = searchInput.value.trim().toLowerCase();
        renderProducts();
      });
    }

    if (sortSelect) {
      sortSelect.addEventListener("change", () => {
        state.sort = sortSelect.value;
        renderProducts();
      });
    }

    productGrid.addEventListener("click", handleProductAction);
    if (bagItems) bagItems.addEventListener("click", handleCartAction);
    if (quickViewContent) quickViewContent.addEventListener("click", handleQuickAction);

    if (bagOpenButton) bagOpenButton.addEventListener("click", openBag);
    if (bagCloseButton) bagCloseButton.addEventListener("click", () => closeBag());
    if (bagOverlay) bagOverlay.addEventListener("click", () => closeBag());
    if (checkoutButton) checkoutButton.addEventListener("click", openCheckout);

    document.querySelectorAll("[data-close-modal]").forEach((element) => {
      element.addEventListener("click", () => {
        const modal = document.getElementById(element.dataset.closeModal);
        closeModal(modal);
      });
    });

    if (checkoutForm) {
      checkoutForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!validateCheckoutForm()) {
          const firstInvalid = checkoutForm.querySelector('.field.has-error input, .field.has-error select, .field.has-error textarea');
          if (firstInvalid) firstInvalid.focus();
          return;
        }
        const data = getCheckoutData();
        const order = buildOrderMessage(data);
        showOrderOptions(order, data);
        if (orderOptions) {
          orderOptions.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "nearest" });
        }
      });

      checkoutForm.addEventListener("input", (event) => {
        const target = event.target;
        if (target && target.matches("input, select, textarea")) setFieldError(target, "");
      });
    }

    if (payOnlineButton) payOnlineButton.addEventListener("click", startOnlinePayment);

    if (continueShoppingButton) {
      continueShoppingButton.addEventListener("click", () => {
        closeModal(checkoutModal);
        const brews = document.getElementById("brews");
        if (brews) brews.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      });
    }

    if (copyOrderButton) {
      copyOrderButton.addEventListener("click", async () => {
        if (!lastOrderMessage) return;
        const copied = await copyText(lastOrderMessage);
        if (window.showToast) window.showToast(copied ? "Order details copied" : "Couldn't copy automatically. Please select the text above.");
      });
    }

    if (stylingForm) {
      stylingForm.addEventListener("submit", (event) => {
        event.preventDefault();
        if (!validateStylingForm()) {
          const firstInvalid = stylingForm.querySelector('.field.has-error input, .field.has-error select, .field.has-error textarea');
          if (firstInvalid) firstInvalid.focus();
          return;
        }

        const name = document.getElementById("styling-name").value.trim();
        const contact = document.getElementById("styling-contact").value.trim();
        const city = document.getElementById("styling-city").value.trim();
        const flavour = document.getElementById("styling-flavour").value;
        const message = document.getElementById("styling-message").value.trim();
        const subject = encodeURIComponent(`Founding batch enquiry — ${name}`);
        const body = encodeURIComponent([
          `Hello ${config.brandName || "Passion & Culture"},`,
          "",
          "I'd love to join the founding batch.",
          "",
          `Name: ${name}`,
          `Email / phone: ${contact}`,
          `City / town: ${city}`,
          `Sounds good: ${flavour}`,
          "",
          "Message:",
          message,
          "",
          "Thank you!"
        ].join("\n"));

        if (stylingStatus) {
          stylingStatus.textContent = `Your email app is opening with the note ready to send. If it doesn't open, email us directly at ${config.email}.`;
        }
        window.location.href = `mailto:${config.email}?subject=${subject}&body=${body}`;
      });

      stylingForm.addEventListener("input", (event) => {
        const target = event.target;
        if (target && target.matches("input, select, textarea")) setFieldError(target, "");
      });
    }

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        if (checkoutModal && checkoutModal.classList.contains("is-open")) {
          closeModal(checkoutModal);
        } else if (quickView && quickView.classList.contains("is-open")) {
          closeModal(quickView);
        } else if (bagDrawer && bagDrawer.classList.contains("is-open")) {
          closeBag();
        }
        return;
      }

      if (event.key !== "Tab") return;
      const openLayer = [checkoutModal, quickView, bagDrawer].find((element) => element && element.classList.contains("is-open"));
      if (!openLayer) return;
      const focusable = getFocusable(openLayer);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  function init() {
    const params = new URLSearchParams(window.location.search);
    const requestedCategory = params.get("category");
    if (requestedCategory && ["All", "Bottle", "Pack"].includes(requestedCategory)) {
      state.category = requestedCategory;
    }

    updatePills();
    renderProducts();
    renderCart();
    initEvents();

    const requestedProduct = params.get("product");
    if (requestedProduct && productMap.has(requestedProduct)) {
      window.setTimeout(() => openQuickView(requestedProduct), 250);
    }
  }

  init();
})();
