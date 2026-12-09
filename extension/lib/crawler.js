(() => {
  "use strict";

  const root = (globalThis.ElseDownloader = globalThis.ElseDownloader || {});
  const utils = root.utils;
  const SimpleZip = root.SimpleZip;

  const IGNORED_PLUGIN_PATHS = [
    "/theme/",
    "/user/icon/",
    "/core/",
    "/badges/",
    "/pix/",
    "image.php"
  ];

  // Auto-split ZIP archives above ~1.15 GB to avoid browser Blob/RAM crashes
  const MAX_SINGLE_ZIP_BYTES = 1150 * 1024 * 1024;

  function detectSesskeyFromDom(doc = document) {
    const input = doc.querySelector('input[name="sesskey"]');
    if (input && input.value) return input.value.trim();

    const link = doc.querySelector('a[href*="sesskey="]');
    if (link) {
      try {
        const u = new URL(link.getAttribute("href"), location.origin);
        const sk = u.searchParams.get("sesskey");
        if (sk) return sk;
      } catch {}
    }

    const scripts = doc.querySelectorAll("script");
    for (const s of scripts) {
      const txt = s.textContent || "";
      if (!txt.includes("sesskey")) continue;
      const m = txt.match(/"sesskey"\s*:\s*"([A-Za-z0-9_-]{6,})"/);
      if (m && m[1]) return m[1];
    }
    return null;
  }

  async function resolveSesskey() {
    const domKey = detectSesskeyFromDom(document);
    if (domKey) return domKey;

    if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.sendMessage) {
      try {
        const res = await chrome.runtime.sendMessage({ type: "GET_SESSKEY" });
        if (res && res.sesskey) return res.sesskey;
      } catch {}
    }
    return null;
  }

  function detectCurrentCourseId() {
    try {
      const u = new URL(location.href);
      if (u.pathname.includes("/course/view.php")) {
        return u.searchParams.get("id");
      }
      // Inside an activity page, Moodle breadcrumbs usually link back to the course
      const crumb = document.querySelector(
        '.breadcrumb a[href*="/course/view.php?id="], nav[aria-label*="Navigation"] a[href*="/course/view.php?id="]'
      );
      if (crumb) {
        const cu = new URL(crumb.getAttribute("href"), location.origin);
        return cu.searchParams.get("id");
      }
    } catch {}
    return null;
  }

  async function fetchMoodleCoursesByClassification(sesskey, classification) {
    const res = await fetch(
      `${location.origin}/lib/ajax/service.php?sesskey=${encodeURIComponent(sesskey)}&info=core_course_get_enrolled_courses_by_timeline_classification`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([
          {
            index: 0,
            methodname: "core_course_get_enrolled_courses_by_timeline_classification",
            args: {
              offset: 0,
              limit: 0,
              classification,
              sort: "fullname",
              customfieldname: "",
              customfieldvalue: ""
            }
          }
        ])
      }
    );
    if (!res.ok) return [];
    const json = await res.json();
    if (json?.[0]?.error) return [];
    return json?.[0]?.data?.courses || [];
  }

  async function getAllCourses() {
    const courseMap = new Map();
    const currentCourseId = detectCurrentCourseId();
    const sesskey = await resolveSesskey();

    if (sesskey) {
      try {
        const [allCourses, inProgressCourses, pastCourses] = await Promise.all([
          fetchMoodleCoursesByClassification(sesskey, "all"),
          fetchMoodleCoursesByClassification(sesskey, "inprogress").catch(() => []),
          fetchMoodleCoursesByClassification(sesskey, "past").catch(() => [])
        ]);

        const inProgressIds = new Set(inProgressCourses.map((c) => String(c.id)));
        const pastIds = new Set(pastCourses.map((c) => String(c.id)));

        for (const c of allCourses) {
          const id = String(c.id);
          courseMap.set(id, {
            id,
            name: utils.cleanName(c.fullname || c.shortname || `Curs_${id}`, 70),
            shortName: c.shortname || "",
            category: c.coursecategory || "",
            url: c.viewurl || `${location.origin}/course/view.php?id=${id}`,
            isFavourite: Boolean(c.isfavourite),
            isInProgress: inProgressIds.has(id),
            isPast: pastIds.has(id),
            isCurrent: id === currentCourseId
          });
        }
      } catch (err) {
        console.warn("[ELSE Downloader] Moodle AJAX fallback:", err);
      }
    }

    // Fallback & supplement from DOM links
    document.querySelectorAll('a[href*="/course/view.php?id="]').forEach((a) => {
      try {
        const u = new URL(a.getAttribute("href"), location.origin);
        const id = u.searchParams.get("id");
        if (!id) return;
        if (courseMap.has(id)) {
          if (id === currentCourseId) courseMap.get(id).isCurrent = true;
          return;
        }
        const clone = a.cloneNode(true);
        clone.querySelectorAll(".accesshide, .visually-hidden, .sr-only").forEach((el) => el.remove());
        const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
        if (text && text.length > 1) {
          courseMap.set(id, {
            id,
            name: utils.cleanName(text, 70),
            shortName: "",
            category: "",
            url: u.href,
            isFavourite: false,
            isInProgress: true,
            isPast: false,
            isCurrent: id === currentCourseId
          });
        }
      } catch {}
    });

    // Ensure current course is present if viewing a course page directly
    if (currentCourseId && !courseMap.has(currentCourseId)) {
      const h1 = document.querySelector("header h1, #page-header h1, .page-header-headings h1");
      const titleText = (h1 && h1.textContent) || document.title || `Curs_${currentCourseId}`;
      courseMap.set(currentCourseId, {
        id: currentCourseId,
        name: utils.cleanName(titleText.replace(/^Course:\s*/i, ""), 70),
        shortName: "",
        category: "",
        url: `${location.origin}/course/view.php?id=${currentCourseId}`,
        isFavourite: false,
        isInProgress: true,
        isPast: false,
        isCurrent: true
      });
    }

    return Array.from(courseMap.values()).sort((a, b) => {
      if (a.isCurrent !== b.isCurrent) return a.isCurrent ? -1 : 1;
      if (a.isFavourite !== b.isFavourite) return a.isFavourite ? -1 : 1;
      return a.name.localeCompare(b.name, "ro");
    });
  }

  function extractPluginLinks(doc, baseUrl) {
    const links = new Map();
    const main =
      doc.querySelector('#region-main, [role="main"], .course-content') || doc.body;
    if (!main) return [];

    const selector =
      'a[href*="pluginfile.php"], iframe[src*="pluginfile.php"], object[data*="pluginfile.php"], embed[src*="pluginfile.php"], img[src*="pluginfile.php"], source[src*="pluginfile.php"], video[src*="pluginfile.php"], audio[src*="pluginfile.php"]';

    main.querySelectorAll(selector).forEach((el) => {
      const rawAttr =
        el.getAttribute("href") ||
        el.getAttribute("src") ||
        el.getAttribute("data");
      const fullUrl = utils.resolveUrl(rawAttr, baseUrl);
      if (!fullUrl) return;
      if (IGNORED_PLUGIN_PATHS.some((p) => fullUrl.includes(p))) return;

      const key = canonicalFileKey(fullUrl);
      if (!links.has(key)) {
        const clone = el.cloneNode(true);
        if (clone.querySelectorAll) {
          clone.querySelectorAll(".accesshide, .visually-hidden, .sr-only").forEach((n) => n.remove());
        }
        const labelText =
          (clone.textContent || "").trim() ||
          el.getAttribute("title") ||
          el.getAttribute("alt") ||
          "";
        links.set(key, {
          url: fullUrl,
          label: utils.cleanName(labelText, 70, "")
        });
      }
    });

    return Array.from(links.values());
  }

  function extractExternalUrlFromModUrlDoc(doc, baseUrl) {
    const main = doc.querySelector('#region-main, [role="main"]') || doc.body;
    if (!main) return null;

    const candidates = [
      '.urlworkaround a[href]',
      '.resourceworkaround a[href]',
      'iframe[src]',
      'object[data]',
      'a[href^="http"]'
    ];
    for (const sel of candidates) {
      const el = main.querySelector(sel);
      if (!el) continue;
      const raw = el.getAttribute("href") || el.getAttribute("src") || el.getAttribute("data");
      const resolved = utils.resolveUrl(raw, baseUrl);
      if (resolved && !resolved.startsWith(new URL(baseUrl).origin + "/mod/url/")) {
        return resolved;
      }
    }
    return null;
  }

  function parseCourseSections(doc, courseUrl) {
    const sections = doc.querySelectorAll(
      "li.section.main, li.course-section, [data-for='section']"
    );
    const list = sections.length > 0 ? Array.from(sections) : [doc.body];
    const parsed = [];

    list.forEach((sec, idx) => {
      const secTitleEl = sec.querySelector(
        ".sectionname, h3.sectionname, [data-for='section_title'], .course-section-header h3"
      );
      const rawTitle = secTitleEl ? secTitleEl.textContent.replace(/\s+/g, " ").trim() : "";
      const name = utils.cleanName(rawTitle || `Sectiunea_${idx + 1}`, 55, `Sectiunea_${idx + 1}`);

      // 1. Direct pluginfile links in section summary/labels (excluding links inside /mod/ activities if duplicated)
      const directFiles = new Map();
      sec.querySelectorAll('a[href*="pluginfile.php"]').forEach((a) => {
        const resolved = utils.resolveUrl(a.getAttribute("href"), courseUrl);
        if (!resolved || IGNORED_PLUGIN_PATHS.some((p) => resolved.includes(p))) return;
        const key = canonicalFileKey(resolved);
        if (!directFiles.has(key)) {
          directFiles.set(key, {
            url: resolved,
            label: utils.cleanName(a.textContent || a.getAttribute("title") || "", 60, "")
          });
        }
      });

      // 2. Activities inside section
      const activities = new Map();
      sec.querySelectorAll('a[href*="/mod/"]').forEach((a) => {
        const resolved = utils.resolveUrl(a.getAttribute("href"), courseUrl);
        if (!resolved) return;
        const cleanHref = resolved.split("#")[0];
        let type = null;
        if (cleanHref.includes("/mod/resource/view.php")) type = "resource";
        else if (cleanHref.includes("/mod/folder/view.php")) type = "folder";
        else if (cleanHref.includes("/mod/page/view.php")) type = "page";
        else if (cleanHref.includes("/mod/assign/view.php")) type = "assign";
        else if (cleanHref.includes("/mod/book/view.php")) type = "book";
        else if (cleanHref.includes("/mod/url/view.php")) type = "url";
        else if (cleanHref.includes("/mod/forum/view.php")) type = "forum";

        if (!type || activities.has(cleanHref)) return;

        const clone = a.cloneNode(true);
        clone.querySelectorAll(".accesshide, .visually-hidden, .sr-only, .badge").forEach((el) => el.remove());
        const actName = utils.cleanName(
          (clone.textContent || a.textContent || "Activitate").replace(/\s+/g, " ").trim(),
          55,
          "Activitate"
        );
        activities.set(cleanHref, { type, url: cleanHref, name: actName });
      });

      parsed.push({
        index: idx,
        name,
        directFiles: Array.from(directFiles.values()),
        activities: Array.from(activities.values())
      });
    });

    return parsed;
  }

  function canonicalFileKey(url) {
    try {
      const u = new URL(url);
      u.hash = "";
      u.searchParams.delete("forcedownload");
      u.searchParams.delete("time");
      return u.origin + u.pathname + (u.search ? u.search : "");
    } catch {
      return String(url || "").split("#")[0].split("?")[0];
    }
  }

  function triggerBlobDownload(blob, fileName) {
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 90000);
  }

  async function writeToDirectoryHandle(rootHandle, relativePath, uint8Data) {
    const parts = relativePath.split("/").filter(Boolean);
    const fileName = utils.cleanName(parts.pop(), 95, "fisier");
    let currentDir = rootHandle;
    for (const folder of parts) {
      currentDir = await currentDir.getDirectoryHandle(utils.cleanName(folder, 55, "Folder"), {
        create: true
      });
    }
    const fileHandle = await currentDir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(uint8Data);
    await writable.close();
  }

  async function sendBackgroundDownload(url, filename) {
    if (typeof chrome === "undefined" || !chrome.runtime || !chrome.runtime.sendMessage) {
      throw new Error("API-ul chrome.downloads este disponibil doar în extensie.");
    }
    const res = await chrome.runtime.sendMessage({
      type: "DOWNLOAD_FILE",
      url,
      filename,
      conflictAction: "uniquify"
    });
    if (!res || !res.ok) {
      throw new Error((res && res.error) || "Eroare la descărcarea nativă.");
    }
    return res;
  }

  class CourseCrawler {
    constructor(options) {
      this.options = Object.assign(
        {
          mode: "zip", // "zip" | "zip-per-course" | "downloads" | "dir"
          concurrency: 4,
          maxFileSizeMB: 0, // 0 = unlimited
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
          downloadedHistory: {},
          rootFolderName: "Cursuri_ELSE_UTM",
          dirHandle: null,
          onLog: () => {},
          onProgress: () => {},
          onHistoryAdd: () => {}
        },
        options
      );

      this.paused = false;
      this.cancelled = false;
      this._pauseResolvers = [];
      this._activeControllers = new Set();
      this.parser = new DOMParser();
      this.encoder = new TextEncoder();

      this.stats = {
        coursesTotal: 0,
        coursesDone: 0,
        filesSaved: 0,
        filesSkipped: 0,
        filesFailed: 0,
        bytesSaved: 0,
        zipsGenerated: 0,
        currentCourse: "",
        currentActivity: "",
        startedAt: Date.now()
      };
      this.failedItems = [];
      this.savedPaths = new Set();
      this.zip = new SimpleZip();
      this.zipPartIndex = 1;
      this.newHistoryKeys = {};
    }

    pause() {
      this.paused = true;
      this.options.onLog("⏸ Descărcarea a fost pusă pe pauză.", "#fbbf24");
      this._emitProgress();
    }

    resume() {
      this.paused = false;
      this.options.onLog("▶ Descărcarea a fost reluată.", "#38bdf8");
      while (this._pauseResolvers.length > 0) {
        const resolve = this._pauseResolvers.shift();
        resolve();
      }
      this._emitProgress();
    }

    cancel() {
      this.cancelled = true;
      this.paused = false;
      while (this._pauseResolvers.length > 0) {
        this._pauseResolvers.shift()();
      }
      for (const ctrl of this._activeControllers) {
        try {
          ctrl.abort();
        } catch {}
      }
      this._activeControllers.clear();
      this.options.onLog("🛑 Oprire solicitată...", "#f87171");
      this._emitProgress();
    }

    async _waitIfPaused() {
      if (this.cancelled) throw new Error("CANCELLED");
      if (!this.paused) return;
      await new Promise((resolve) => this._pauseResolvers.push(resolve));
      if (this.cancelled) throw new Error("CANCELLED");
    }

    _emitProgress() {
      this.options.onProgress({
        ...this.stats,
        paused: this.paused,
        cancelled: this.cancelled,
        elapsedMs: Date.now() - this.stats.startedAt
      });
    }

    async _fetchWithRetry(url, init = {}, retries = 2) {
      let lastErr = null;
      for (let attempt = 0; attempt <= retries; attempt++) {
        await this._waitIfPaused();
        const controller = new AbortController();
        this._activeControllers.add(controller);
        try {
          const res = await fetch(url, {
            credentials: "include",
            ...init,
            signal: controller.signal
          });
          if (res.status === 429 || (res.status >= 500 && res.status <= 599)) {
            throw new Error(`HTTP ${res.status}`);
          }
          return { res, controller };
        } catch (err) {
          this._activeControllers.delete(controller);
          if (this.cancelled || err.message === "CANCELLED") {
            throw new Error("CANCELLED");
          }
          lastErr = err;
          if (attempt < retries) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          }
        }
      }
      throw lastErr || new Error("Fetch failed");
    }

    async _runPool(items, worker) {
      const limit = Math.max(1, Math.min(8, Number(this.options.concurrency) || 4));
      let cursor = 0;
      const runNext = async () => {
        while (cursor < items.length) {
          if (this.cancelled) return;
          await this._waitIfPaused();
          const idx = cursor++;
          try {
            await worker(items[idx], idx);
          } catch (err) {
            if (err && err.message === "CANCELLED") return;
          }
        }
      };
      const workers = [];
      for (let i = 0; i < Math.min(limit, items.length); i++) {
        workers.push(runNext());
      }
      await Promise.all(workers);
    }

    _isCategoryAllowed(fileName) {
      const cat = utils.getFileCategory(fileName);
      return Boolean(this.options.allowedCategories[cat]);
    }

    _allocateUniquePath(folderPath, fileName) {
      let relPath = utils.sanitizeRelativePath(folderPath, fileName);
      if (!this.savedPaths.has(relPath)) {
        this.savedPaths.add(relPath);
        return relPath;
      }

      const lastSlash = relPath.lastIndexOf("/");
      const dir = lastSlash >= 0 ? relPath.slice(0, lastSlash) : "";
      const baseFile = lastSlash >= 0 ? relPath.slice(lastSlash + 1) : relPath;
      const dotIdx = baseFile.lastIndexOf(".");
      const stem = dotIdx > 0 ? baseFile.slice(0, dotIdx) : baseFile;
      const ext = dotIdx > 0 ? baseFile.slice(dotIdx) : "";

      let counter = 2;
      let candidate = dir ? `${dir}/${stem}_${counter}${ext}` : `${stem}_${counter}${ext}`;
      while (this.savedPaths.has(candidate)) {
        counter++;
        candidate = dir ? `${dir}/${stem}_${counter}${ext}` : `${stem}_${counter}${ext}`;
      }
      this.savedPaths.add(candidate);
      return candidate;
    }

    async _flushZipIfNeeded(force = false, customBaseName = null) {
      if (this.options.mode !== "zip" && this.options.mode !== "zip-per-course") return;
      if (this.zip.fileCount === 0) return;
      if (!force && this.zip.getEstimatedSize() < MAX_SINGLE_ZIP_BYTES) return;

      let zipName;
      if (customBaseName) {
        zipName = `${utils.cleanName(customBaseName, 70)}.zip`;
      } else if (this.zipPartIndex > 1 || !force) {
        zipName = `${this.options.rootFolderName}_part${this.zipPartIndex}.zip`;
        this.zipPartIndex++;
      } else {
        zipName = `${this.options.rootFolderName}.zip`;
      }

      this.options.onLog(
        `📦 Se generează arhiva ${zipName} (${this.zip.fileCount} fișiere, ${utils.formatBytes(this.zip.getEstimatedSize())})...`,
        "#fde047"
      );
      const blob = this.zip.generateBlob();
      triggerBlobDownload(blob, zipName);
      this.stats.zipsGenerated++;
      this.zip.clear();
      this._emitProgress();
    }

    async _saveBytes(folderPath, fileName, uint8Data, historyKey = null) {
      const relPath = this._allocateUniquePath(folderPath, fileName);
      const data = uint8Data instanceof Uint8Array ? uint8Data : new Uint8Array(uint8Data);

      if (this.options.mode === "dir" && this.options.dirHandle) {
        await writeToDirectoryHandle(this.options.dirHandle, relPath, data);
      } else if (this.options.mode === "downloads") {
        const b64 = utils.uint8ToBase64(data);
        const mime = relPath.endsWith(".html")
          ? "text/html;charset=utf-8"
          : relPath.endsWith(".url")
            ? "text/plain;charset=utf-8"
            : "application/octet-stream";
        await sendBackgroundDownload(
          `data:${mime};base64,${b64}`,
          `${this.options.rootFolderName}/${relPath}`
        );
      } else {
        this.zip.addFile(`${this.options.rootFolderName}/${relPath}`, data);
        await this._flushZipIfNeeded(false);
      }

      this.stats.filesSaved++;
      this.stats.bytesSaved += data.byteLength;
      if (historyKey) {
        this.newHistoryKeys[historyKey] = { name: fileName, ts: Date.now() };
        this.options.onHistoryAdd(historyKey, fileName);
      }
      this._emitProgress();
      return relPath;
    }

    async downloadPluginFile(fileUrl, targetFolder, preferredName = "") {
      await this._waitIfPaused();
      const cleanUrl = fileUrl.split("#")[0];
      const histKey = canonicalFileKey(cleanUrl);

      if (this.options.skipDownloaded && this.options.downloadedHistory[histKey]) {
        this.stats.filesSkipped++;
        this.options.onLog(`⏭ Deja descărcat: ${this.options.downloadedHistory[histKey].name || preferredName || "fișier"}`, "#94a3b8");
        this._emitProgress();
        return;
      }

      const maxBytes =
        this.options.maxFileSizeMB > 0
          ? this.options.maxFileSizeMB * 1024 * 1024
          : Infinity;

      try {
        const { res, controller } = await this._fetchWithRetry(cleanUrl);
        try {
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }

          const finalUrl = res.url || cleanUrl;
          const contentType = res.headers.get("content-type") || "";
          const contentLength = Number(res.headers.get("content-length") || 0);

          // Skip login redirects cleanly
          if (finalUrl.includes("/login/index.php") && contentType.includes("text/html")) {
            throw new Error("Sesiunea ELSE a expirat (redirect la login)");
          }

          let fileName =
            utils.extractFilenameFromContentDisposition(res.headers.get("content-disposition")) ||
            utils.getFileNameFromUrl(finalUrl, preferredName || "fisier", location.origin);
          fileName = utils.ensureExtension(fileName, contentType);

          // Category filter
          if (!this._isCategoryAllowed(fileName)) {
            controller.abort();
            this.stats.filesSkipped++;
            this.options.onLog(`⏭ Filtrat (tip fișier): ${fileName}`, "#94a3b8");
            this._emitProgress();
            return;
          }

          // Size filter (checked via Content-Length BEFORE reading full body!)
          if (contentLength > 0 && contentLength > maxBytes) {
            controller.abort();
            this.stats.filesSkipped++;
            this.options.onLog(
              `⏭ Prea mare (${utils.formatBytes(contentLength)} > ${this.options.maxFileSizeMB} MB): ${fileName}`,
              "#fbbf24"
            );
            this._emitProgress();
            return;
          }

          // Fast-path for native chrome.downloads mode: abort fetch stream & hand URL to Chromium's download manager!
          if (this.options.mode === "downloads") {
            controller.abort();
            const relPath = this._allocateUniquePath(targetFolder, fileName);
            await sendBackgroundDownload(finalUrl, `${this.options.rootFolderName}/${relPath}`);
            this.stats.filesSaved++;
            if (contentLength > 0) this.stats.bytesSaved += contentLength;
            this.newHistoryKeys[histKey] = { name: fileName, ts: Date.now() };
            this.options.onHistoryAdd(histKey, fileName);
            this.options.onLog(
              `✔ Salvat: ${fileName}${contentLength ? ` (${utils.formatBytes(contentLength)})` : ""}`,
              "#34d399"
            );
            this._emitProgress();
            return;
          }

          const buffer = await res.arrayBuffer();
          if (buffer.byteLength > maxBytes) {
            this.stats.filesSkipped++;
            this.options.onLog(
              `⏭ Prea mare (${utils.formatBytes(buffer.byteLength)}): ${fileName}`,
              "#fbbf24"
            );
            this._emitProgress();
            return;
          }

          await this._saveBytes(targetFolder, fileName, new Uint8Array(buffer), histKey);
          this.options.onLog(
            `✔ Salvat: ${fileName} (${utils.formatBytes(buffer.byteLength)})`,
            "#34d399"
          );
        } finally {
          this._activeControllers.delete(controller);
        }
      } catch (err) {
        if (this.cancelled || (err && err.message === "CANCELLED")) throw new Error("CANCELLED");
        this.stats.filesFailed++;
        this.failedItems.push({
          url: cleanUrl,
          targetFolder,
          preferredName,
          error: err.message || String(err)
        });
        this.options.onLog(
          `✖ Eroare (${err.message || "rețea"}): ${preferredName || utils.getFileNameFromUrl(cleanUrl)}`,
          "#f87171"
        );
        this._emitProgress();
      }
    }

    async _handleActivity(act, secPath, externalLinksCollector) {
      await this._waitIfPaused();
      this.stats.currentActivity = act.name;
      this._emitProgress();

      // CASE 1: Resource (/mod/resource/view.php)
      if (act.type === "resource") {
        const rUrl = act.url + (act.url.includes("?") ? "&redirect=1" : "?redirect=1");
        const { res, controller } = await this._fetchWithRetry(rUrl);
        try {
          const contentType = res.headers.get("content-type") || "";
          if (res.url.includes("pluginfile.php") && !contentType.includes("text/html")) {
            const finalUrl = res.url;
            const contentLength = Number(res.headers.get("content-length") || 0);
            const maxBytes =
              this.options.maxFileSizeMB > 0
                ? this.options.maxFileSizeMB * 1024 * 1024
                : Infinity;
            const histKey = canonicalFileKey(finalUrl);

            if (this.options.skipDownloaded && this.options.downloadedHistory[histKey]) {
              controller.abort();
              this.stats.filesSkipped++;
              this._emitProgress();
              return;
            }

            let fileName =
              utils.extractFilenameFromContentDisposition(res.headers.get("content-disposition")) ||
              utils.getFileNameFromUrl(finalUrl, act.name, location.origin);
            fileName = utils.ensureExtension(fileName, contentType);

            if (!this._isCategoryAllowed(fileName)) {
              controller.abort();
              this.stats.filesSkipped++;
              this._emitProgress();
              return;
            }
            if (contentLength > 0 && contentLength > maxBytes) {
              controller.abort();
              this.stats.filesSkipped++;
              this.options.onLog(`⏭ Prea mare: ${fileName}`, "#fbbf24");
              this._emitProgress();
              return;
            }

            if (this.options.mode === "downloads") {
              controller.abort();
              const relPath = this._allocateUniquePath(secPath, fileName);
              await sendBackgroundDownload(finalUrl, `${this.options.rootFolderName}/${relPath}`);
              this.stats.filesSaved++;
              if (contentLength > 0) this.stats.bytesSaved += contentLength;
              this.newHistoryKeys[histKey] = { name: fileName, ts: Date.now() };
              this.options.onHistoryAdd(histKey, fileName);
              this.options.onLog(`✔ Salvat: ${fileName}`, "#34d399");
              this._emitProgress();
              return;
            }

            const buf = await res.arrayBuffer();
            if (buf.byteLength > maxBytes) {
              this.stats.filesSkipped++;
              this._emitProgress();
              return;
            }
            await this._saveBytes(secPath, fileName, new Uint8Array(buf), histKey);
            this.options.onLog(
              `✔ Salvat: ${fileName} (${utils.formatBytes(buf.byteLength)})`,
              "#34d399"
            );
          } else {
            const subHtml = await res.text();
            const subDoc = this.parser.parseFromString(subHtml, "text/html");
            const pLinks = extractPluginLinks(subDoc, res.url || act.url);
            await this._runPool(pLinks, (pl) =>
              this.downloadPluginFile(pl.url, secPath, pl.label || act.name)
            );
          }
        } finally {
          this._activeControllers.delete(controller);
        }
        return;
      }

      // CASE 2: Folder (/mod/folder/view.php)
      if (act.type === "folder") {
        const { res, controller } = await this._fetchWithRetry(act.url);
        let fHtml = "";
        try {
          fHtml = await res.text();
        } finally {
          this._activeControllers.delete(controller);
        }
        const fDoc = this.parser.parseFromString(fHtml, "text/html");
        const pLinks = extractPluginLinks(fDoc, act.url);

        await this._runPool(pLinks, async (pl) => {
          let subFolderPath = `${secPath}/${act.name}`;
          try {
            const u = new URL(pl.url);
            const match = u.pathname.match(/\/mod_folder\/content\/\d+\/(.+)$/);
            if (match && match[1]) {
              const subParts = match[1]
                .split("/")
                .map((p) => utils.cleanName(utils.safeDecodeURIComponent(p), 50));
              subParts.pop();
              if (subParts.length > 0) {
                subFolderPath += "/" + subParts.join("/");
              }
            }
          } catch {}
          await this.downloadPluginFile(pl.url, subFolderPath, pl.label);
        });
        return;
      }

      // CASE 3: External URL (/mod/url/view.php) — No CORS errors!
      if (act.type === "url") {
        if (!this.options.saveExternalLinks) return;
        try {
          const { res, controller } = await this._fetchWithRetry(act.url, {
            redirect: "manual"
          });
          let targetUrl = null;
          try {
            if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) {
              targetUrl = res.headers.get("location") || act.url;
            } else if (res.ok) {
              const html = await res.text();
              const doc = this.parser.parseFromString(html, "text/html");
              targetUrl = extractExternalUrlFromModUrlDoc(doc, act.url);
            }
          } finally {
            this._activeControllers.delete(controller);
          }

          if (targetUrl) {
            externalLinksCollector.push({ name: act.name, url: targetUrl });
            const shortcutBytes = this.encoder.encode(utils.buildInternetShortcut(targetUrl));
            await this._saveBytes(secPath, `${act.name}.url`, shortcutBytes);
            this.options.onLog(`🔗 Link salvat: ${act.name}.url`, "#c084fc");
          }
        } catch (err) {
          if (err && err.message === "CANCELLED") throw err;
          // Fallback: save the Moodle URL activity link itself
          externalLinksCollector.push({ name: act.name, url: act.url });
        }
        return;
      }

      // CASE 4: Moodle Book (/mod/book/view.php) — All chapters!
      if (act.type === "book") {
        const { res, controller } = await this._fetchWithRetry(act.url);
        let firstHtml = "";
        try {
          firstHtml = await res.text();
        } finally {
          this._activeControllers.delete(controller);
        }
        const firstDoc = this.parser.parseFromString(firstHtml, "text/html");
        const subFolder = `${secPath}/${act.name}`;

        const chapterUrls = new Map();
        chapterUrls.set(act.url, act.name);
        firstDoc.querySelectorAll('.book_toc a[href*="chapterid="], a[href*="/mod/book/view.php"][href*="chapterid="]').forEach((a) => {
          const chUrl = utils.resolveUrl(a.getAttribute("href"), act.url);
          if (chUrl && !chapterUrls.has(chUrl.split("#")[0])) {
            chapterUrls.set(chUrl.split("#")[0], (a.textContent || "").trim() || "Capitol");
          }
        });

        const chapterHtmlParts = [];
        let chIdx = 0;
        for (const [chUrl, chTitle] of chapterUrls.entries()) {
          await this._waitIfPaused();
          chIdx++;
          let chDoc = firstDoc;
          if (chIdx > 1) {
            const { res: cRes, controller: cCtrl } = await this._fetchWithRetry(chUrl);
            try {
              const cHtml = await cRes.text();
              chDoc = this.parser.parseFromString(cHtml, "text/html");
            } finally {
              this._activeControllers.delete(cCtrl);
            }
          }
          const pLinks = extractPluginLinks(chDoc, chUrl);
          await this._runPool(pLinks, (pl) =>
            this.downloadPluginFile(pl.url, subFolder, pl.label)
          );
          const contentEl = chDoc.querySelector(".book_content, #region-main .box, #region-main");
          if (contentEl) {
            chapterHtmlParts.push(
              `<section><h2>${utils.escapeHtml(chTitle)}</h2>${contentEl.innerHTML}</section><hr>`
            );
          }
        }

        if (this.options.saveTextPages && chapterHtmlParts.length > 0) {
          const docHtml = utils.buildSavedHtmlDocument(act.name, act.url, chapterHtmlParts.join("\n"));
          await this._saveBytes(subFolder, `${act.name}.html`, this.encoder.encode(docHtml));
          this.options.onLog(
            `📖 Carte salvată (${chapterHtmlParts.length} capitole): ${act.name}.html`,
            "#93c5fd"
          );
        }
        return;
      }

      // CASE 5: Forum (/mod/forum/view.php) — Optional
      if (act.type === "forum") {
        if (!this.options.includeForums) return;
        const { res, controller } = await this._fetchWithRetry(act.url);
        let fHtml = "";
        try {
          fHtml = await res.text();
        } finally {
          this._activeControllers.delete(controller);
        }
        const fDoc = this.parser.parseFromString(fHtml, "text/html");
        const discussionUrls = new Set();
        fDoc.querySelectorAll('a[href*="/mod/forum/discuss.php"]').forEach((a) => {
          const u = utils.resolveUrl(a.getAttribute("href"), act.url);
          if (u) discussionUrls.add(u.split("#")[0]);
        });
        const subFolder = `${secPath}/${act.name}`;
        for (const dUrl of discussionUrls) {
          await this._waitIfPaused();
          const { res: dRes, controller: dCtrl } = await this._fetchWithRetry(dUrl);
          try {
            const dHtml = await dRes.text();
            const dDoc = this.parser.parseFromString(dHtml, "text/html");
            const pLinks = extractPluginLinks(dDoc, dUrl);
            await this._runPool(pLinks, (pl) =>
              this.downloadPluginFile(pl.url, subFolder, pl.label)
            );
          } finally {
            this._activeControllers.delete(dCtrl);
          }
        }
        return;
      }

      // CASE 6: Page (/mod/page/view.php) or Assignment/Lab (/mod/assign/view.php)
      const { res, controller } = await this._fetchWithRetry(act.url);
      let pHtml = "";
      try {
        pHtml = await res.text();
      } finally {
        this._activeControllers.delete(controller);
      }
      const pDoc = this.parser.parseFromString(pHtml, "text/html");
      const pLinks = extractPluginLinks(pDoc, act.url);
      const subFolder = `${secPath}/${act.name}`;

      if (pLinks.length > 0) {
        await this._runPool(pLinks, (pl) =>
          this.downloadPluginFile(pl.url, subFolder, pl.label)
        );
      }

      // Always save text instructions for pages & assignments when saveTextPages is enabled
      // (fixes original bug where lab instructions were lost if an attachment existed!)
      if (this.options.saveTextPages) {
        const contentEl =
          pDoc.querySelector('#intro, .activity-description, .generalbox, #region-main [role="main"], #region-main') ||
          pDoc.querySelector('[role="main"]');
        const plainText = contentEl ? contentEl.textContent.replace(/\s+/g, " ").trim() : "";
        if (contentEl && plainText.length > 40) {
          const fileName =
            act.type === "assign" ? `Descriere_${act.name}.html` : `${act.name}.html`;
          const docHtml = utils.buildSavedHtmlDocument(act.name, act.url, contentEl.innerHTML);
          await this._saveBytes(subFolder, fileName, this.encoder.encode(docHtml));
          this.options.onLog(`📝 Pagină salvată: ${fileName}`, "#93c5fd");
        }
      }
    }

    async crawlCourses(selectedCourses) {
      this.stats.coursesTotal = selectedCourses.length;
      this.stats.startedAt = Date.now();
      this._emitProgress();

      for (let i = 0; i < selectedCourses.length; i++) {
        if (this.cancelled) break;
        await this._waitIfPaused();

        const course = selectedCourses[i];
        this.stats.currentCourse = course.name;
        this.stats.currentActivity = "Scanare secțiuni...";
        this._emitProgress();
        this.options.onLog(
          `=== Curs [${i + 1}/${selectedCourses.length}]: ${course.name} ===`,
          "#38bdf8"
        );

        try {
          const { res, controller } = await this._fetchWithRetry(course.url);
          let html = "";
          try {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            html = await res.text();
          } finally {
            this._activeControllers.delete(controller);
          }

          const doc = this.parser.parseFromString(html, "text/html");
          const sections = parseCourseSections(doc, course.url);

          for (const sec of sections) {
            if (this.cancelled) break;
            await this._waitIfPaused();

            const secPath = `${course.name}/${sec.name}`;
            const externalLinks = [];

            if (sec.directFiles.length > 0) {
              await this._runPool(sec.directFiles, (df) =>
                this.downloadPluginFile(df.url, secPath, df.label)
              );
            }

            for (const act of sec.activities) {
              if (this.cancelled) break;
              try {
                await this._handleActivity(act, secPath, externalLinks);
              } catch (actErr) {
                if (this.cancelled || (actErr && actErr.message === "CANCELLED")) break;
                this.options.onLog(
                  `✖ Eroare la ${act.name}: ${actErr.message || "eroare"}`,
                  "#f87171"
                );
              }
            }

            // Save summary Linkuri_Externe.html if section had external links
            if (this.options.saveExternalLinks && externalLinks.length > 0) {
              const listHtml =
                "<ul>" +
                externalLinks
                  .map(
                    (l) =>
                      `<li><strong>${utils.escapeHtml(l.name)}</strong>: <a href="${utils.escapeHtml(l.url)}" target="_blank" rel="noopener">${utils.escapeHtml(l.url)}</a></li>`
                  )
                  .join("\n") +
                "</ul>";
              const htmlDoc = utils.buildSavedHtmlDocument(
                `Linkuri externe — ${sec.name}`,
                course.url,
                listHtml
              );
              await this._saveBytes(
                secPath,
                "Linkuri_Externe.html",
                this.encoder.encode(htmlDoc)
              );
            }
          }

          if (this.options.mode === "zip-per-course") {
            await this._flushZipIfNeeded(true, course.name);
          }
        } catch (courseErr) {
          if (this.cancelled || (courseErr && courseErr.message === "CANCELLED")) break;
          this.options.onLog(
            `✖ Eroare la cursul ${course.name}: ${courseErr.message || "eroare"}`,
            "#f87171"
          );
        }

        this.stats.coursesDone = i + 1;
        this._emitProgress();
      }

      if (this.options.mode === "zip" && this.zip.fileCount > 0) {
        await this._flushZipIfNeeded(true);
      }

      return {
        stats: { ...this.stats, elapsedMs: Date.now() - this.stats.startedAt },
        failedItems: [...this.failedItems],
        newHistoryKeys: this.newHistoryKeys,
        cancelled: this.cancelled
      };
    }

    async retryFailed(items) {
      this.failedItems = [];
      this.cancelled = false;
      this.paused = false;
      await this._runPool(items, (item) =>
        this.downloadPluginFile(item.url, item.targetFolder, item.preferredName)
      );
      if ((this.options.mode === "zip" || this.options.mode === "zip-per-course") && this.zip.fileCount > 0) {
        await this._flushZipIfNeeded(true, `${this.options.rootFolderName}_retry`);
      }
      return {
        stats: { ...this.stats },
        failedItems: [...this.failedItems],
        newHistoryKeys: this.newHistoryKeys
      };
    }
  }

  const crawlerExports = {
    detectSesskeyFromDom,
    resolveSesskey,
    detectCurrentCourseId,
    getAllCourses,
    extractPluginLinks,
    extractExternalUrlFromModUrlDoc,
    parseCourseSections,
    canonicalFileKey,
    CourseCrawler
  };

  root.crawler = crawlerExports;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = crawlerExports;
  }
})();
