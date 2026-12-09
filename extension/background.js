"use strict";

// Track active downloads initiated by the extension so we can resolve when finished
const pendingDownloads = new Map();

chrome.downloads.onChanged.addListener((delta) => {
  const entry = pendingDownloads.get(delta.id);
  if (!entry) return;

  if (delta.state && delta.state.current === "complete") {
    pendingDownloads.delete(delta.id);
    clearTimeout(entry.timer);
    entry.resolve({ ok: true, id: delta.id });
  } else if (delta.state && delta.state.current === "interrupted") {
    pendingDownloads.delete(delta.id);
    clearTimeout(entry.timer);
    entry.resolve({
      ok: false,
      id: delta.id,
      error: (delta.error && delta.error.current) || "DOWNLOAD_INTERRUPTED"
    });
  }
});

function downloadAndWait(options, timeoutMs = 180000) {
  return new Promise((resolve) => {
    chrome.downloads.download(
      {
        url: options.url,
        filename: options.filename,
        conflictAction: options.conflictAction || "uniquify",
        saveAs: false
      },
      (downloadId) => {
        if (chrome.runtime.lastError || !downloadId) {
          resolve({
            ok: false,
            error: chrome.runtime.lastError
              ? chrome.runtime.lastError.message
              : "Failed to start download"
          });
          return;
        }

        const timer = setTimeout(() => {
          pendingDownloads.delete(downloadId);
          resolve({ ok: true, id: downloadId, timedOut: true });
        }, timeoutMs);

        pendingDownloads.set(downloadId, { resolve, timer });
      }
    );
  });
}

async function getMainWorldSesskey(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: () => {
        try {
          if (window.M && window.M.cfg && window.M.cfg.sesskey) {
            return String(window.M.cfg.sesskey);
          }
        } catch {}
        return null;
      }
    });
    return results && results[0] ? results[0].result : null;
  } catch {
    return null;
  }
}

async function ensureInjectedAndOpen(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { type: "TOGGLE_PANEL" });
    return { ok: true };
  } catch {
    // Content scripts not yet loaded (e.g. another Moodle domain or pre-install tab)
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: [
          "lib/utils.js",
          "lib/zip.js",
          "lib/crawler.js",
          "panel.js",
          "content.js"
        ]
      });
      await chrome.tabs.sendMessage(tabId, { type: "OPEN_PANEL" });
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === "GET_SESSKEY") {
    const tabId = sender.tab && sender.tab.id;
    if (!tabId) {
      sendResponse({ sesskey: null });
      return false;
    }
    getMainWorldSesskey(tabId).then((sesskey) => sendResponse({ sesskey }));
    return true;
  }

  if (message.type === "DOWNLOAD_FILE") {
    downloadAndWait({
      url: message.url,
      filename: message.filename,
      conflictAction: message.conflictAction || "uniquify"
    }).then(sendResponse);
    return true;
  }

  if (message.type === "OPEN_IN_TAB") {
    ensureInjectedAndOpen(message.tabId).then(sendResponse);
    return true;
  }

  if (message.type === "OPEN_DOWNLOADS_FOLDER") {
    try {
      chrome.downloads.showDefaultFolder();
      sendResponse({ ok: true });
    } catch (err) {
      sendResponse({ ok: false, error: err.message });
    }
    return false;
  }

  return false;
});
