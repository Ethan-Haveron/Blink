(() => {
  const HOST_ID = "blink-floating-host";
  const EXT_ORIGIN = new URL(chrome.runtime.getURL("")).origin;

  // Toggle off if already open
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    existing.dispatchEvent(new CustomEvent("blink-dismiss"));
    return;
  }

  const host = document.createElement("div");
  host.id = HOST_ID;
  host.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;pointer-events:none;";

  const shadow = host.attachShadow({ mode: "open" });

  const style = document.createElement("style");
  style.textContent = `
    .backdrop {
      position: fixed;
      inset: 0;
      background: transparent;
      pointer-events: auto;
    }

    .panel {
      position: fixed;
      top: 16px;
      right: 16px;
      width: 394px;
      height: min(560px, calc(100vh - 32px));
      border-radius: 18px;
      overflow: hidden;
      background: #0e1015;
      border: 1px solid rgba(255, 255, 255, 0.11);
      box-shadow:
        0 24px 64px rgba(0, 0, 0, 0.62),
        0 4px 18px rgba(0, 0, 0, 0.36);
      pointer-events: auto;
      opacity: 0;
      transform: translateY(-8px) scale(0.985);
      transition: opacity 150ms ease, transform 150ms cubic-bezier(0.16, 1, 0.3, 1);
    }

    .panel.visible {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    iframe {
      width: 100%;
      height: 100%;
      border: none;
      display: block;
      background: #0e1015;
      color-scheme: dark;
    }

    @media (max-width: 440px) {
      .panel {
        left: 12px;
        right: 12px;
        top: 12px;
        width: auto;
        height: min(560px, calc(100vh - 24px));
      }
    }
  `;

  const backdrop = document.createElement("div");
  backdrop.className = "backdrop";

  const panel = document.createElement("div");
  panel.className = "panel";

  const iframe = document.createElement("iframe");
  const popupUrl = new URL(chrome.runtime.getURL("popup.html"));
  popupUrl.searchParams.set("pageUrl", window.location.href);
  iframe.src = popupUrl.toString();
  iframe.setAttribute("allow", "clipboard-write");

  panel.appendChild(iframe);
  shadow.append(style, backdrop, panel);
  (document.documentElement || document.body).appendChild(host);

  let closing = false;
  function closePanel() {
    if (closing) return;
    closing = true;
    panel.classList.remove("visible");
    window.removeEventListener("message", onMessage);
    window.removeEventListener("keydown", onKeyDown, true);
    setTimeout(() => host.remove(), 160);
  }

  function onMessage(event) {
    if (event.origin !== EXT_ORIGIN) return;
    if (event.data?.type === "BLINK_CLOSE") {
      closePanel();
    }
  }

  function onKeyDown(event) {
    if (event.key === "Escape") {
      closePanel();
    }
  }

  backdrop.addEventListener("click", closePanel);
  host.addEventListener("blink-dismiss", closePanel);
  window.addEventListener("message", onMessage);
  window.addEventListener("keydown", onKeyDown, true);

  requestAnimationFrame(() => {
    panel.classList.add("visible");
  });
})();
