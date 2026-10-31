"""Package the two Envy apps as desktop-window downloads (no browser tabs).

Each ZIP contains:
  - EnvyCamera.html / EnvyViewer.html  (the full offline app)
  - Launch-*-App.bat                   (starts a tiny localhost server and opens
                                        the app in its own desktop window)
  - Start-EnvyApp.ps1                  (picks a port, launches browser + server)
  - Serve-EnvyApp.ps1                  (tiny static HTTP server for the HTML)
  - README.txt                         (install steps for PC + Android + iPhone)

Camera access is deliberately served over http://127.0.0.1 instead of a
file:// URL: Chromium-based browsers routinely block getUserMedia on file://
origins, which previously made the camera app fall back to the synthetic feed.

Run:  python scripts/make_desktop_zips.py
"""
import pathlib, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / "public" / "downloads"

# Tiny static server. Runs as its own hidden PowerShell process so it cannot
# block or outlive the launcher; the launcher kills it when the window closes.
PS_SERVER = r'''param(
  [Parameter(Mandatory = $true)][int]$Port,
  [Parameter(Mandatory = $true)][string]$File
)
$ErrorActionPreference = "Continue"
$bytes = [IO.File]::ReadAllBytes($File)
$name = Split-Path -Leaf $File
$listener = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $Port)
$listener.Start()
try {
  while ($true) {
    $client = $null
    try {
      $client = $listener.AcceptTcpClient()
      $stream = $client.GetStream()
      $reader = [IO.StreamReader]::new($stream)
      $line = $reader.ReadLine()
      while ($true) {
        $h = $reader.ReadLine()
        if ($null -eq $h -or $h -eq "") { break }
      }
      $target = ""
      if ($line) {
        $parts = $line.Split(" ")
        if ($parts.Length -ge 2) { $target = $parts[1].TrimStart("/").Split("?")[0] }
      }
      if ([string]::IsNullOrWhiteSpace($target)) { $target = $name }
      if ($target -ieq $name) {
        $head = "HTTP/1.1 200 OK`r`nContent-Type: text/html; charset=utf-8`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n"
        $hb = [Text.Encoding]::UTF8.GetBytes($head)
        $stream.Write($hb, 0, $hb.Length)
        $stream.Write($bytes, 0, $bytes.Length)
      } else {
        $hb = [Text.Encoding]::UTF8.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
        $stream.Write($hb, 0, $hb.Length)
      }
      $stream.Flush()
    } catch {
      Start-Sleep -Milliseconds 50
    } finally {
      if ($client) { try { $client.Close() } catch {} }
    }
  }
} finally {
  try { $listener.Stop() } catch {}
}
'''

PS_LAUNCHER = r'''param(
  [string]$Page = "EnvyCamera.html",
  [int]$Port = 55179
)
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$file = Join-Path $root $Page
$serverScript = Join-Path $root "Serve-EnvyApp.ps1"
if (-not (Test-Path -LiteralPath $file)) {
  Write-Host "$Page is missing next to this launcher." -ForegroundColor Red
  Read-Host "Press Enter to close"
  exit 1
}
if (-not (Test-Path -LiteralPath $serverScript)) {
  Write-Host "Serve-EnvyApp.ps1 is missing next to this launcher." -ForegroundColor Red
  Read-Host "Press Enter to close"
  exit 1
}

function Get-FreePort([int]$start) {
  for ($p = $start; $p -lt ($start + 30); $p++) {
    try {
      $l = [System.Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $p)
      $l.Start(); $l.Stop(); return $p
    } catch {}
  }
  throw "Could not find a free local port."
}

$port = Get-FreePort $Port
$name = Split-Path -Leaf $file
$url = "http://127.0.0.1:$port/$name"

$serverProc = $null
try {
  $serverArgs = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""$serverScript"" -Port $port -File ""$file"""
  $serverProc = Start-Process -FilePath "powershell.exe" -ArgumentList $serverArgs -WindowStyle Hidden -PassThru

  $ready = $false
  for ($i = 0; $i -lt 60; $i++) {
    if ($serverProc.HasExited) { break }
    try {
      $c = [System.Net.Sockets.TcpClient]::new()
      $c.Connect("127.0.0.1", $port)
      $c.Close()
      $ready = $true
      break
    } catch {
      Start-Sleep -Milliseconds 100
    }
  }
  if (-not $ready) {
    Write-Host "The local server could not start on port $port." -ForegroundColor Red
    Read-Host "Press Enter to close"
    exit 1
  }

  $profile = Join-Path $env:LOCALAPPDATA ("EnvyCam\" + [IO.Path]::GetFileNameWithoutExtension($Page))
  $candidates = @(
    (Join-Path $env:ProgramFiles "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Microsoft\Edge\Application\msedge.exe"),
    (Join-Path $env:ProgramFiles "Google\Chrome\Application\chrome.exe"),
    (Join-Path ${env:ProgramFiles(x86)} "Google\Chrome\Application\chrome.exe")
  )
  $browser = $null
  foreach ($p in $candidates) {
    if ($p -and (Test-Path -LiteralPath $p)) { $browser = $p; break }
  }

  if ($browser) {
    New-Item -ItemType Directory -Force -Path $profile | Out-Null
    $argList = "--app=""$url"" --user-data-dir=""$profile"" --no-first-run"
    $proc = Start-Process -FilePath $browser -ArgumentList $argList -PassThru
    $proc.WaitForExit()
  } else {
    Start-Process $url
    Read-Host "Close the app window, then press Enter to stop the local server"
  }
} finally {
  if ($serverProc -and -not $serverProc.HasExited) {
    try { Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue } catch {}
  }
}
'''

CAM_BAT = """@echo off
setlocal
title Envy Camera - CCTV Hardware
set "PS=%~dp0Start-EnvyApp.ps1"
if not exist "%PS%" ( echo Start-EnvyApp.ps1 not found next to this launcher. & pause & exit /b 1 )
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PS%" -Page "EnvyCamera.html" -Port 55179
exit /b 0
"""

VIEW_BAT = """@echo off
setlocal
title Envy Viewer - Camera Inspector
set "PS=%~dp0Start-EnvyApp.ps1"
if not exist "%PS%" ( echo Start-EnvyApp.ps1 not found next to this launcher. & pause & exit /b 1 )
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PS%" -Page "EnvyViewer.html" -Port 55180
exit /b 0
"""

CAM_README = """ENVY CAMERA - CCTV HARDWARE (Desktop build v1.0.0)
===============================================
This turns THIS machine (or any old phone) into a CCTV camera.

WINDOWS PC (own desktop window, no browser tabs):
  1. Unzip this folder anywhere (e.g. Documents\\EnvyCamera).
  2. Double-click  Launch-Camera-App.bat
  3. The app opens in its own window. Follow: Setup -> WiFi ->
     Start Recording -> ECO power-save -> Show QR / Show Code.
  4. When the system asks for camera/microphone access, choose Allow.

The launcher serves the app from http://127.0.0.1 (a secure localhost origin)
instead of file://, because browsers block real camera access on file://.
If Windows blocks camera access, open Settings -> Privacy -> Camera and
enable "Let desktop apps access your camera" (and the same for Microphone).

ANDROID (old phone as CCTV hardware):
  1. Install EnvyCamera.apk (allow install from unknown apps), OR copy
     EnvyCamera.html to the phone (USB / WhatsApp / Drive).
  2. If using the HTML in Chrome: menu -> Add to Home screen.
  3. Open the installed icon, allow Camera + Microphone, follow the steps.

IPHONE (old phone as CCTV hardware):
  1. AirDrop EnvyCamera.html to the iPhone, open in Safari.
  2. Share -> Add to Home Screen. Open, allow Camera.
  3. iOS does not support file:// camera access, so prefer the APK on
     Android when using an old phone as the camera.

Each install mints a UNIQUE Device ID + 6-digit code + QR.
Code logins always pop an Allow/Deny request on THIS app.
Real camera recording is the default; the animated demo feed is only used
if you explicitly press "Use demo feed".
"""

VIEW_README = """ENVY VIEWER - CAMERA INSPECTOR (Desktop build v1.0.0)
================================================
Watch your CCTV cameras from THIS machine (or your daily phone).

WINDOWS PC (own desktop window, no browser tabs):
  1. Unzip anywhere, double-click  Launch-Viewer-App.bat
  2. Setup -> LINK DEVICE -> Connect with code / Connect with QR.

ANDROID / iPHONE (your daily phone as inspector):
  1. Install EnvyViewer.apk (Android) or copy EnvyViewer.html to the phone.
  2. Add to Home screen, open, tap LINK DEVICE.
  3. Code path: type the 6 digits from the camera -> camera
     shows Allow/Deny -> owner approves -> LIVE.
  4. QR path: scan/paste the camera QR -> instant link.
"""

def make_zip(src_html: str, arc_html: str, bat: str, bat_name: str, readme: str, out: str):
    src = PUB / src_html
    html = src.read_text(encoding="utf-8")
    out_path = PUB / out
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(arc_html, html)
        z.writestr(bat_name, bat)
        z.writestr("Start-EnvyApp.ps1", PS_LAUNCHER)
        z.writestr("Serve-EnvyApp.ps1", PS_SERVER)
        z.writestr("README.txt", readme)
    print(f"{out}: {out_path.stat().st_size/1024:.1f} KB")

make_zip("envy-camera.html", "EnvyCamera.html", CAM_BAT, "Launch-Camera-App.bat", CAM_README, "Envy-Camera-Desktop.zip")
make_zip("envy-viewer.html", "EnvyViewer.html", VIEW_BAT, "Launch-Viewer-App.bat", VIEW_README, "Envy-Viewer-Desktop.zip")
