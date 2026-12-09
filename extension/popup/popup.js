"use strict";

async function init() {
  const banner = document.getElementById("status-banner");
  const btnOpen = document.getElementById("btn-open-panel");
  const btnGoElse = document.getElementById("btn-go-else");
  const toggleFab = document.getElementById("toggle-fab");
  const histCount = document.getElementById("hist-count");
  const btnOpenDl = document.getElementById("btn-open-dl");

  const stored = await chrome.storage.local.get(["settings", "downloadedHistory"]);
  const settings = stored.settings || {};
  toggleFab.checked = settings.showFloatingButton !== false;
  histCount.textContent = String(Object.keys(stored.downloadedHistory || {}).length);

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = (tab && tab.url) || "";
  const isHttp = url.startsWith("http://") || url.startsWith("https://");
  const isElse = /else[.\w-]*\.utm\.md/i.test(url);

  if (isElse) {
    banner.className = "banner ok";
    banner.textContent = "✅ Ești pe ELSE UTM! Apasă butonul de mai jos pentru a deschide panoul.";
    btnGoElse.classList.add("hidden");
  } else if (isHttp) {
    banner.className = "banner warn";
    banner.textContent =
      "ℹ️ Nu ești pe else.fcim.utm.md. Poți totuși încerca pe această pagină (dacă e Moodle) sau deschide ELSE.";
    btnGoElse.classList.remove("hidden");
  } else {
    banner.className = "banner warn";
    banner.textContent = "⚠️ Deschide mai întâi ELSE UTM (else.fcim.utm.md) într-un tab.";
    btnOpen.disabled = true;
    btnGoElse.classList.remove("hidden");
  }

  btnOpen.addEventListener("click", async () => {
    if (!tab || !tab.id) return;
    btnOpen.disabled = true;
    const res = await chrome.runtime.sendMessage({ type: "OPEN_IN_TAB", tabId: tab.id });
    if (res && res.ok) {
      window.close();
    } else {
      btnOpen.disabled = false;
      banner.className = "banner warn";
      banner.textContent =
        "Nu s-a putut deschide pe această pagină. Reîncarcă tab-ul ELSE (F5) și încearcă din nou.";
    }
  });

  btnGoElse.addEventListener("click", () => {
    chrome.tabs.create({ url: "https://else.fcim.utm.md/my/" });
    window.close();
  });

  toggleFab.addEventListener("change", async () => {
    const cur = (await chrome.storage.local.get(["settings"])).settings || {};
    cur.showFloatingButton = toggleFab.checked;
    await chrome.storage.local.set({ settings: cur });
    if (tab && tab.id) {
      chrome.tabs
        .sendMessage(tab.id, { type: "SET_FAB_VISIBLE", visible: toggleFab.checked })
        .catch(() => {});
    }
  });

  btnOpenDl.addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "OPEN_DOWNLOADS_FOLDER" });
  });
}

init();
