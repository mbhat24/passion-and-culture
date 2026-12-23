(() => {
  const config = window.PASSION_CULTURE || {};
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  if (config.email) {
    document.querySelectorAll('a[href^="mailto:"]').forEach((link) => {
      const href = link.getAttribute("href") || "";
      const queryIndex = href.indexOf("?");
      const query = queryIndex >= 0 ? href.slice(queryIndex) : "";
      link.setAttribute("href", `mailto:${config.email}${query}`);
    });

    document.querySelectorAll("[data-email-link]").forEach((link) => {
      link.textContent = config.email;
    });
  }

  if (config.fssaiLicense) {
    const licence = document.getElementById("fssai-licence");
    if (licence) {
      licence.textContent = `FSSAI Lic. No. ${config.fssaiLicense}`;
      licence.hidden = false;
    }
  }

  if (config.instagramUrl) {
    document.querySelectorAll("[data-instagram-link]").forEach((link) => {
      link.setAttribute("href", config.instagramUrl);
      link.hidden = false;
    });
  }

  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-nav");

  const closeMobileNav = () => {
    if (!menuToggle || !mobileNav) return;
    mobileNav.classList.remove("is-open");
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "Open menu");
  };

  if (menuToggle && mobileNav) {
    menuToggle.addEventListener("click", () => {
      const isOpen = mobileNav.classList.toggle("is-open");
      menuToggle.setAttribute("aria-expanded", String(isOpen));
      menuToggle.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
    });

    mobileNav.querySelectorAll("a").forEach((link) => {
      link.addEventListener("click", closeMobileNav);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMobileNav();
    });
  }

  document.querySelectorAll(".faq-q").forEach((button) => {
    const panel = document.getElementById(button.getAttribute("aria-controls"));
    if (!panel) return;

    button.addEventListener("click", () => {
      const isOpen = button.getAttribute("aria-expanded") === "true";

      document.querySelectorAll(".faq-q").forEach((other) => {
        if (other === button) return;
        const otherPanel = document.getElementById(other.getAttribute("aria-controls"));
        other.setAttribute("aria-expanded", "false");
        if (otherPanel) otherPanel.style.maxHeight = "0px";
      });

      button.setAttribute("aria-expanded", String(!isOpen));
      panel.style.maxHeight = isOpen ? "0px" : `${panel.scrollHeight}px`;
    });
  });

  window.addEventListener("resize", () => {
    document.querySelectorAll('.faq-q[aria-expanded="true"]').forEach((button) => {
      const panel = document.getElementById(button.getAttribute("aria-controls"));
      if (panel) panel.style.maxHeight = `${panel.scrollHeight}px`;
    });
  });

  const revealElements = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion.matches) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );
    revealElements.forEach((element) => observer.observe(element));
  } else {
    revealElements.forEach((element) => element.classList.add("is-visible"));
  }

  const backToTop = document.getElementById("back-to-top");
  if (backToTop) {
    const updateBackToTop = () => {
      backToTop.classList.toggle("is-visible", window.scrollY > 600);
    };
    updateBackToTop();
    window.addEventListener("scroll", updateBackToTop, { passive: true });
    backToTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? "auto" : "smooth" });
    });
  }

  const headerSearchLink = document.getElementById("header-search-link");
  const productSearch = document.getElementById("product-search");
  if (headerSearchLink && productSearch) {
    headerSearchLink.addEventListener("click", (event) => {
      event.preventDefault();
      const brews = document.getElementById("brews");
      if (brews) brews.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
      window.setTimeout(() => productSearch.focus({ preventScroll: true }), reduceMotion.matches ? 0 : 450);
    });
  }

  let toastTimer;
  window.showToast = (message) => {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("is-visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2600);
  };

  if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }
})();
