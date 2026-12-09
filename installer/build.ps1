$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$extDir   = Join-Path $repoRoot "extension"
$distDir  = Join-Path $repoRoot "dist"
$zipPath  = Join-Path $distDir "else-utm-downloader-extension.zip"
$exePath  = Join-Path $distDir "ELSE-Downloader-Setup.exe"
$csPath   = Join-Path $PSScriptRoot "Program.cs"
$icoPath  = Join-Path $PSScriptRoot "app.ico"

New-Item -ItemType Directory -Force -Path $distDir | Out-Null

# 1. Create clean extension.zip (preserving folder hierarchy cleanly with forward slashes)
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$archive = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
try {
    $files = Get-ChildItem -Path $extDir -Recurse -File
    foreach ($file in $files) {
        $relPath = $file.FullName.Substring($extDir.Length + 1).Replace('\', '/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $file.FullName,
            $relPath,
            [System.IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
} finally {
    $archive.Dispose()
}

Write-Host "[OK] Created extension archive: $zipPath ($((Get-Item $zipPath).Length) bytes)"

# 2. Locate Windows built-in C# compiler (.NET Framework 4.x)
$cscCandidates = @(
    "C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe",
    "C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe"
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $csc) {
    throw "Nu s-a gasit csc.exe (.NET Framework 4.x)."
}

# 3. Compile standalone Windows GUI Installer .exe with embedded extension.zip + app.ico
$cscArgs = @(
    "/nologo",
    "/codepage:65001",
    "/target:winexe",
    "/optimize+",
    "/out:$exePath",
    "/win32icon:$icoPath",
    "/resource:$zipPath,extension.zip",
    "/reference:System.dll",
    "/reference:System.Core.dll",
    "/reference:System.Drawing.dll",
    "/reference:System.Windows.Forms.dll",
    "/reference:System.IO.Compression.dll",
    "/reference:System.IO.Compression.FileSystem.dll",
    $csPath
)

& $csc @cscArgs
if ($LASTEXITCODE -ne 0) {
    throw "Compilarea ELSE-Downloader-Setup.exe a esuat (exit $LASTEXITCODE)."
}

Write-Host "[OK] Compiled Windows installer: $exePath ($((Get-Item $exePath).Length) bytes)"
