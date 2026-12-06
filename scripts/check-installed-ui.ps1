param(
  [Parameter(Mandatory)][string]$Executable,
  [Parameter(Mandatory)][ValidateSet("exe", "msi")][string]$Installer
)

$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
  throw 'Diese kurzzeitige WebView2-Richtlinie ist nur auf einem GitHub-gehosteten Testsystem vorgesehen.'
}

$env:CADSTUDIO_HOME = Join-Path $env:RUNNER_TEMP "cad-studio-$Installer-ui"
$env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP "cad-studio-$Installer-webview"
$env:CADSTUDIO_WEBVIEW_TEST_PORT = if ($Installer -eq 'exe') { '50243' } else { '50244' }
$env:PYTHONUTF8 = '1'
$policy = 'HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments'
$program = Split-Path -Leaf $Executable
if (-not (Test-Path -LiteralPath $policy)) { New-Item -Path $policy -Force | Out-Null }
if (Get-ItemPropertyValue -LiteralPath $policy -Name $program -ErrorAction SilentlyContinue) {
  throw "Unerwartete vorhandene WebView2-Richtlinie für $program"
}

# Elevated WebView2 hosts ignore environment-based browser arguments. Set an
# executable-specific policy on this disposable runner and remove it on exit.
$flags = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=$env:CADSTUDIO_WEBVIEW_TEST_PORT"
New-ItemProperty -LiteralPath $policy -Name $program -Value $flags -PropertyType String | Out-Null
$app = $null
try {
  $app = Start-Process -FilePath $Executable -PassThru
  for ($i = 0; $i -lt 60; $i++) {
    if ($app.HasExited) { throw "Installierte App wurde vorzeitig beendet ($($app.ExitCode))" }
    $listeners = @(Get-NetTCPConnection -LocalPort ([int]$env:CADSTUDIO_WEBVIEW_TEST_PORT) -State Listen -ErrorAction SilentlyContinue)
    if ($listeners) { break }
    Start-Sleep -Seconds 1
  }
  if (-not $listeners -or ($listeners | Where-Object { $_.LocalAddress -notin @('127.0.0.1','::1') })) {
    throw 'WebView2-Testverbindung lauscht nicht ausschließlich auf Loopback.'
  }
  $listeners | ForEach-Object {
    if ((Get-Process -Id $_.OwningProcess).ProcessName -ne 'msedgewebview2') {
      throw 'Der Testport gehört nicht zum gestarteten WebView2-Prozess.'
    }
  }
  $healthy = $false
  for ($i = 0; $i -lt 60; $i++) {
    try {
      if ((Invoke-RestMethod 'http://127.0.0.1:47321/health' -TimeoutSec 2).ok) {
        $healthy = $true
        break
      }
    } catch { }
    Start-Sleep -Seconds 1
  }
  if (-not $healthy) { throw 'Der Dienst der installierten App antwortet nicht.' }
  node scripts/check-installed-ui.mjs
  if ($LASTEXITCODE -ne 0) { throw "Oberflächenprüfung des $Installer-Installers fehlgeschlagen" }
  python scripts/check-installed-export.py --recorded
  if ($LASTEXITCODE -ne 0) { throw "B8-01-Geometrie des $Installer-Installers fehlerhaft" }
  python scripts/check-installed-export.py --recorded --pocket
  if ($LASTEXITCODE -ne 0) { throw "Taschengeometrie des $Installer-Installers fehlerhaft" }
} finally {
  try {
    if ($app -and -not $app.HasExited -and (-not $app.CloseMainWindow() -or -not $app.WaitForExit(15000))) {
      Stop-Process -Id $app.Id -Force
    }
  } finally {
    Remove-ItemProperty -LiteralPath $policy -Name $program
  }
}
