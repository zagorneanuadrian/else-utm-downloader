(() => {
  "use strict";

  const root = (globalThis.ElseDownloader = globalThis.ElseDownloader || {});

  const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;

  const MIME_EXTENSIONS = {
    "application/pdf": ".pdf",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.ms-powerpoint": ".ppt",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
    "application/vnd.ms-excel": ".xls",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.oasis.opendocument.text": ".odt",
    "application/vnd.oasis.opendocument.presentation": ".odp",
    "application/vnd.oasis.opendocument.spreadsheet": ".ods",
    "application/zip": ".zip",
    "application/x-zip-compressed": ".zip",
    "application/x-rar-compressed": ".rar",
    "application/vnd.rar": ".rar",
    "application/x-7z-compressed": ".7z",
    "application/gzip": ".gz",
    "application/x-tar": ".tar",
    "text/plain": ".txt",
    "text/html": ".html",
    "text/css": ".css",
    "text/csv": ".csv",
    "text/markdown": ".md",
    "application/json": ".json",
    "application/xml": ".xml",
    "text/xml": ".xml",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/svg+xml": ".svg",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/x-msvideo": ".avi",
    "video/x-matroska": ".mkv",
    "audio/mpeg": ".mp3",
    "audio/wav": ".wav",
    "audio/ogg": ".ogg"
  };

  const CATEGORY_EXTS = {
    docs: new Set([
      ".pdf", ".doc", ".docx", ".ppt", ".pptx", ".xls", ".xlsx",
      ".odt", ".odp", ".ods", ".rtf", ".txt", ".md", ".csv", ".epub", ".djvu", ".html", ".htm", ".url"
    ]),
    archives: new Set([".zip", ".rar", ".7z", ".tar", ".gz", ".bz2", ".xz", ".tgz"]),
    code: new Set([
      ".c", ".cpp", ".h", ".hpp", ".cs", ".java", ".py", ".js", ".ts", ".jsx", ".tsx",
      ".php", ".rb", ".go", ".rs", ".sql", ".json", ".xml", ".yaml", ".yml", ".sh", ".bat", ".ps1",
      ".css", ".scss", ".asm", ".v", ".vhd", ".m", ".r", ".ipynb", ".pdsprj", ".cct", ".dsn", ".ino"
    ]),
    images: new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico", ".tif", ".tiff"]),
    media: new Set([".mp4", ".mkv", ".avi", ".mov", ".webm", ".wmv", ".flv", ".mp3", ".wav", ".ogg", ".flac", ".m4a", ".aac"])
  };

  function cleanName(str, maxLen = 60, fallback = "Fara_Nume") {
    if (!str || typeof str !== "string") return fallback;

    let cleaned = str
      .replace(/[\r\n\t]+/g, " ")
      .replace(/[<>:"/\\|?*\x00-\x1F]/g, "_")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+/, "")
      .replace(/[. ]+$/, "");

    if (!cleaned) return fallback;

    if (cleaned.length > maxLen) {
      const dotIdx = cleaned.lastIndexOf(".");
      if (dotIdx > 0 && cleaned.length - dotIdx <= 10 && dotIdx < cleaned.length - 1) {
        const ext = cleaned.slice(dotIdx);
        const baseMax = Math.max(1, maxLen - ext.length);
        cleaned = cleaned.slice(0, baseMax).trim().replace(/[. ]+$/, "") + ext;
      } else {
        cleaned = cleaned.slice(0, maxLen).trim().replace(/[. ]+$/, "");
      }
    }

    if (!cleaned) return fallback;
    if (WINDOWS_RESERVED.test(cleaned)) {
      cleaned = "_" + cleaned;
    }
    return cleaned;
  }

  function safeDecodeURIComponent(str) {
    if (!str) return "";
    try {
      return decodeURIComponent(str);
    } catch {
      try {
        return decodeURIComponent(str.replace(/%(?![0-9A-Fa-f]{2})/g, "%25"));
      } catch {
        return str;
      }
    }
  }

  function extractFilenameFromContentDisposition(cd) {
    if (!cd || typeof cd !== "string") return null;

    // 1. Prefer RFC 5987 filename*=charset'lang'encoded-value
    const extMatch = cd.match(/filename\*\s*=\s*(?:UTF-8|utf-8)?''([^;\r\n]+)/i);
    if (extMatch && extMatch[1]) {
      const raw = extMatch[1].trim().replace(/^["']|["']$/g, "");
      const decoded = safeDecodeURIComponent(raw);
      if (decoded) return cleanName(decoded, 100);
    }

    // 2. Fallback to standard filename="..." or filename=...
    const stdMatch = cd.match(/filename\s*=\s*(?:"([^"\r\n]+)"|'([^'\r\n]+)'|([^;\r\n]+))/i);
    if (stdMatch) {
      const raw = (stdMatch[1] || stdMatch[2] || stdMatch[3] || "").trim();
      if (raw) return cleanName(safeDecodeURIComponent(raw), 100);
    }

    return null;
  }

  function getExtensionFromMime(contentType) {
    if (!contentType) return "";
    const mime = contentType.split(";")[0].trim().toLowerCase();
    return MIME_EXTENSIONS[mime] || "";
  }

  function ensureExtension(fileName, contentType) {
    const hasExt = /\.[A-Za-z0-9]{1,8}$/.test(fileName);
    if (hasExt) return fileName;
    const ext = getExtensionFromMime(contentType);
    return ext ? cleanName(fileName + ext, 100) : fileName;
  }

  function getFileNameFromUrl(url, fallbackName = "fisier", baseOrigin = "https://else.fcim.utm.md") {
    try {
      const u = new URL(url, baseOrigin);
      const parts = u.pathname.split("/").filter(Boolean);
      const rawLast = parts[parts.length - 1] || fallbackName;
      const decoded = safeDecodeURIComponent(rawLast);
      return cleanName(decoded, 100, cleanName(fallbackName, 100, "fisier"));
    } catch {
      return cleanName(fallbackName, 100, "fisier");
    }
  }

  function getExtension(fileName) {
    if (!fileName) return "";
    const idx = fileName.lastIndexOf(".");
    if (idx <= 0 || idx === fileName.length - 1) return "";
    return fileName.slice(idx).toLowerCase();
  }

  function getFileCategory(fileName) {
    const ext = getExtension(fileName);
    if (!ext) return "other";
    for (const [cat, set] of Object.entries(CATEGORY_EXTS)) {
      if (set.has(ext)) return cat;
    }
    return "other";
  }

  function sanitizeRelativePath(folderPath, fileName, maxTotalLen = 190) {
    const folders = String(folderPath || "")
      .replace(/\\/g, "/")
      .split("/")
      .map((p) => p.trim())
      .filter((p) => p && p !== "." && p !== "..")
      .map((p) => cleanName(p, 55, "Folder"));

    let cleanFile = cleanName(fileName || "fisier", 95, "fisier");
    let full = [...folders, cleanFile].join("/");

    // Keep total relative path within safe Windows MAX_PATH limits
    if (full.length > maxTotalLen && folders.length > 0) {
      const budgetForFolders = Math.max(40, maxTotalLen - cleanFile.length - folders.length);
      const perFolder = Math.max(16, Math.floor(budgetForFolders / folders.length));
      const trimmedFolders = folders.map((f) => cleanName(f, perFolder, "Folder"));
      full = [...trimmedFolders, cleanFile].join("/");
    }

    if (full.length > maxTotalLen) {
      const lastSlash = full.lastIndexOf("/");
      const dirPart = lastSlash >= 0 ? full.slice(0, lastSlash) : "";
      const remaining = Math.max(16, maxTotalLen - dirPart.length - 1);
      cleanFile = cleanName(cleanFile, remaining, "fisier");
      full = dirPart ? `${dirPart}/${cleanFile}` : cleanFile;
    }

    return full;
  }

  function resolveUrl(rawUrl, baseUrl) {
    if (!rawUrl) return null;
    try {
      const u = new URL(rawUrl, baseUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") return null;
      return u.href;
    } catch {
      return null;
    }
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    let idx = 0;
    let val = bytes;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx++;
    }
    return `${val < 10 && idx > 0 ? val.toFixed(2) : val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
  }

  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms < 0) return "0s";
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function buildSavedHtmlDocument(title, sourceUrl, innerHtml) {
    const safeTitle = escapeHtml(title);
    const safeUrl = escapeHtml(sourceUrl || "");
    return `<!DOCTYPE html>
<html lang="ro">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; max-width: 960px; margin: 24px auto; padding: 0 20px 40px; line-height: 1.6; color: #0f172a; background: #f8fafc; }
    .else-meta { background: #e2e8f0; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; font-size: 13px; color: #334155; }
    .else-meta a { color: #0284c7; word-break: break-all; }
    .else-content { background: #ffffff; padding: 24px; border-radius: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
    img { max-width: 100%; height: auto; }
    pre, code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; overflow-x: auto; }
    table { border-collapse: collapse; width: 100%; margin: 12px 0; }
    th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; }
  </style>
</head>
<body>
  <div class="else-meta">
    <strong>${safeTitle}</strong><br>
    Sursă ELSE: <a href="${safeUrl}" target="_blank" rel="noopener">${safeUrl}</a><br>
    Salvat la: ${escapeHtml(new Date().toLocaleString("ro-RO"))}
  </div>
  <main class="else-content">
    ${innerHtml}
  </main>
</body>
</html>`;
  }

  function buildInternetShortcut(url) {
    return `[InternetShortcut]\r\nURL=${url}\r\n`;
  }

  function uint8ToBase64(uint8) {
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < uint8.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, uint8.subarray(i, i + chunkSize));
    }
    return btoa(binary);
  }

  const utils = {
    cleanName,
    safeDecodeURIComponent,
    extractFilenameFromContentDisposition,
    getExtensionFromMime,
    ensureExtension,
    getFileNameFromUrl,
    getExtension,
    getFileCategory,
    sanitizeRelativePath,
    resolveUrl,
    formatBytes,
    formatDuration,
    escapeHtml,
    buildSavedHtmlDocument,
    buildInternetShortcut,
    uint8ToBase64
  };

  root.utils = utils;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = utils;
  }
})();
