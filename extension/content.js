(() => {
  "use strict";

  if (globalThis.__ELSE_DOWNLOADER_CONTENT_LOADED__) return;
  globalThis.__ELSE_DOWNLOADER_CONTENT_LOADED__ = true;

  const root = (globalThis.ElseDownloader = globalThis.ElseDownloader || {});

  function isElseOrMoodlePage() {
    const host = location.hostname.toLowerCase();
    if (host.startsWith("else.") || host === "else.utm.md") return true;
    if (document.body && document.body.id && document.body.id.startsWith("page-")) {
      if (
        document.querySelector('a[href*="/course/view.php"], a[href*="/login/logout.php"], input[name="sesskey"]')
      ) {
        return true;
      }
    }
    return false;
  }

  let fabHost = null;

  function mountFloatingButton() {
    if (fabHost || !document.body) return;

    fabHost = document.createElement("div");
    fabHost.id = "else-downloader-fab-host";
    const shadow = fabHost.attachShadow({ mode: "open" });

    shadow.innerHTML = `
      <style>
        .fab {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 2147483640;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 15px;
          border-radius: 999px;
          border: 1px solid rgba(56, 189, 248, 0.45);
          background: linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%);
          color: #f0f9ff;
          font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          box-shadow: 0 10px 25px rgba(0, 0, 0, 0.45);
          transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
        }
        .fab:hover {
          transform: translateY(-2px);
          box-shadow: 0 14px 30px rgba(37, 99, 235, 0.45);
        }
        .fab:active {
          transform: translateY(0);
        }
        .dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #38bdf8;
          box-shadow: 0 0 8px #38bdf8;
        }
      </style>
      <button class="fab" id="fab-btn" title="Deschide ELSE UTM Course Downloader">
        <span class="dot"></span>
        <span>📥 Descarcă Cursuri</span>
      </button>
    `;

    shadow.getElementById("fab-btn").addEventListener("click", () => {
      if (root.panel) root.panel.toggle();
    });

    document.body.appendChild(fabHost);
  }

  function removeFloatingButton() {
    if (fabHost) {
      fabHost.remove();
      fabHost = null;
    }
  }

  async function initFloatingButton() {
    if (!isElseOrMoodlePage()) return;
    let showFab = true;
    try {
      if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
        const data = await chrome.storage.local.get(["settings"]);
        if (data.settings && data.settings.showFloatingButton === false) {
          showFab = false;
        }
      }
    } catch {}
    if (showFab) mountFloatingButton();
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (!msg || !msg.type) return false;
      if (msg.type === "OPEN_PANEL") {
        root.panel.open();
        sendResponse({ ok: true });
      } else if (msg.type === "TOGGLE_PANEL") {
        root.panel.toggle();
        sendResponse({ ok: true });
      } else if (msg.type === "SET_FAB_VISIBLE") {
        if (msg.visible) mountFloatingButton();
        else removeFloatingButton();
        sendResponse({ ok: true });
      } else if (msg.type === "PING_STATUS") {
        sendResponse({
          ok: true,
          isMoodle: isElseOrMoodlePage(),
          panelOpen: root.panel ? root.panel.isOpen() : false
        });
      }
      return false;
    });
  }

  initFloatingButton();
})();
