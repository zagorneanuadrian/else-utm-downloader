(() => {
  "use strict";

  const root = (globalThis.ElseDownloader = globalThis.ElseDownloader || {});
  const utils = root.utils;
  const crawlerLib = root.crawler;

  const DEFAULT_SETTINGS = {
    mode: "zip",
    concurrency: 4,
    maxFileSizeMB: 0,
    allowedCategories: {
      docs: true,
      archives: true,
      code: true,
      images: true,
      media: true,
      other: true
    },
    saveTextPages: true,
    saveExternalLinks: true,
    includeForums: false,
    skipDownloaded: false,
    showFloatingButton: true
  };

  async function loadStorage() {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      const data = await chrome.storage.local.get(["settings", "downloadedHistory"]);
      return {
        settings: {
          ...DEFAULT_SETTINGS,
          ...(data.settings || {}),
          allowedCategories: {
            ...DEFAULT_SETTINGS.allowedCategories,
            ...((data.settings && data.settings.allowedCategories) || {})
          }
        },
        downloadedHistory: data.downloadedHistory || {}
      };
    }
    return { settings: { ...DEFAULT_SETTINGS }, downloadedHistory: {} };
  }

  async function saveSettings(settings) {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({ settings });
    }
  }

  async function saveHistory(downloadedHistory) {
    if (typeof chrome !== "undefined" && chrome.storage && chrome.storage.local) {
      await chrome.storage.local.set({ downloadedHistory });
    }
  }

  const PANEL_CSS = `
    :host {
      all: initial;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #f8fafc;
    }
    * { box-sizing: border-box; }
    .panel {
      position: fixed;
      top: 18px;
      right: 18px;
      width: 470px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 36px);
      background: #0f172a;
      color: #f8fafc;
      z-index: 2147483646;
      border-radius: 14px;
      border: 1px solid #334155;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(56, 189, 248, 0.12);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      font-size: 12.5px;
      line-height: 1.4;
    }
    .panel.minimized {
      width: auto;
      max-height: none;
    }
    .panel.minimized .body {
      display: none;
    }
    .header {
      padding: 12px 14px;
      background: linear-gradient(135deg, #0b1220 0%, #172554 100%);
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #1e3a8a;
      cursor: move;
      user-select: none;
      gap: 10px;
    }
    .title-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .logo-badge {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      background: linear-gradient(135deg, #38bdf8, #2563eb);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      flex-shrink: 0;
      box-shadow: 0 2px 8px rgba(37, 99, 235, 0.5);
    }
    .title-text {
      font-weight: 700;
      font-size: 13.5px;
      color: #f0f9ff;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .version-pill {
      font-size: 10px;
      background: rgba(56, 189, 248, 0.16);
      color: #7dd3fc;
      padding: 1px 6px;
      border-radius: 999px;
      border: 1px solid rgba(56, 189, 248, 0.3);
      flex-shrink: 0;
    }
    .header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    .icon-btn {
      width: 26px;
      height: 26px;
      border: none;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: #cbd5e1;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 14px;
      transition: background 0.15s, color 0.15s;
    }
    .icon-btn:hover {
      background: rgba(255, 255, 255, 0.16);
      color: #fff;
    }
    .body {
      padding: 12px 14px 14px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .body::-webkit-scrollbar, .course-list::-webkit-scrollbar, .log-box::-webkit-scrollbar {
      width: 6px;
    }
    .body::-webkit-scrollbar-thumb, .course-list::-webkit-scrollbar-thumb, .log-box::-webkit-scrollbar-thumb {
      background: #334155;
      border-radius: 3px;
    }
    .quick-current {
      background: linear-gradient(135deg, rgba(14, 165, 233, 0.18), rgba(37, 99, 235, 0.18));
      border: 1px solid rgba(56, 189, 248, 0.4);
      border-radius: 9px;
      padding: 8px 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .quick-current-info {
      min-width: 0;
      flex: 1;
    }
    .quick-current-label {
      font-size: 10.5px;
      color: #7dd3fc;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      font-weight: 700;
    }
    .quick-current-name {
      font-size: 12px;
      color: #f8fafc;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .btn-quick {
      padding: 6px 10px;
      border-radius: 7px;
      border: none;
      background: #0284c7;
      color: #fff;
      font-weight: 600;
      font-size: 11.5px;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.15s;
    }
    .btn-quick:hover:not(:disabled) { background: #0369a1; }
    .btn-quick:disabled { opacity: 0.5; cursor: not-allowed; }
    .section-card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 10px;
    }
    .search-row {
      display: flex;
      gap: 6px;
      margin-bottom: 8px;
    }
    .search-input {
      flex: 1;
      background: #0f172a;
      border: 1px solid #334155;
      color: #f8fafc;
      border-radius: 7px;
      padding: 6px 10px;
      font-size: 12px;
      outline: none;
    }
    .search-input:focus { border-color: #38bdf8; }
    .filter-tabs {
      display: flex;
      gap: 4px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    .tab-pill {
      padding: 3px 9px;
      border-radius: 999px;
      border: 1px solid #334155;
      background: #0f172a;
      color: #94a3b8;
      cursor: pointer;
      font-size: 11px;
      font-weight: 600;
      transition: all 0.15s;
    }
    .tab-pill:hover { color: #e2e8f0; border-color: #475569; }
    .tab-pill.active {
      background: #0284c7;
      color: #fff;
      border-color: #38bdf8;
    }
    .course-toolbar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 6px;
      margin-bottom: 6px;
      border-bottom: 1px solid #334155;
      font-size: 11.5px;
    }
    .course-list {
      max-height: 155px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .course-item {
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 4px 6px;
      border-radius: 6px;
      cursor: pointer;
      transition: background 0.12s;
    }
    .course-item:hover { background: rgba(56, 189, 248, 0.08); }
    .course-item input[type="checkbox"] {
      accent-color: #38bdf8;
      cursor: pointer;
      flex-shrink: 0;
    }
    .course-name {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex: 1;
      color: #e2e8f0;
    }
    .course-badge {
      font-size: 9.5px;
      padding: 1px 5px;
      border-radius: 4px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .badge-current { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
    .badge-fav { background: rgba(250, 204, 21, 0.18); color: #facc15; }
    .mode-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .mode-card {
      background: #0f172a;
      border: 1.5px solid #334155;
      border-radius: 8px;
      padding: 7px 9px;
      cursor: pointer;
      text-align: left;
      color: #e2e8f0;
      transition: all 0.15s;
    }
    .mode-card:hover { border-color: #475569; }
    .mode-card.active {
      border-color: #38bdf8;
      background: rgba(14, 165, 233, 0.14);
      box-shadow: inset 0 0 0 1px rgba(56, 189, 248, 0.25);
    }
    .mode-title {
      font-weight: 700;
      font-size: 11.8px;
      display: block;
      margin-bottom: 2px;
      color: #f8fafc;
    }
    .mode-desc {
      font-size: 10.2px;
      color: #94a3b8;
      display: block;
    }
    details.options-details {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 8px 10px;
    }
    details.options-details summary {
      cursor: pointer;
      font-weight: 600;
      color: #cbd5e1;
      user-select: none;
      list-style: none;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    details.options-details summary::-webkit-details-marker { display: none; }
    .options-body {
      margin-top: 10px;
      padding-top: 10px;
      border-top: 1px solid #334155;
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .opt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .opt-select {
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 4px 8px;
      font-size: 11.5px;
    }
    .cat-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 5px;
    }
    .chk-label {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      color: #cbd5e1;
      font-size: 11.5px;
    }
    .chk-label input { accent-color: #38bdf8; cursor: pointer; }
    .action-bar {
      display: flex;
      gap: 7px;
    }
    .btn-primary {
      flex: 1;
      padding: 10px 12px;
      border-radius: 9px;
      border: none;
      background: linear-gradient(135deg, #2563eb, #0284c7);
      color: #fff;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(37, 99, 235, 0.35);
      transition: transform 0.1s, opacity 0.15s;
    }
    .btn-primary:hover:not(:disabled) { opacity: 0.94; }
    .btn-primary:active:not(:disabled) { transform: scale(0.99); }
    .btn-primary:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-secondary {
      padding: 8px 11px;
      border-radius: 8px;
      border: 1px solid #475569;
      background: #1e293b;
      color: #e2e8f0;
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-secondary:hover:not(:disabled) { background: #334155; }
    .btn-danger {
      padding: 8px 11px;
      border-radius: 8px;
      border: 1px solid #991b1b;
      background: rgba(220, 38, 38, 0.2);
      color: #fca5a5;
      font-weight: 600;
      font-size: 12px;
      cursor: pointer;
    }
    .btn-danger:hover { background: rgba(220, 38, 38, 0.35); }
    .btn-tiny {
      padding: 2px 7px;
      border-radius: 5px;
      border: 1px solid #475569;
      background: #0f172a;
      color: #cbd5e1;
      font-size: 10.5px;
      cursor: pointer;
    }
    .btn-tiny:hover { background: #334155; color: #fff; }
    .progress-wrap {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 10px;
      padding: 10px;
    }
    .status-line {
      font-size: 12px;
      font-weight: 600;
      color: #fde047;
      margin-bottom: 7px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .progress-track {
      height: 7px;
      background: #0f172a;
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .progress-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #38bdf8, #34d399);
      transition: width 0.25s ease;
    }
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      text-align: center;
    }
    .stat-box {
      background: #0f172a;
      border-radius: 7px;
      padding: 5px 4px;
      border: 1px solid #263449;
    }
    .stat-val {
      font-weight: 700;
      font-size: 12.5px;
      color: #f8fafc;
      display: block;
    }
    .stat-lbl {
      font-size: 9.8px;
      color: #94a3b8;
    }
    .log-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 5px;
      font-size: 11px;
      color: #94a3b8;
    }
    .log-box {
      height: 135px;
      overflow-y: auto;
      background: #070b14;
      padding: 8px;
      border-radius: 8px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 11px;
      border: 1px solid #1e293b;
      line-height: 1.45;
    }
    .log-line {
      margin-bottom: 2px;
      word-break: break-word;
    }
    .hidden { display: none !important; }
  `;

  class DownloaderPanel {
    constructor() {
      this.host = null;
      this.shadow = null;
      this.courses = [];
      this.selectedIds = new Set();
      this.activeFilter = "all";
      this.searchQuery = "";
      this.settings = { ...DEFAULT_SETTINGS };
      this.downloadedHistory = {};
      this.crawler = null;
      this.isRunning = false;
      this.lastFailedItems = [];
      this.lastModeUsed = "zip";
      this._historySaveTimer = null;
    }

    isOpen() {
      return Boolean(this.host && document.body.contains(this.host));
    }

    async open() {
      if (this.isOpen()) {
        const panel = this.shadow.getElementById("panel");
        if (panel) panel.classList.remove("minimized");
        return;
      }

      const stored = await loadStorage();
      this.settings = stored.settings;
      this.downloadedHistory = stored.downloadedHistory;

      this.host = document.createElement("div");
      this.host.id = "else-downloader-shadow-host";
      this.shadow = this.host.attachShadow({ mode: "open" });

      const style = document.createElement("style");
      style.textContent = PANEL_CSS;
      this.shadow.appendChild(style);

      const wrapper = document.createElement("div");
      wrapper.innerHTML = this._buildTemplate();
      this.shadow.appendChild(wrapper.firstElementChild);
      document.body.appendChild(this.host);

      this._bindEvents();
      this._applySettingsToUi();
      await this._loadCourses();
    }

    close() {
      if (this.isRunning && this.crawler) {
        const ok = confirm("Descărcarea este încă în curs. Sigur vrei să o oprești și să închizi panoul?");
        if (!ok) return;
        this.crawler.cancel();
      }
      if (this.host) {
        this.host.remove();
        this.host = null;
        this.shadow = null;
      }
    }

    toggle() {
      if (this.isOpen()) {
        this.close();
      } else {
        this.open();
      }
    }

    _buildTemplate() {
      return `
      <div class="panel" id="panel">
        <div class="header" id="drag-header">
          <div class="title-wrap">
            <div class="logo-badge">📥</div>
            <span class="title-text">ELSE UTM Course Downloader</span>
            <span class="version-pill">v1.0</span>
          </div>
          <div class="header-actions">
            <button class="icon-btn" id="btn-refresh" title="Reîncarcă lista de cursuri">↻</button>
            <button class="icon-btn" id="btn-minimize" title="Minimizează">─</button>
            <button class="icon-btn" id="btn-close" title="Închide">✕</button>
          </div>
        </div>

        <div class="body">
          <div class="quick-current hidden" id="quick-current">
            <div class="quick-current-info">
              <div class="quick-current-label">⚡ Cursul deschis acum</div>
              <div class="quick-current-name" id="quick-current-name"></div>
            </div>
            <button class="btn-quick" id="btn-download-current">Descarcă cursul</button>
          </div>

          <div class="section-card">
            <div class="search-row">
              <input type="text" class="search-input" id="search-input" placeholder="🔍 Caută curs după nume...">
            </div>
            <div class="filter-tabs" id="filter-tabs">
              <button class="tab-pill active" data-filter="all">Toate</button>
              <button class="tab-pill" data-filter="inprogress">Active</button>
              <button class="tab-pill" data-filter="favourites">★ Favorite</button>
              <button class="tab-pill" data-filter="past">Trecute</button>
            </div>
            <div class="course-toolbar">
              <label class="chk-label" style="font-weight: 700; color: #38bdf8;">
                <input type="checkbox" id="select-all-visible" checked>
                <span id="select-all-text">Selectează toate</span>
              </label>
              <span id="selected-counter" style="color: #94a3b8; font-size: 11px;">0 selectate</span>
            </div>
            <div class="course-list" id="course-list">
              <div style="color: #94a3b8; padding: 8px; text-align: center;">Se încarcă cursurile de pe ELSE...</div>
            </div>
          </div>

          <div class="section-card">
            <div style="font-size: 11.5px; color: #cbd5e1; font-weight: 600; margin-bottom: 7px;">Metodă de salvare:</div>
            <div class="mode-grid" id="mode-grid">
              <button class="mode-card" data-mode="zip">
                <span class="mode-title">📦 1 Arhivă .ZIP</span>
                <span class="mode-desc">Totul într-un .ZIP (auto-split)</span>
              </button>
              <button class="mode-card" data-mode="zip-per-course">
                <span class="mode-title">📚 1 .ZIP / Curs</span>
                <span class="mode-desc">Ideal pentru multe cursuri</span>
              </button>
              <button class="mode-card" data-mode="downloads">
                <span class="mode-title">📂 Direct în Downloads</span>
                <span class="mode-desc">Nativ Brave/Chrome (fără ZIP)</span>
              </button>
              <button class="mode-card" data-mode="dir">
                <span class="mode-title">📁 Alege Folder</span>
                <span class="mode-desc">Direct pe Desktop / oriunde</span>
              </button>
            </div>
          </div>

          <details class="options-details">
            <summary>
              <span>⚙️ Opțiuni avansate & Filtre</span>
              <span style="font-size: 10.5px; color: #64748b;" id="opts-summary-hint">4 paralele</span>
            </summary>
            <div class="options-body">
              <div class="opt-row">
                <span>Descărcări simultane (viteză):</span>
                <select class="opt-select" id="opt-concurrency">
                  <option value="1">1 (Lent / Sigur)</option>
                  <option value="2">2</option>
                  <option value="4" selected>4 (Recomandat)</option>
                  <option value="6">6 (Rapid)</option>
                  <option value="8">8 (Foarte rapid)</option>
                </select>
              </div>
              <div class="opt-row">
                <span>Limită mărime fișier (sari video mari):</span>
                <select class="opt-select" id="opt-maxsize">
                  <option value="0">Fără limită</option>
                  <option value="25">Max 25 MB</option>
                  <option value="50">Max 50 MB</option>
                  <option value="100">Max 100 MB</option>
                  <option value="250">Max 250 MB</option>
                </select>
              </div>
              <div>
                <div style="font-size: 11px; color: #94a3b8; margin-bottom: 5px;">Tipuri de fișiere incluse:</div>
                <div class="cat-grid">
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="docs"> 📄 Documente</label>
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="archives"> 🗜️ Arhive</label>
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="code"> 💻 Cod</label>
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="images"> 🖼️ Imagini</label>
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="media"> 🎬 Video/Audio</label>
                  <label class="chk-label"><input type="checkbox" class="cat-cb" data-cat="other"> 📎 Altele</label>
                </div>
              </div>
              <div style="display: flex; flex-direction: column; gap: 5px;">
                <label class="chk-label">
                  <input type="checkbox" id="opt-save-text">
                  <span>📝 Salvează pagini text & descrieri laboratoare (.html)</span>
                </label>
                <label class="chk-label">
                  <input type="checkbox" id="opt-save-links">
                  <span>🔗 Salvează linkuri externe (Drive, YouTube etc.)</span>
                </label>
                <label class="chk-label">
                  <input type="checkbox" id="opt-forums">
                  <span>💬 Include atașamentele din forumuri / anunțuri</span>
                </label>
                <div class="opt-row">
                  <label class="chk-label">
                    <input type="checkbox" id="opt-skip-dl">
                    <span>⏭ Sari fișierele deja descărcate (<span id="hist-count">0</span>)</span>
                  </label>
                  <button class="btn-tiny" id="btn-clear-hist" title="Resetează istoricul">Resetează</button>
                </div>
              </div>
            </div>
          </details>

          <div class="action-bar" id="action-bar-idle">
            <button class="btn-primary" id="btn-start">🚀 Începe Descărcarea</button>
          </div>
          <div class="action-bar hidden" id="action-bar-running">
            <button class="btn-secondary" id="btn-pause" style="flex: 1;">⏸ Pauză</button>
            <button class="btn-danger" id="btn-stop" style="flex: 1;">⏹ Oprește</button>
          </div>
          <div class="action-bar hidden" id="action-bar-post">
            <button class="btn-secondary hidden" id="btn-retry-failed" style="flex: 1;">🔁 Reîncearcă eșuatele (0)</button>
            <button class="btn-secondary hidden" id="btn-open-downloads" style="flex: 1;">📂 Deschide Downloads</button>
          </div>

          <div class="progress-wrap">
            <div class="status-line" id="status-line">Pregătit. Alege cursurile și apasă Începe Descărcarea.</div>
            <div class="progress-track"><div class="progress-fill" id="progress-fill"></div></div>
            <div class="stats-grid">
              <div class="stat-box"><span class="stat-val" id="stat-files">0</span><span class="stat-lbl">Salvate</span></div>
              <div class="stat-box"><span class="stat-val" id="stat-size">0 B</span><span class="stat-lbl">Volum</span></div>
              <div class="stat-box"><span class="stat-val" id="stat-skipped">0</span><span class="stat-lbl">Sărite</span></div>
              <div class="stat-box"><span class="stat-val" id="stat-errors" style="color: #94a3b8;">0</span><span class="stat-lbl">Erori</span></div>
            </div>
          </div>

          <div>
            <div class="log-header">
              <span>Jurnal activitate</span>
              <button class="btn-tiny" id="btn-clear-log">Curăță</button>
            </div>
            <div class="log-box" id="log-box"></div>
          </div>
        </div>
      </div>`;
    }

    _el(id) {
      return this.shadow ? this.shadow.getElementById(id) : null;
    }

    _log(msg, color = "#a7f3d0") {
      const box = this._el("log-box");
      if (!box) return;
      const line = document.createElement("div");
      line.className = "log-line";
      line.style.color = color;
      line.textContent = `[${new Date().toLocaleTimeString("ro-RO")}] ${msg}`;
      box.appendChild(line);
      if (box.childElementCount > 600) {
        box.removeChild(box.firstElementChild);
      }
      box.scrollTop = box.scrollHeight;
    }

    _bindEvents() {
      this._el("btn-close").onclick = () => this.close();
      this._el("btn-minimize").onclick = () => {
        const panel = this._el("panel");
        const isMin = panel.classList.toggle("minimized");
        this._el("btn-minimize").textContent = isMin ? "▢" : "─";
      };
      this._el("btn-refresh").onclick = () => this._loadCourses();
      this._el("btn-clear-log").onclick = () => {
        this._el("log-box").innerHTML = "";
      };

      // Dragging support
      const header = this._el("drag-header");
      const panel = this._el("panel");
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let origLeft = 0;
      let origTop = 0;

      header.addEventListener("mousedown", (e) => {
        if (e.target.closest("button")) return;
        dragging = true;
        const rect = panel.getBoundingClientRect();
        origLeft = rect.left;
        origTop = rect.top;
        startX = e.clientX;
        startY = e.clientY;
        panel.style.right = "auto";
        panel.style.left = `${origLeft}px`;
        panel.style.top = `${origTop}px`;
      });
      window.addEventListener("mousemove", (e) => {
        if (!dragging || !this.isOpen()) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        const maxLeft = Math.max(0, window.innerWidth - 100);
        const maxTop = Math.max(0, window.innerHeight - 50);
        panel.style.left = `${Math.max(0, Math.min(maxLeft, origLeft + dx))}px`;
        panel.style.top = `${Math.max(0, Math.min(maxTop, origTop + dy))}px`;
      });
      window.addEventListener("mouseup", () => {
        dragging = false;
      });

      // Search & Filter tabs
      this._el("search-input").addEventListener("input", (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        this._renderCourseList();
      });

      this._el("filter-tabs").addEventListener("click", (e) => {
        const btn = e.target.closest(".tab-pill");
        if (!btn) return;
        this.activeFilter = btn.dataset.filter;
        this.shadow.querySelectorAll(".tab-pill").forEach((p) => {
          p.classList.toggle("active", p === btn);
        });
        this._renderCourseList();
      });

      this._el("select-all-visible").addEventListener("change", (e) => {
        const checked = e.target.checked;
        for (const c of this._getFilteredCourses()) {
          if (checked) this.selectedIds.add(c.id);
          else this.selectedIds.delete(c.id);
        }
        this._renderCourseList();
      });

      // Mode selector
      this._el("mode-grid").addEventListener("click", (e) => {
        const card = e.target.closest(".mode-card");
        if (!card || this.isRunning) return;
        this.settings.mode = card.dataset.mode;
        this._applySettingsToUi();
        saveSettings(this.settings);
      });

      // Options controls
      const syncOptions = () => {
        this.settings.concurrency = Number(this._el("opt-concurrency").value) || 4;
        this.settings.maxFileSizeMB = Number(this._el("opt-maxsize").value) || 0;
        this.settings.saveTextPages = this._el("opt-save-text").checked;
        this.settings.saveExternalLinks = this._el("opt-save-links").checked;
        this.settings.includeForums = this._el("opt-forums").checked;
        this.settings.skipDownloaded = this._el("opt-skip-dl").checked;
        this.shadow.querySelectorAll(".cat-cb").forEach((cb) => {
          this.settings.allowedCategories[cb.dataset.cat] = cb.checked;
        });
        this._updateOptionsHint();
        saveSettings(this.settings);
      };

      [
        "opt-concurrency",
        "opt-maxsize",
        "opt-save-text",
        "opt-save-links",
        "opt-forums",
        "opt-skip-dl"
      ].forEach((id) => this._el(id).addEventListener("change", syncOptions));
      this.shadow.querySelectorAll(".cat-cb").forEach((cb) => cb.addEventListener("change", syncOptions));

      this._el("btn-clear-hist").onclick = async () => {
        this.downloadedHistory = {};
        await saveHistory({});
        this._el("hist-count").textContent = "0";
        this._log("🧹 Istoricul fișierelor descărcate a fost resetat.", "#93c5fd");
      };

      // Action buttons
      this._el("btn-start").onclick = () => {
        const selected = this.courses.filter((c) => this.selectedIds.has(c.id));
        this._startDownload(selected);
      };

      this._el("btn-download-current").onclick = () => {
        const current = this.courses.find((c) => c.isCurrent);
        if (current) this._startDownload([current]);
      };

      this._el("btn-pause").onclick = () => {
        if (!this.crawler) return;
        if (this.crawler.paused) {
          this.crawler.resume();
          this._el("btn-pause").textContent = "⏸ Pauză";
        } else {
          this.crawler.pause();
          this._el("btn-pause").textContent = "▶ Continuă";
        }
      };

      this._el("btn-stop").onclick = () => {
        if (this.crawler) this.crawler.cancel();
      };

      this._el("btn-retry-failed").onclick = () => this._retryFailed();

      this._el("btn-open-downloads").onclick = () => {
        if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ type: "OPEN_DOWNLOADS_FOLDER" });
        }
      };
    }

    _updateOptionsHint() {
      const parts = [`${this.settings.concurrency} paralele`];
      if (this.settings.maxFileSizeMB > 0) parts.push(`≤${this.settings.maxFileSizeMB}MB`);
      if (this.settings.skipDownloaded) parts.push("incremental");
      this._el("opts-summary-hint").textContent = parts.join(" • ");
    }

    _applySettingsToUi() {
      this.shadow.querySelectorAll(".mode-card").forEach((card) => {
        card.classList.toggle("active", card.dataset.mode === this.settings.mode);
      });
      this._el("opt-concurrency").value = String(this.settings.concurrency);
      this._el("opt-maxsize").value = String(this.settings.maxFileSizeMB);
      this._el("opt-save-text").checked = Boolean(this.settings.saveTextPages);
      this._el("opt-save-links").checked = Boolean(this.settings.saveExternalLinks);
      this._el("opt-forums").checked = Boolean(this.settings.includeForums);
      this._el("opt-skip-dl").checked = Boolean(this.settings.skipDownloaded);
      this._el("hist-count").textContent = String(Object.keys(this.downloadedHistory).length);
      this.shadow.querySelectorAll(".cat-cb").forEach((cb) => {
        cb.checked = Boolean(this.settings.allowedCategories[cb.dataset.cat]);
      });
      this._updateOptionsHint();
    }

    async _loadCourses() {
      const list = this._el("course-list");
      list.innerHTML = `<div style="color:#94a3b8; padding:8px; text-align:center;">Se caută cursurile pe ELSE...</div>`;

      this.courses = await crawlerLib.getAllCourses();
      this.selectedIds = new Set(this.courses.map((c) => c.id));

      const current = this.courses.find((c) => c.isCurrent);
      const quickBox = this._el("quick-current");
      if (current) {
        this._el("quick-current-name").textContent = current.name;
        quickBox.classList.remove("hidden");
      } else {
        quickBox.classList.add("hidden");
      }

      if (this.courses.length === 0) {
        list.innerHTML = `<div style="color:#f87171; padding:8px; text-align:center;">Nu s-au găsit cursuri.<br>Asigură-te că ești autentificat pe ELSE UTM!</div>`;
        this._el("selected-counter").textContent = "0 selectate";
        return;
      }

      this._renderCourseList();
      this._log(`✅ S-au detectat ${this.courses.length} cursuri disponibile.`, "#38bdf8");
    }

    _getFilteredCourses() {
      return this.courses.filter((c) => {
        if (this.activeFilter === "inprogress" && !c.isInProgress) return false;
        if (this.activeFilter === "favourites" && !c.isFavourite) return false;
        if (this.activeFilter === "past" && !c.isPast) return false;
        if (this.searchQuery && !c.name.toLowerCase().includes(this.searchQuery)) return false;
        return true;
      });
    }

    _renderCourseList() {
      const list = this._el("course-list");
      const visible = this._getFilteredCourses();

      if (visible.length === 0) {
        list.innerHTML = `<div style="color:#94a3b8; padding:8px; text-align:center;">Niciun curs nu corespunde filtrului.</div>`;
      } else {
        list.innerHTML = visible
          .map((c) => {
            const checked = this.selectedIds.has(c.id) ? "checked" : "";
            const badge = c.isCurrent
              ? `<span class="course-badge badge-current">CURENT</span>`
              : c.isFavourite
                ? `<span class="course-badge badge-fav">★</span>`
                : "";
            return `
              <label class="course-item" title="${utils.escapeHtml(c.name)}">
                <input type="checkbox" class="course-cb" value="${utils.escapeHtml(c.id)}" ${checked}>
                <span class="course-name">${utils.escapeHtml(c.name)}</span>
                ${badge}
              </label>`;
          })
          .join("");

        list.querySelectorAll(".course-cb").forEach((cb) => {
          cb.addEventListener("change", () => {
            if (cb.checked) this.selectedIds.add(cb.value);
            else this.selectedIds.delete(cb.value);
            this._updateSelectionCounters();
          });
        });
      }

      this._updateSelectionCounters();
    }

    _updateSelectionCounters() {
      const visible = this._getFilteredCourses();
      const visibleSelected = visible.filter((c) => this.selectedIds.has(c.id)).length;
      const selectAll = this._el("select-all-visible");
      selectAll.checked = visible.length > 0 && visibleSelected === visible.length;
      selectAll.indeterminate = visibleSelected > 0 && visibleSelected < visible.length;
      this._el("select-all-text").textContent = `Selectează vizibile (${visible.length})`;
      this._el("selected-counter").textContent = `${this.selectedIds.size} / ${this.courses.length} selectate`;
    }

    _updateProgressUi(p) {
      const pct =
        p.coursesTotal > 0 ? Math.min(100, Math.round((p.coursesDone / p.coursesTotal) * 100)) : 0;
      this._el("progress-fill").style.width = `${pct}%`;
      this._el("stat-files").textContent = String(p.filesSaved);
      this._el("stat-size").textContent = utils.formatBytes(p.bytesSaved);
      this._el("stat-skipped").textContent = String(p.filesSkipped);
      const errEl = this._el("stat-errors");
      errEl.textContent = String(p.filesFailed);
      errEl.style.color = p.filesFailed > 0 ? "#f87171" : "#94a3b8";

      if (p.paused) {
        this._el("status-line").textContent = `⏸ În pauză — ${p.currentCourse}`;
      } else if (p.cancelled) {
        this._el("status-line").textContent = "🛑 Oprit de utilizator.";
      } else if (p.currentCourse) {
        this._el("status-line").textContent =
          `[${p.coursesDone}/${p.coursesTotal}] ${p.currentCourse} • ${p.currentActivity || "..."}`;
      }
    }

    _setRunningState(running) {
      this.isRunning = running;
      this._el("action-bar-idle").classList.toggle("hidden", running);
      this._el("action-bar-running").classList.toggle("hidden", !running);
      this._el("btn-download-current").disabled = running;
      this._el("btn-pause").textContent = "⏸ Pauză";
      if (running) {
        this._el("action-bar-post").classList.add("hidden");
      }
    }

    _scheduleHistoryFlush() {
      clearTimeout(this._historySaveTimer);
      this._historySaveTimer = setTimeout(() => {
        saveHistory(this.downloadedHistory);
        const hc = this._el("hist-count");
        if (hc) hc.textContent = String(Object.keys(this.downloadedHistory).length);
      }, 800);
    }

    async _startDownload(selectedCourses) {
      if (this.isRunning) return;
      if (!selectedCourses || selectedCourses.length === 0) {
        this._log("⚠️ Selectează cel puțin un curs înainte să începi!", "#fbbf24");
        return;
      }

      let mode = this.settings.mode;
      let dirHandle = null;

      if (mode === "dir") {
        if (typeof window.showDirectoryPicker !== "function") {
          this._log(
            "⚠️ Browserul are dezactivat showDirectoryPicker (în Brave e oprit implicit). Comutare automată pe modul 'Direct în Downloads'!",
            "#fbbf24"
          );
          mode = "downloads";
        } else {
          try {
            const picked = await window.showDirectoryPicker({ mode: "readwrite" });
            dirHandle = await picked.getDirectoryHandle("Cursuri_ELSE_UTM", { create: true });
          } catch {
            this._log("Selectarea folderului a fost anulată.", "#f87171");
            return;
          }
        }
      }

      this.lastModeUsed = mode;
      this.lastFailedItems = [];
      this._setRunningState(true);
      this._el("progress-fill").style.width = "4%";

      const crawler = new crawlerLib.CourseCrawler({
        ...this.settings,
        mode,
        dirHandle,
        downloadedHistory: this.downloadedHistory,
        onLog: (msg, color) => this._log(msg, color),
        onProgress: (p) => this._updateProgressUi(p),
        onHistoryAdd: (key, name) => {
          this.downloadedHistory[key] = { name, ts: Date.now() };
          this._scheduleHistoryFlush();
        }
      });
      this.crawler = crawler;

      const result = await crawler.crawlCourses(selectedCourses);
      await saveHistory(this.downloadedHistory);
      this._el("hist-count").textContent = String(Object.keys(this.downloadedHistory).length);

      this.lastFailedItems = result.failedItems;
      this._setRunningState(false);
      this._el("progress-fill").style.width = result.cancelled ? "0%" : "100%";

      const elapsed = utils.formatDuration(result.stats.elapsedMs);
      if (result.cancelled) {
        this._el("status-line").textContent =
          `🛑 Oprit. Salvate: ${result.stats.filesSaved} fișiere (${utils.formatBytes(result.stats.bytesSaved)}) în ${elapsed}.`;
      } else {
        this._el("status-line").textContent =
          `✅ Finalizat în ${elapsed}! ${result.stats.filesSaved} fișiere (${utils.formatBytes(result.stats.bytesSaved)}).`;
        this._log(
          `🎉 GATA! ${result.stats.filesSaved} salvate, ${result.stats.filesSkipped} sărite, ${result.stats.filesFailed} erori (${elapsed}).`,
          "#38bdf8"
        );
      }

      const showRetry = this.lastFailedItems.length > 0;
      const showDownloads = mode === "downloads" && result.stats.filesSaved > 0;
      if (showRetry || showDownloads) {
        this._el("action-bar-post").classList.remove("hidden");
        const retryBtn = this._el("btn-retry-failed");
        retryBtn.classList.toggle("hidden", !showRetry);
        retryBtn.textContent = `🔁 Reîncearcă eșuatele (${this.lastFailedItems.length})`;
        this._el("btn-open-downloads").classList.toggle("hidden", !showDownloads);
      }
    }

    async _retryFailed() {
      if (this.isRunning || !this.crawler || this.lastFailedItems.length === 0) return;
      this._setRunningState(true);
      this._log(`🔁 Se reîncearcă ${this.lastFailedItems.length} fișiere eșuate...`, "#fde047");
      const res = await this.crawler.retryFailed(this.lastFailedItems);
      await saveHistory(this.downloadedHistory);
      this.lastFailedItems = res.failedItems;
      this._setRunningState(false);

      const retryBtn = this._el("btn-retry-failed");
      if (this.lastFailedItems.length > 0) {
        retryBtn.textContent = `🔁 Reîncearcă eșuatele (${this.lastFailedItems.length})`;
        this._el("action-bar-post").classList.remove("hidden");
        retryBtn.classList.remove("hidden");
      } else {
        retryBtn.classList.add("hidden");
        this._log("✅ Toate fișierele reîncercate au fost descărcate!", "#34d399");
      }
    }
  }

  root.panel = root.panel || new DownloaderPanel();
})();
