(() => {
  "use strict";

  const root = (globalThis.ElseDownloader = globalThis.ElseDownloader || {});

  const crcTable = (() => {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(uint8) {
    let crc = 0xffffffff;
    for (let i = 0; i < uint8.length; i++) {
      crc = crcTable[(crc ^ uint8[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toDosDateTime(date = new Date()) {
    const year = Math.max(1980, Math.min(2107, date.getFullYear()));
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const seconds = Math.floor(date.getSeconds() / 2);

    const dosTime = (hours << 11) | (minutes << 5) | seconds;
    const dosDate = ((year - 1980) << 9) | (month << 5) | day;
    return { dosTime, dosDate };
  }

  class SimpleZip {
    constructor() {
      this.files = [];
      this.totalBytes = 0;
      this._encoder = new TextEncoder();
    }

    addFile(path, uint8Data, date = new Date()) {
      const data = uint8Data instanceof Uint8Array ? uint8Data : new Uint8Array(uint8Data);
      const normalizedPath = String(path)
        .replace(/^\/+/, "")
        .replace(/\\/g, "/")
        .replace(/\/+/g, "/");
      const nameBytes = this._encoder.encode(normalizedPath);
      this.files.push({
        path: normalizedPath,
        nameBytes,
        data,
        crc: crc32(data),
        date
      });
      this.totalBytes += data.byteLength + nameBytes.byteLength * 2 + 76;
    }

    get fileCount() {
      return this.files.length;
    }

    getEstimatedSize() {
      return this.totalBytes + 22;
    }

    clear() {
      this.files = [];
      this.totalBytes = 0;
    }

    generateParts() {
      const parts = [];
      const centralDir = [];
      let offset = 0;

      for (const file of this.files) {
        const { nameBytes, data, crc, date } = file;
        const size = data.byteLength;
        const { dosTime, dosDate } = toDosDateTime(date);

        const localHeader = new Uint8Array(30 + nameBytes.byteLength);
        const lv = new DataView(localHeader.buffer);
        lv.setUint32(0, 0x04034b50, true); // Local file header signature
        lv.setUint16(4, 20, true);         // Version needed to extract (2.0)
        lv.setUint16(6, 0x0800, true);     // UTF-8 filename flag
        lv.setUint16(8, 0, true);          // Compression method: STORE (0)
        lv.setUint16(10, dosTime, true);   // Last mod file time
        lv.setUint16(12, dosDate, true);   // Last mod file date
        lv.setUint32(14, crc, true);       // CRC-32
        lv.setUint32(18, size, true);      // Compressed size
        lv.setUint32(22, size, true);      // Uncompressed size
        lv.setUint16(26, nameBytes.byteLength, true);
        lv.setUint16(28, 0, true);         // Extra field length
        localHeader.set(nameBytes, 30);

        const cdHeader = new Uint8Array(46 + nameBytes.byteLength);
        const cv = new DataView(cdHeader.buffer);
        cv.setUint32(0, 0x02014b50, true); // Central directory header signature
        cv.setUint16(4, 20, true);         // Version made by
        cv.setUint16(6, 20, true);         // Version needed to extract
        cv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
        cv.setUint16(10, 0, true);         // Compression method: STORE
        cv.setUint16(12, dosTime, true);
        cv.setUint16(14, dosDate, true);
        cv.setUint32(16, crc, true);
        cv.setUint32(20, size, true);
        cv.setUint32(24, size, true);
        cv.setUint16(28, nameBytes.byteLength, true);
        cv.setUint16(30, 0, true);         // Extra field length
        cv.setUint16(32, 0, true);         // File comment length
        cv.setUint16(34, 0, true);         // Disk number start
        cv.setUint16(36, 0, true);         // Internal file attributes
        cv.setUint32(38, 0, true);         // External file attributes
        cv.setUint32(42, offset, true);    // Relative offset of local header
        cdHeader.set(nameBytes, 46);

        parts.push(localHeader, data);
        centralDir.push(cdHeader);
        offset += localHeader.byteLength + size;
      }

      let cdSize = 0;
      for (const cd of centralDir) {
        parts.push(cd);
        cdSize += cd.byteLength;
      }

      const eocd = new Uint8Array(22);
      const ev = new DataView(eocd.buffer);
      ev.setUint32(0, 0x06054b50, true); // End of central directory signature
      ev.setUint16(4, 0, true);          // Number of this disk
      ev.setUint16(6, 0, true);          // Disk where central dir starts
      ev.setUint16(8, this.files.length, true);
      ev.setUint16(10, this.files.length, true);
      ev.setUint32(12, cdSize, true);
      ev.setUint32(16, offset, true);
      ev.setUint16(20, 0, true);         // Comment length
      parts.push(eocd);

      return parts;
    }

    generateBlob() {
      return new Blob(this.generateParts(), { type: "application/zip" });
    }

    generateUint8Array() {
      const parts = this.generateParts();
      const totalLength = parts.reduce((acc, p) => acc + p.byteLength, 0);
      const out = new Uint8Array(totalLength);
      let pos = 0;
      for (const p of parts) {
        out.set(p, pos);
        pos += p.byteLength;
      }
      return out;
    }
  }

  root.SimpleZip = SimpleZip;
  root.crc32 = crc32;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = { SimpleZip, crc32, toDosDateTime };
  }
})();
