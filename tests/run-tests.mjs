import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const extDir = path.join(repoRoot, "extension");
const distDir = path.join(repoRoot, "dist");

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log("=== ELSE UTM Course Downloader — Automated Tests ===\n");

// 1. Validate manifest.json and referenced files
test("manifest.json is valid MV3 and all referenced files exist", () => {
  const manifestPath = path.join(extDir, "manifest.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.background?.service_worker);
  assert.ok(fs.existsSync(path.join(extDir, manifest.background.service_worker)));
  assert.ok(fs.existsSync(path.join(extDir, manifest.action.default_popup)));

  for (const iconPath of Object.values(manifest.icons)) {
    assert.ok(fs.existsSync(path.join(extDir, iconPath)), `Missing icon: ${iconPath}`);
  }
  for (const cs of manifest.content_scripts) {
    for (const jsFile of cs.js) {
      assert.ok(fs.existsSync(path.join(extDir, jsFile)), `Missing content script: ${jsFile}`);
    }
  }
});

// 2. Check JavaScript syntax of every JS file in extension/
test("All extension JS files pass Node syntax check (--check)", () => {
  const jsFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".js")) jsFiles.push(full);
    }
  }
  walk(extDir);
  assert.ok(jsFiles.length >= 6);
  for (const file of jsFiles) {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  }
});

// 3. Test lib/utils.js
const utils = require(path.join(extDir, "lib", "utils.js"));

test("utils.cleanName handles Windows reserved names, bad chars, and diacritics", () => {
  assert.equal(utils.cleanName("CON"), "_CON");
  assert.equal(utils.cleanName("nul.pdf"), "_nul.pdf");
  assert.equal(utils.cleanName("COM1.txt"), "_COM1.txt");
  assert.equal(utils.cleanName('Curs: "Programare" / Lab? *1*...'), "Curs_ _Programare_ _ Lab_ _1_");
  assert.equal(utils.cleanName("Încărcare șțăÂÎ.pdf"), "Încărcare șțăÂÎ.pdf");
  const longPdf = "a".repeat(120) + ".pdf";
  const shortened = utils.cleanName(longPdf, 60);
  assert.ok(shortened.length <= 60);
  assert.ok(shortened.endsWith(".pdf"), `Expected .pdf preserved, got: ${shortened}`);
});

test("utils.extractFilenameFromContentDisposition prioritizes RFC 5987 filename*=UTF-8''", () => {
  const cd = `attachment; filename="fallback.pdf"; filename*=UTF-8''Laborator%201%20%C8%99i%202.pdf`;
  assert.equal(utils.extractFilenameFromContentDisposition(cd), "Laborator 1 și 2.pdf");

  const cdSimple = `inline; filename="Curs 3.docx"`;
  assert.equal(utils.extractFilenameFromContentDisposition(cdSimple), "Curs 3.docx");
});

test("utils.ensureExtension infers missing extensions from MIME type", () => {
  assert.equal(utils.ensureExtension("Curs_1", "application/pdf; charset=binary"), "Curs_1.pdf");
  assert.equal(utils.ensureExtension("Curs_1.pdf", "application/pdf"), "Curs_1.pdf");
  assert.equal(
    utils.ensureExtension("Lab", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
    "Lab.docx"
  );
});

test("utils.sanitizeRelativePath prevents traversal and caps total path length", () => {
  const p = utils.sanitizeRelativePath("../Curs_1/../../Secțiunea 1/Subfolder", "fișier.pdf");
  assert.ok(!p.includes(".."));
  assert.equal(p, "Curs_1/Secțiunea 1/Subfolder/fișier.pdf");

  const deep = utils.sanitizeRelativePath(
    `${"CursFoarteLung".repeat(6)}/${"SectiuneFoarteLunga".repeat(6)}/${"ActivitateFoarteLunga".repeat(6)}`,
    `${"NumeFisierFoarteLung".repeat(6)}.pptx`,
    190
  );
  assert.ok(deep.length <= 190, `Path too long: ${deep.length}`);
  assert.ok(deep.endsWith(".pptx"));
});

test("utils.getFileCategory classifies common university file types", () => {
  assert.equal(utils.getFileCategory("curs.pdf"), "docs");
  assert.equal(utils.getFileCategory("tema.zip"), "archives");
  assert.equal(utils.getFileCategory("main.cpp"), "code");
  assert.equal(utils.getFileCategory("schema.pdsprj"), "code");
  assert.equal(utils.getFileCategory("diagrama.png"), "images");
  assert.equal(utils.getFileCategory("inregistrare.mp4"), "media");
});

// 4. Test lib/zip.js and validate archive integrity with Python zipfile!
const { SimpleZip } = require(path.join(extDir, "lib", "zip.js"));

test("SimpleZip creates valid UTF-8 ZIP verified by Python zipfile.testzip()", () => {
  const zip = new SimpleZip();
  const enc = new TextEncoder();
  const sampleText = "Salutare de la ELSE UTM! Diacritice: ă â î ș ț Ă Â Î Ș Ț\n";
  const sampleBin = new Uint8Array(4096);
  for (let i = 0; i < sampleBin.length; i++) sampleBin[i] = (i * 37) & 0xff;

  zip.addFile("Cursuri_ELSE_UTM/Programare C/Secțiunea 1/Descriere_șță.txt", enc.encode(sampleText));
  zip.addFile("Cursuri_ELSE_UTM/Programare C/Secțiunea 2/date_binare.bin", sampleBin);

  assert.equal(zip.fileCount, 2);
  const bytes = zip.generateUint8Array();
  const tmpZip = path.join(os.tmpdir(), `else-zip-test-${Date.now()}.zip`);
  fs.writeFileSync(tmpZip, bytes);

  try {
    const pyCheck = spawnSync(
      "python",
      [
        "-c",
        `
import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    bad = z.testzip()
    assert bad is None, f"Corrupt entry: {bad}"
    names = z.namelist()
    assert names == [
        "Cursuri_ELSE_UTM/Programare C/Secțiunea 1/Descriere_șță.txt",
        "Cursuri_ELSE_UTM/Programare C/Secțiunea 2/date_binare.bin"
    ], f"Unexpected names: {names}"
    txt = z.read(names[0]).decode('utf-8')
    assert "ă â î ș ț" in txt
    assert len(z.read(names[1])) == 4096
print("PYTHON_ZIP_OK")
        `,
        tmpZip
      ],
      { encoding: "utf8" }
    );
    assert.equal(pyCheck.status, 0, pyCheck.stderr || pyCheck.stdout);
    assert.ok(pyCheck.stdout.includes("PYTHON_ZIP_OK"));
  } finally {
    if (fs.existsSync(tmpZip)) fs.unlinkSync(tmpZip);
  }
});

// 4b. Test lib/crawler.js loads cleanly and canonicalFileKey works
const crawler = require(path.join(extDir, "lib", "crawler.js"));

test("crawler.canonicalFileKey normalizes forcedownload, hash, and timestamps", () => {
  const a = crawler.canonicalFileKey("https://else.fcim.utm.md/pluginfile.php/123/mod_resource/content/1/curs.pdf?forcedownload=1#page=2");
  const b = crawler.canonicalFileKey("https://else.fcim.utm.md/pluginfile.php/123/mod_resource/content/1/curs.pdf?time=99999");
  assert.equal(a, b);
  assert.equal(a, "https://else.fcim.utm.md/pluginfile.php/123/mod_resource/content/1/curs.pdf");
});

// 5. Verify built dist/ artifacts and test installer --silent + --uninstall on Windows
const exePath = path.join(distDir, "ELSE-Downloader-Setup.exe");
const distZipPath = path.join(distDir, "else-utm-downloader-extension.zip");

if (fs.existsSync(distZipPath)) {
  test("dist/else-utm-downloader-extension.zip is valid and contains manifest.json at root", () => {
    const pyCheck = spawnSync(
      "python",
      [
        "-c",
        `
import zipfile, sys
with zipfile.ZipFile(sys.argv[1], 'r') as z:
    assert z.testzip() is None
    names = set(z.namelist())
    for req in ["manifest.json", "background.js", "content.js", "panel.js", "lib/utils.js", "lib/zip.js", "lib/crawler.js", "popup/popup.html", "icons/icon128.png"]:
        assert req in names, f"Missing {req} in zip"
print("DIST_ZIP_OK")
        `,
        distZipPath
      ],
      { encoding: "utf8" }
    );
    assert.equal(pyCheck.status, 0, pyCheck.stderr || pyCheck.stdout);
    assert.ok(pyCheck.stdout.includes("DIST_ZIP_OK"));
  });
}

if (process.platform === "win32" && fs.existsSync(exePath)) {
  test("ELSE-Downloader-Setup.exe extracts cleanly (--silent) and uninstalls cleanly (--uninstall)", () => {
    const installRoot = path.join(process.env.LOCALAPPDATA, "ELSE-UTM-Downloader");
    const installedManifest = path.join(installRoot, "extension", "manifest.json");
    const wasAlreadyInstalled = fs.existsSync(installedManifest);

    execFileSync(exePath, ["--silent"], { stdio: "pipe" });
    assert.ok(fs.existsSync(installedManifest), "manifest.json was not extracted by .exe!");
    assert.ok(fs.existsSync(path.join(installRoot, "extension", "lib", "crawler.js")));
    assert.ok(fs.existsSync(path.join(installRoot, "extension", "icons", "icon128.png")));

    if (!wasAlreadyInstalled) {
      execFileSync(exePath, ["--uninstall"], { stdio: "pipe" });
      assert.ok(!fs.existsSync(installRoot), "Uninstall did not remove install folder!");
    }
  });
}

console.log(`\nDone: ${passed} tests passed.`);
