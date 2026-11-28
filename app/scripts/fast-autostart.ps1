$ErrorActionPreference = 'SilentlyContinue'

$logDir = Join-Path $env:APPDATA 'MIKUBOARD'
if (-not (Test-Path $logDir)) {
  New-Item -ItemType Directory -Path $logDir -Force | Out-Null
}
$logFile = Join-Path $logDir 'autostart.log'
function Write-Log([string]$message) {
  try {
    "$(Get-Date -Format o) $message" | Out-File -FilePath $logFile -Append -Encoding utf8
  } catch {
    # Logging must never break autostart.
  }
}

Write-Log 'helper start'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'com.mikuboard.app'
$run = Get-ItemProperty -Path $runKey -Name $runName
if (-not $run) {
  Write-Log 'no autostart entry; nothing to do'
  exit 0
}

$command = $run.$runName
if (-not $command) {
  Write-Log 'empty autostart entry; nothing to do'
  exit 0
}
Write-Log "command=$command"

# Keep the Run entry (the tray checkbox reads it) but disable it in
# StartupApproved so Explorer does not launch a slow duplicate later.
$startupKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'
if (-not (Test-Path $startupKey)) {
  New-Item -Path $startupKey -Force | Out-Null
}
New-ItemProperty -Path $startupKey -Name $runName -PropertyType Binary -Value ([byte[]](3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)) -Force | Out-Null

# If Explorer already started MIKUBOARD, do not start a second instance.
if (Get-Process -Name MIKUBOARD -ErrorAction SilentlyContinue) {
  Write-Log 'MIKUBOARD already running; skip launch'
  exit 0
}

$exe = $command.Trim()
if ($exe.StartsWith('"')) {
  $end = $exe.IndexOf('"', 1)
  if ($end -gt 0) { $exe = $exe.Substring(1, $end - 1) }
}
Write-Log "starting $exe"
Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe)
