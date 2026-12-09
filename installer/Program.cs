using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

[assembly: AssemblyTitle("ELSE UTM Course Downloader - Instalator")]
[assembly: AssemblyDescription("Instalator rapid pentru extensia ELSE UTM Course Downloader (Brave, Chrome, Edge)")]
[assembly: AssemblyProduct("ELSE UTM Course Downloader")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

namespace ElseDownloaderInstaller
{
    internal class BrowserInfo
    {
        public string Name;
        public string ExePath;
        public string ExtensionsUrl;

        public override string ToString()
        {
            return Name;
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        internal static readonly string InstallRoot = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "ELSE-UTM-Downloader"
        );

        internal static readonly string ExtensionDir = Path.Combine(InstallRoot, "extension");

        [STAThread]
        static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }

            // Optional CLI flags for scripting / silent tests
            if (args != null && args.Length > 0)
            {
                string arg0 = args[0].ToLowerInvariant();
                if (arg0 == "--silent" || arg0 == "/s")
                {
                    ExtractExtension();
                    return;
                }
                if (arg0 == "--uninstall" || arg0 == "/u")
                {
                    UninstallExtension();
                    return;
                }
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new InstallerForm());
        }

        internal static bool IsAlreadyInstalled()
        {
            return File.Exists(Path.Combine(ExtensionDir, "manifest.json"));
        }

        internal static void ExtractExtension()
        {
            Directory.CreateDirectory(InstallRoot);

            string tempDir = Path.Combine(InstallRoot, "extension_new_" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(tempDir);

            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("extension.zip"))
            {
                if (stream == null)
                {
                    throw new InvalidOperationException("Resursa încorporată extension.zip nu a fost găsită.");
                }

                using (ZipArchive archive = new ZipArchive(stream, ZipArchiveMode.Read))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        string rel = entry.FullName.Replace('/', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
                        if (string.IsNullOrEmpty(rel)) continue;

                        string destPath = Path.GetFullPath(Path.Combine(tempDir, rel));
                        string fullRoot = Path.GetFullPath(tempDir) + Path.DirectorySeparatorChar;
                        if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                        {
                            throw new InvalidOperationException("Cale invalidă în arhivă: " + entry.FullName);
                        }

                        if (entry.FullName.EndsWith("/") || string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destPath);
                        }
                        else
                        {
                            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                            entry.ExtractToFile(destPath, true);
                        }
                    }
                }
            }

            // Copy updated files cleanly into ExtensionDir (preserving directory identity so Chrome keeps extension ID!)
            Directory.CreateDirectory(ExtensionDir);
            CopyDirectoryOverwrite(tempDir, ExtensionDir);
            try { Directory.Delete(tempDir, true); } catch { }
        }

        private static void CopyDirectoryOverwrite(string sourceDir, string targetDir)
        {
            Directory.CreateDirectory(targetDir);
            foreach (string file in Directory.GetFiles(sourceDir))
            {
                string dest = Path.Combine(targetDir, Path.GetFileName(file));
                File.Copy(file, dest, true);
            }
            foreach (string sub in Directory.GetDirectories(sourceDir))
            {
                string dest = Path.Combine(targetDir, Path.GetFileName(sub));
                CopyDirectoryOverwrite(sub, dest);
            }
        }

        internal static void UninstallExtension()
        {
            if (Directory.Exists(InstallRoot))
            {
                Directory.Delete(InstallRoot, true);
            }
        }

        internal static List<BrowserInfo> DetectBrowsers()
        {
            var found = new List<BrowserInfo>();
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
            string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);

            TryAddBrowser(found, "Brave Browser", "brave://extensions", new[]
            {
                Path.Combine(pf, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(pf86, @"BraveSoftware\Brave-Browser\Application\brave.exe"),
                Path.Combine(local, @"BraveSoftware\Brave-Browser\Application\brave.exe")
            });

            TryAddBrowser(found, "Google Chrome", "chrome://extensions", new[]
            {
                Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(local, @"Google\Chrome\Application\chrome.exe")
            });

            TryAddBrowser(found, "Microsoft Edge", "edge://extensions", new[]
            {
                Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe")
            });

            TryAddBrowser(found, "Vivaldi", "vivaldi://extensions", new[]
            {
                Path.Combine(local, @"Vivaldi\Application\vivaldi.exe"),
                Path.Combine(pf, @"Vivaldi\Application\vivaldi.exe")
            });

            TryAddBrowser(found, "Opera", "opera://extensions", new[]
            {
                Path.Combine(local, @"Programs\Opera\opera.exe"),
                Path.Combine(local, @"Programs\Opera GX\opera.exe")
            });

            return found;
        }

        private static void TryAddBrowser(List<BrowserInfo> list, string name, string extUrl, string[] paths)
        {
            foreach (string p in paths)
            {
                if (!string.IsNullOrEmpty(p) && File.Exists(p))
                {
                    list.Add(new BrowserInfo { Name = name, ExePath = p, ExtensionsUrl = extUrl });
                    return;
                }
            }
        }
    }

    internal class InstallerForm : Form
    {
        private static readonly Color BgDark = Color.FromArgb(15, 23, 42);
        private static readonly Color CardBg = Color.FromArgb(30, 41, 59);
        private static readonly Color BorderCol = Color.FromArgb(51, 65, 85);
        private static readonly Color AccentBlue = Color.FromArgb(37, 99, 235);
        private static readonly Color AccentSky = Color.FromArgb(56, 189, 248);
        private static readonly Color AccentGreen = Color.FromArgb(5, 150, 105);
        private static readonly Color TextPrimary = Color.FromArgb(248, 250, 252);
        private static readonly Color TextMuted = Color.FromArgb(148, 163, 184);

        private ComboBox _browserCombo;
        private Button _btnInstall;
        private Button _btnUninstall;
        private Label _lblStatus;
        private Panel _stepsCard;
        private TextBox _txtPath;
        private CheckBox _chkTopMost;
        private List<BrowserInfo> _browsers;

        public InstallerForm()
        {
            this.Text = "ELSE UTM Course Downloader - Instalator v1.0";
            this.ClientSize = new Size(560, 520);
            this.FormBorderStyle = FormBorderStyle.FixedSingle;
            this.MaximizeBox = false;
            this.StartPosition = FormStartPosition.CenterScreen;
            this.BackColor = BgDark;
            this.ForeColor = TextPrimary;
            this.Font = new Font("Segoe UI", 9.5f);

            try
            {
                this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            _browsers = Program.DetectBrowsers();
            BuildUi();
            RefreshInstallState();
        }

        private void BuildUi()
        {
            // Header banner
            Panel header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 86,
                BackColor = Color.FromArgb(11, 18, 32)
            };
            header.Paint += (s, e) =>
            {
                using (var brush = new LinearGradientBrush(
                    header.ClientRectangle,
                    Color.FromArgb(11, 18, 32),
                    Color.FromArgb(23, 37, 84),
                    LinearGradientMode.Horizontal))
                {
                    e.Graphics.FillRectangle(brush, header.ClientRectangle);
                }
                using (var pen = new Pen(Color.FromArgb(30, 58, 138), 1))
                {
                    e.Graphics.DrawLine(pen, 0, header.Height - 1, header.Width, header.Height - 1);
                }
            };

            Label title = new Label
            {
                Text = "ELSE UTM - Course Downloader",
                Font = new Font("Segoe UI", 15f, FontStyle.Bold),
                ForeColor = TextPrimary,
                BackColor = Color.Transparent,
                AutoSize = true,
                Location = new Point(22, 16)
            };
            Label subtitle = new Label
            {
                Text = "Extensie pentru descărcarea rapidă a cursurilor de pe ELSE UTM",
                Font = new Font("Segoe UI", 9.5f),
                ForeColor = AccentSky,
                BackColor = Color.Transparent,
                AutoSize = true,
                Location = new Point(23, 48)
            };
            header.Controls.Add(title);
            header.Controls.Add(subtitle);
            this.Controls.Add(header);

            // Browser selector card
            Panel browserCard = CreateCard(22, 104, 516, 86);
            Label lblBrowser = new Label
            {
                Text = "Alege browserul în care instalezi extensia:",
                ForeColor = TextPrimary,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(14, 12)
            };
            _browserCombo = new ComboBox
            {
                DropDownStyle = ComboBoxStyle.DropDownList,
                Location = new Point(14, 40),
                Width = 310,
                BackColor = BgDark,
                ForeColor = TextPrimary,
                FlatStyle = FlatStyle.Flat
            };

            if (_browsers.Count > 0)
            {
                foreach (var b in _browsers) _browserCombo.Items.Add(b);
                _browserCombo.SelectedIndex = 0;
            }
            else
            {
                _browserCombo.Items.Add("Manual (Brave / Chrome / Edge)");
                _browserCombo.SelectedIndex = 0;
            }

            _chkTopMost = new CheckBox
            {
                Text = "Păstrează fereastra deasupra",
                ForeColor = TextMuted,
                AutoSize = true,
                Location = new Point(332, 43),
                Checked = false
            };
            _chkTopMost.CheckedChanged += (s, e) => { this.TopMost = _chkTopMost.Checked; };

            browserCard.Controls.Add(lblBrowser);
            browserCard.Controls.Add(_browserCombo);
            browserCard.Controls.Add(_chkTopMost);
            this.Controls.Add(browserCard);

            // Primary action buttons
            _btnInstall = new Button
            {
                Text = "Instalează Extensia",
                Location = new Point(22, 204),
                Size = new Size(370, 44),
                BackColor = AccentBlue,
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 11f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            _btnInstall.FlatAppearance.BorderSize = 0;
            _btnInstall.Click += OnInstallClicked;

            _btnUninstall = new Button
            {
                Text = "Dezinstalează",
                Location = new Point(402, 204),
                Size = new Size(136, 44),
                BackColor = Color.FromArgb(51, 65, 85),
                ForeColor = Color.FromArgb(248, 113, 113),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            _btnUninstall.FlatAppearance.BorderSize = 0;
            _btnUninstall.Click += OnUninstallClicked;

            this.Controls.Add(_btnInstall);
            this.Controls.Add(_btnUninstall);

            // Status label
            _lblStatus = new Label
            {
                Location = new Point(22, 258),
                Size = new Size(516, 24),
                ForeColor = AccentSky,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Text = "Pregătit pentru instalare."
            };
            this.Controls.Add(_lblStatus);

            // 2-step guide card
            _stepsCard = CreateCard(22, 288, 516, 212);

            Label lblGuideTitle = new Label
            {
                Text = "Activare în browser (doar 2 pași — 10 secunde):",
                ForeColor = Color.FromArgb(253, 224, 71),
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(14, 12)
            };

            Label lblSteps = new Label
            {
                Text =
                    "1. În pagina de extensii deschisă, activează 'Developer mode' (colțul dreapta-sus).\r\n" +
                    "2. Apasă 'Load unpacked' → apasă Ctrl + V (calea e deja copiată!) → Select Folder.\r\n" +
                    "   (Sau apasă 'Deschide Folderul' și trage folderul 'extension' direct pe pagina browserului!)",
                ForeColor = TextPrimary,
                Font = new Font("Segoe UI", 9.1f),
                Location = new Point(14, 38),
                Size = new Size(488, 66)
            };

            Label lblPathTitle = new Label
            {
                Text = "Folder extensie instalat permanent:",
                ForeColor = TextMuted,
                Font = new Font("Segoe UI", 8.5f),
                AutoSize = true,
                Location = new Point(14, 108)
            };

            _txtPath = new TextBox
            {
                Text = Program.ExtensionDir,
                ReadOnly = true,
                BackColor = BgDark,
                ForeColor = AccentSky,
                BorderStyle = BorderStyle.FixedSingle,
                Font = new Font("Consolas", 9f),
                Location = new Point(14, 128),
                Width = 488
            };

            Button btnCopy = CreateSmallButton("Copiază calea", 14, 162, 118);
            btnCopy.Click += (s, e) => CopyPathToClipboard();

            Button btnFolder = CreateSmallButton("Deschide Folderul", 140, 162, 132);
            btnFolder.Click += (s, e) =>
            {
                if (Directory.Exists(Program.InstallRoot))
                {
                    Process.Start("explorer.exe", string.Format("/select,\"{0}\"", Program.ExtensionDir));
                }
            };

            Button btnOpenExt = CreateSmallButton("Pagina Extensii", 280, 162, 114);
            btnOpenExt.Click += (s, e) => OpenSelectedBrowserExtensions();

            Button btnOpenElse = CreateSmallButton("Deschide ELSE", 402, 162, 100);
            btnOpenElse.BackColor = AccentGreen;
            btnOpenElse.ForeColor = Color.White;
            btnOpenElse.Click += (s, e) =>
            {
                try { Process.Start("https://else.fcim.utm.md/my/"); } catch { }
            };

            _stepsCard.Controls.Add(lblGuideTitle);
            _stepsCard.Controls.Add(lblSteps);
            _stepsCard.Controls.Add(lblPathTitle);
            _stepsCard.Controls.Add(_txtPath);
            _stepsCard.Controls.Add(btnCopy);
            _stepsCard.Controls.Add(btnFolder);
            _stepsCard.Controls.Add(btnOpenExt);
            _stepsCard.Controls.Add(btnOpenElse);

            this.Controls.Add(_stepsCard);
        }

        private Panel CreateCard(int x, int y, int w, int h)
        {
            Panel p = new Panel
            {
                Location = new Point(x, y),
                Size = new Size(w, h),
                BackColor = CardBg
            };
            p.Paint += (s, e) =>
            {
                using (var pen = new Pen(BorderCol, 1))
                {
                    e.Graphics.DrawRectangle(pen, 0, 0, p.Width - 1, p.Height - 1);
                }
            };
            return p;
        }

        private Button CreateSmallButton(string text, int x, int y, int w)
        {
            Button b = new Button
            {
                Text = text,
                Location = new Point(x, y),
                Size = new Size(w, 32),
                BackColor = Color.FromArgb(51, 65, 85),
                ForeColor = TextPrimary,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.8f, FontStyle.Bold),
                Cursor = Cursors.Hand
            };
            b.FlatAppearance.BorderSize = 0;
            return b;
        }

        private void RefreshInstallState(bool updateStatus = true)
        {
            bool installed = Program.IsAlreadyInstalled();
            _btnInstall.Text = installed ? "Actualizează și Deschide Extensiile" : "Instalează Extensia";
            _btnUninstall.Enabled = installed;
            if (!updateStatus) return;

            if (installed)
            {
                _lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
                _lblStatus.Text = "Extensia este deja extrasă local. Poți actualiza sau deschide browserul.";
            }
            else
            {
                _lblStatus.ForeColor = AccentSky;
                _lblStatus.Text = "Apasă 'Instalează Extensia' pentru a extrage fișierele și a deschide browserul.";
            }
        }

        private void CopyPathToClipboard()
        {
            try
            {
                Clipboard.SetText(Program.ExtensionDir);
                _lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
                _lblStatus.Text = "Calea a fost copiată în Clipboard! Apasă Ctrl+V în fereastra Load unpacked.";
            }
            catch { }
        }

        private void OpenSelectedBrowserExtensions()
        {
            BrowserInfo selected = _browserCombo.SelectedItem as BrowserInfo;
            if (selected != null && File.Exists(selected.ExePath))
            {
                try
                {
                    Process.Start(selected.ExePath, selected.ExtensionsUrl);
                    return;
                }
                catch { }
            }
            try { Process.Start("chrome://extensions"); } catch { }
        }

        private void OnInstallClicked(object sender, EventArgs e)
        {
            try
            {
                _btnInstall.Enabled = false;
                _lblStatus.ForeColor = Color.FromArgb(253, 224, 71);
                _lblStatus.Text = "Se extrag fișierele extensiei...";
                Application.DoEvents();

                Program.ExtractExtension();
                CopyPathToClipboard();
                _chkTopMost.Checked = true;
                OpenSelectedBrowserExtensions();

                RefreshInstallState(false);
                _lblStatus.ForeColor = Color.FromArgb(52, 211, 153);
                _lblStatus.Text = "GATA! Calea e copiată în Clipboard. Urmează cei 2 pași de mai jos!";
            }
            catch (Exception ex)
            {
                _lblStatus.ForeColor = Color.FromArgb(248, 113, 113);
                _lblStatus.Text = "Eroare la instalare: " + ex.Message;
                MessageBox.Show(ex.Message, "Eroare instalare", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                _btnInstall.Enabled = true;
            }
        }

        private void OnUninstallClicked(object sender, EventArgs e)
        {
            var confirm = MessageBox.Show(
                "Vrei să ștergi fișierele locale ale extensiei din:\n" + Program.InstallRoot + "\n\n(Șterge apoi extensia și din pagina de extensii a browserului.)",
                "Confirmare dezinstalare",
                MessageBoxButtons.YesNo,
                MessageBoxIcon.Question
            );
            if (confirm != DialogResult.Yes) return;

            try
            {
                Program.UninstallExtension();
                RefreshInstallState(false);
                _lblStatus.ForeColor = Color.FromArgb(251, 191, 36);
                _lblStatus.Text = "Fișierele extensiei au fost șterse.";
            }
            catch (Exception ex)
            {
                MessageBox.Show("Nu s-au putut șterge fișierele: " + ex.Message, "Eroare", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }
}
