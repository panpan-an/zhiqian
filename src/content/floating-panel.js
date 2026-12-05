(() => {
  const site = JH.sites.getSiteByHost(location.hostname);
  if (!site || !JH.sites.isDetailPage(site, location)) return;
  if (document.getElementById("jh-floating-root")) return;

  const host = document.createElement("div");
  host.id = "jh-floating-root";

  const container = document.createElement("div");
  container.className = "jh-floating";

  const panel = document.createElement("div");
  panel.className = "jh-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "职前面板");

  const iframe = document.createElement("iframe");
  iframe.className = "jh-panel-frame";
  iframe.title = "职前面板";
  iframe.setAttribute("allow", "clipboard-read; clipboard-write");

  const pill = document.createElement("button");
  pill.type = "button";
  pill.className = "jh-pill";
  pill.textContent = "职前";
  pill.setAttribute("aria-label", "打开职前面板");

  panel.appendChild(iframe);
  container.append(panel, pill);
  host.appendChild(container);
  document.documentElement.appendChild(host);

  let closeTimer = null;
  let iframeLoaded = false;
  let pinned = false;

  function ensureIframe() {
    if (iframeLoaded) return;
    iframe.src = chrome.runtime.getURL("src/popup/popup.html?embedded=1");
    iframeLoaded = true;
  }

  function openPanel() {
    if (!JH.sites.isDetailPage(site, location)) {
      host.remove();
      return;
    }
    clearTimeout(closeTimer);
    ensureIframe();
    container.classList.add("is-open");
  }

  function closePanel() {
    clearTimeout(closeTimer);
    pinned = false;
    container.classList.remove("is-open", "is-pinned");
  }

  function setPinned(next) {
    pinned = Boolean(next);
    clearTimeout(closeTimer);
    container.classList.toggle("is-pinned", pinned);
    if (pinned) {
      ensureIframe();
      container.classList.add("is-open");
    } else {
      scheduleClose();
    }
  }

  function scheduleClose() {
    if (pinned) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (panel.matches(":hover") || pill.matches(":hover")) return;
      container.classList.remove("is-open");
    }, 220);
  }

  pill.addEventListener("mouseenter", openPanel);
  pill.addEventListener("focus", openPanel);
  pill.addEventListener("mouseleave", scheduleClose);
  pill.addEventListener("click", openPanel);

  panel.addEventListener("mouseenter", () => {
    clearTimeout(closeTimer);
  });
  panel.addEventListener("mouseleave", scheduleClose);

  window.addEventListener("message", (event) => {
    if (event.source !== iframe.contentWindow) return;
    if (!event.data) return;
    if (event.data.type === JH.MESSAGES.CLOSE_PANEL) {
      closePanel();
    } else if (event.data.type === JH.MESSAGES.PIN_PANEL) {
      setPinned(true);
    } else if (event.data.type === JH.MESSAGES.UNPIN_PANEL) {
      setPinned(false);
    }
  });

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (!pinned) return;
      if (host.contains(event.target)) return;
      closePanel();
    },
    true
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closePanel();
  });
})();
