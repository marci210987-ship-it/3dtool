#Requires -Version 5.1
$ErrorActionPreference = "Stop"

$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $Root

Write-Host "=== CAD Studio (Phase 2) wird vorbereitet ===" -ForegroundColor Cyan

# 1. Python finden (eingebettet -> FreeCAD-Python -> System-Python)
$Python = $null
$Kandidaten = @(
    (Join-Path $Root "src-tauri\python\python.exe"),
    "C:\Program Files\FreeCAD 1.1\bin\python.exe",
    "python3",
    "python",
    "py"
)
foreach ($k in $Kandidaten) {
    try {
        if ($k -like "*.exe" -and -not (Test-Path $k)) { continue }
        $out = & $k --version 2>&1
        if ($LASTEXITCODE -eq 0) {
            $Python = $k
            Write-Host "Python gefunden: $k ($out)"
            break
        }
    } catch { }
}
if (-not $Python) {
    Write-Error "Kein funktionsfähiges Python gefunden. Bitte FreeCAD 1.1 oder Python 3.11+ installieren."
    exit 1
}

# 2. FreeCADCmd prüfen
if (-not $env:FREECADCMD -and (Test-Path "C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe")) {
    $env:FREECADCMD = "C:\Program Files\FreeCAD 1.1\bin\FreeCADCmd.exe"
}
$fcJson = & $Python -c "import json; from sidecar.detect_freecad import detect; print(json.dumps(detect(probe=True), ensure_ascii=False))"
$fcInfo = $fcJson | ConvertFrom-Json
if ($fcInfo.geeignet) {
    Write-Host "FreeCAD erkannt: $($fcInfo.hinweis) ($($fcInfo.pfad))" -ForegroundColor Green
} else {
    Write-Warning "FreeCAD-Hinweis: $($fcInfo.hinweis)"
}

# 3. Node / npm-Abhängigkeiten prüfen
if (-not (Test-Path (Join-Path $Root "node_modules"))) {
    Write-Host "Installiere Frontend-Abhängigkeiten (npm ci)..."
    & npm.cmd ci
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$SidecarLog = Join-Path $env:TEMP "cadstudio-sidecar.log"
$SidecarErr = Join-Path $env:TEMP "cadstudio-sidecar.err.log"
$ViteLog = Join-Path $env:TEMP "cadstudio-vite.log"
$ViteErr = Join-Path $env:TEMP "cadstudio-vite.err.log"

$SidecarProc = $null
$ViteProc = $null

function Stop-Prozessbaum($Proc) {
    if ($null -ne $Proc -and -not $Proc.HasExited) {
        & taskkill /PID $Proc.Id /T /F *> $null
    }
}

try {
    $env:PYTHONUTF8 = "1"
    $env:PYTHONUNBUFFERED = "1"
    $env:CADSTUDIO_HOST = "127.0.0.1"
    $env:CADSTUDIO_PORT = "47321"

    Write-Host "Starte Python-Sidecar auf http://127.0.0.1:47321 ..."
    $SidecarProc = Start-Process -FilePath $Python `
        -ArgumentList "-m", "sidecar.server" `
        -WorkingDirectory $Root `
        -WindowStyle Hidden `
        -RedirectStandardOutput $SidecarLog `
        -RedirectStandardError $SidecarErr `
        -PassThru

    Write-Host "Starte Frontend auf http://127.0.0.1:1420 ..."
    $ViteProc = Start-Process -FilePath "cmd.exe" `
        -ArgumentList "/c", "npm.cmd run dev -- --host 127.0.0.1" `
        -WorkingDirectory $Root `
        -WindowStyle Hidden `
        -RedirectStandardOutput $ViteLog `
        -RedirectStandardError $ViteErr `
        -PassThru

    # Warten bis beide Dienste antworten
    $bereit = $false
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Milliseconds 500
        if ($SidecarProc.HasExited) {
            Write-Host (Get-Content $SidecarErr -ErrorAction SilentlyContinue) -ForegroundColor Red
            throw "Python-Sidecar wurde unerwartet beendet."
        }
        if ($ViteProc.HasExited) {
            Write-Host (Get-Content $ViteErr -ErrorAction SilentlyContinue) -ForegroundColor Red
            throw "Frontend-Server wurde unerwartet beendet."
        }
        try {
            $h = Invoke-WebRequest -Uri "http://127.0.0.1:47321/health" -UseBasicParsing -TimeoutSec 2
            $u = Invoke-WebRequest -Uri "http://127.0.0.1:1420/" -UseBasicParsing -TimeoutSec 2
            if ($h.StatusCode -eq 200 -and $u.StatusCode -eq 200) {
                $bereit = $true
                break
            }
        } catch { }
    }

    if (-not $bereit) {
        throw "Die Dienste haben nicht rechtzeitig geantwortet. Logs: $SidecarErr / $ViteErr"
    }

    Write-Host ""
    Write-Host "CAD Studio ist bereit unter: http://127.0.0.1:1420" -ForegroundColor Green
    Start-Process "http://127.0.0.1:1420"
    Write-Host "Zum Beenden [Enter] druecken (alle Hintergrundprozesse werden sauber geschlossen)." -ForegroundColor Yellow
    [void](Read-Host)
}
finally {
    Write-Host "Beende CAD Studio und alle Hintergrundprozesse..." -ForegroundColor Cyan
    Stop-Prozessbaum $ViteProc
    Stop-Prozessbaum $SidecarProc
    Write-Host "Beendet."
}
