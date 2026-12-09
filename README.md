# 📥 ELSE UTM — Course Downloader (Extensie Browser)

Extensie **Manifest V3** pentru **Brave, Google Chrome, Microsoft Edge, Vivaldi și Opera** care descarcă automat și organizat toate cursurile, laboratoarele, folderele, cărțile, paginile text și linkurile externe de pe platforma **ELSE UTM** (`else.fcim.utm.md` și alte instanțe Moodle).

Nu mai trebuie să deschizi consola și să dai paste la script de fiecare dată — ai buton direct pe pagina ELSE și în bara de extensii a browserului!

---

## ⚡ Instalare Super Simplă (Windows — `.exe`)

👉 **[Descarcă direct `ELSE-Downloader-Setup.exe` (v1.0.0)](https://github.com/zagorneanuadrian/else-utm-downloader/releases/latest/download/ELSE-Downloader-Setup.exe)** *(~78 KB, cod sursă 100% open-source în `installer/Program.cs`)*

1. Pornește `ELSE-Downloader-Setup.exe`, alege browserul (ex: **Brave Browser** — detectat automat) și apasă **Instalează Extensia**.
2. Instalatorul extrage extensia într-un folder permanent (`%LOCALAPPDATA%\ELSE-UTM-Downloader\extension`), copiază calea în clipboard și deschide automat `brave://extensions` (sau `chrome://extensions`).
3. În pagina de extensii (doar 2 clicuri):
   - Activează **Developer mode** (colțul dreapta-sus).
   - Apasă **Load unpacked** → **`Ctrl + V`** → **Select Folder** *(sau trage folderul `extension` direct pe pagina browserului)*.

> 💡 Dacă Windows SmartScreen afișează un avertisment (fiind un executabil open-source fără certificat comercial plătit), apasă **More info → Run anyway** — sau poți compila tu însuți `.exe`-ul din surse cu `.\installer\build.ps1`.

### Instalare manuală (macOS / Linux / Windows fără `.exe`)
1. Descarcă **[`else-utm-downloader-extension.zip`](https://github.com/zagorneanuadrian/else-utm-downloader/releases/latest/download/else-utm-downloader-extension.zip)** (sau din pagina **[Releases](https://github.com/zagorneanuadrian/else-utm-downloader/releases/latest)**) și dezarhivează-l într-un folder permanent.
2. Deschide `brave://extensions` (sau `chrome://extensions` / `edge://extensions`), activează **Developer mode**, apasă **Load unpacked** și selectează folderul dezarhivat.

---

## ✨ Ce aduce nou față de scriptul inițial de consolă

| Funcționalitate | Script consolă vechi | Extensia ELSE Downloader |
|---|---|---|
| **Lansare** | Paste manual în DevTools | 1 clic din bara browserului sau buton flotant pe ELSE |
| **Viteză descărcare** | 1 fișier pe rând (secvențial) | **Descărcare paralelă configurabilă (1–8 fire)** + retry automat |
| **Control live** | Nu se putea opri / pune pauză | **Pauză / Continuă / Oprește**, bară de progres, volum live & **Reîncearcă eșuatele** |
| **Moduri de salvare** | `.ZIP` unic sau `showDirectoryPicker` (blocat în Brave) | **4 moduri**: 1 `.ZIP` total (cu auto-split > 1.1 GB), **1 `.ZIP` per curs**, **Direct în `Downloads/Cursuri_ELSE_UTM/` nativ în Brave**, sau Folder personalizat |
| **Cursul curent** | Trebuia să debifezi restul manual | **Buton rapid „⚡ Descarcă doar cursul curent”** + Căutare + Tab-uri (*Toate / Active / Favorite / Trecute*) |
| **Descărcare incrementală** | Descarcă tot de la capăt mereu | **Sari peste fișierele deja descărcate** (salvat local în browser) |
| **Filtre** | Fără filtre | Filtru după **tip de fișier** (Documente, Arhive, Cod, Imagini, Video/Audio) + **limită maximă de MB** (sari automat peste videoclipuri uriașe) |
| **Activități Moodle suportate** | Pagini, resurse, foldere (erori CORS la `/mod/url`, 1 capitol la `/mod/book`, pierdea descrierea la laboratoare cu atașament) | **Suport complet**: Resurse, Foldere (cu subfoldere), **Laboratoare (atașamente + descrierea `.html`)**, **Cărți (toate capitolele)**, **Linkuri externe (`.url` + `Linkuri_Externe.html`, fără erori CORS)**, opțional **Forumuri/Anunțuri** |
| **Compatibilitate Windows** | Fără limită MAX_PATH / nume rezervate | Protecție nume rezervate Windows (`CON`, `NUL`, `COM1`...), limitare inteligentă cale, RFC 5987 `filename*=UTF-8''`, date reale în ZIP, diacritice `ă â î ș ț` |
| **Izolare vizuală** | Injectat direct în DOM-ul ELSE | **Shadow DOM izolat**, fereastră mutabilă (drag & drop) și minimizabilă |

---

## 🛠️ Structura proiectului

```text
else-utm-downloader/
├── extension/              # Codul extensiei Chrome/Brave/Edge (Manifest V3)
│   ├── manifest.json
│   ├── background.js       # Service Worker (chrome.downloads, MAIN-world sesskey fallback)
│   ├── content.js          # Buton flotant pe paginile ELSE / Moodle
│   ├── panel.js            # Interfața Shadow DOM completă
│   ├── popup/              # Popup-ul din bara de extensii
│   ├── lib/
│   │   ├── utils.js        # Sanitizare Windows/MAX_PATH, RFC 5987, MIME, formatare
│   │   ├── zip.js          # Generator ZIP UTF-8 fără dependențe cu date DOS reale
│   │   └── crawler.js      # Motorul de scanare Moodle + coadă paralelă + retry
│   └── icons/
├── installer/
│   ├── Program.cs          # Codul sursă C# al instalatorului Windows (.exe)
│   ├── app.ico
│   └── build.ps1           # Script de compilare (folosește csc.exe inclus în Windows)
├── tests/
│   └── run-tests.mjs       # Teste automate (utils, integritate ZIP via Python zipfile, .exe)
└── .github/workflows/
    └── release.yml         # Build & Release automat pe GitHub Actions
```

## 🧪 Compilare și testare locală (Windows)

```powershell
# 1. Construiește arhiva extensiei și ELSE-Downloader-Setup.exe (nu necesită Visual Studio!)
.\installer\build.ps1

# 2. Rulează testele automate
node tests\run-tests.mjs
```

## 🔒 Confidențialitate

Extensia rulează **100% local în browserul tău**. Nu trimite date, parole, cookie-uri sau fișiere către niciun server extern — comunică exclusiv cu platforma ELSE pe care ești deja autentificat.

## 📄 Licență

[MIT](LICENSE)
