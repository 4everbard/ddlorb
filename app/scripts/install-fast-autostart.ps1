<#
.SYNOPSIS
  Rebuild MIKUBOARD fast autostart (per-user scheduled task at logon).

.DESCRIPTION
  - writes %APPDATA%\MIKUBOARD\autostart.ps1
  - enables the normal HKCU Run entry (the tray "开机自启" source of truth)
  - registers the per-user "At log on" task MIKUBOARD-Autostart
  - disables the Run entry in StartupApproved so Explorer does not launch a
    slow duplicate; the scheduled task is the fast launcher
  Requires one UAC elevation for the scheduled task.

  Put this file next to MIKUBOARD.exe, or pass -AppPath.

.EXAMPLE
  .\install-fast-autostart.ps1 -AppPath "D:\mikuboard_L3.0\MIKUBOARD.exe"

.EXAMPLE
  .\install-fast-autostart.ps1 -Remove
#>
[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [string]$AppPath = '',
  [string]$TaskName = 'MIKUBOARD-Autostart',
  [switch]$Remove,
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$appDataDir = Join-Path $env:APPDATA 'MIKUBOARD'
$logFile = Join-Path $appDataDir 'fast-autostart-install.log'
$helperPath = Join-Path $appDataDir 'autostart.ps1'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName = 'com.mikuboard.app'
$startupKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run'

function Write-Log([string]$message) {
  try {
    if (-not (Test-Path $appDataDir)) {
      New-Item -ItemType Directory -Path $appDataDir -Force | Out-Null
    }
    "$(Get-Date -Format o) $message" | Out-File -FilePath $logFile -Append -Encoding utf8
  } catch {
    # Logging must never break setup.
  }
}

function Test-Admin {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Resolve-MikuboardExe {
  param([string]$Path)
  $candidates = New-Object System.Collections.Generic.List[string]
  if ($Path) {
    $candidates.Add($Path)
    if (Test-Path -LiteralPath $Path -PathType Container) {
      $candidates.Add((Join-Path $Path 'MIKUBOARD.exe'))
    }
  }
  $candidates.Add((Join-Path $PSScriptRoot 'MIKUBOARD.exe'))
  $candidates.Add((Join-Path (Split-Path $PSScriptRoot -Parent) 'MIKUBOARD.exe'))
  $candidates.Add((Join-Path (Get-Location).Path 'MIKUBOARD.exe'))
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate -PathType Leaf)) {
      return (Resolve-Path -LiteralPath $candidate).Path
    }
  }
  throw 'MIKUBOARD.exe not found. Put this script next to MIKUBOARD.exe, or pass -AppPath "D:\path\MIKUBOARD.exe".'
}

# Self-elevate once; a logon task needs administrator rights to register.
if (-not $DryRun -and -not (Test-Admin)) {
  $argumentString = '-NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $PSCommandPath
  if ($AppPath) { $argumentString += ' -AppPath "{0}"' -f $AppPath }
  if ($TaskName) { $argumentString += ' -TaskName "{0}"' -f $TaskName }
  if ($Remove) { $argumentString += ' -Remove' }
  Write-Host 'Requesting administrator rights (one UAC prompt)...'
  try {
    $elevated = Start-Process -FilePath 'powershell.exe' -Verb RunAs -ArgumentList $argumentString -Wait -PassThru
    exit $elevated.ExitCode
  } catch {
    Write-Host "UAC canceled or failed: $($_.Exception.Message)"
    exit 1
  }
}

try {
  Write-Log 'installer start'
  Write-Host "MIKUBOARD helper: $helperPath"
  Write-Host "Task: $TaskName"

  if ($Remove) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Remove-ItemProperty -Path $startupKey -Name $runName -ErrorAction SilentlyContinue
    if (Test-Path $helperPath) {
      Remove-Item -LiteralPath $helperPath -Force -ErrorAction SilentlyContinue
    }
    Write-Log "removed task $TaskName"
    Write-Host "Removed fast autostart task '$TaskName'."
    Write-Host 'The normal HKCU Run entry and tray toggle are unchanged.'
    exit 0
  }

  $exe = Resolve-MikuboardExe -Path $AppPath
  if ([IO.Path]::GetFileName($exe) -ine 'MIKUBOARD.exe') {
    throw "Not MIKUBOARD.exe: $exe"
  }
  Write-Log "app=$exe"
  Write-Host "App: $exe"

  if ($DryRun) {
    Write-Host 'Dry run: no files written, no task registered.'
    Write-Host "Run entry would be: `"$exe`""
    Write-Host 'Task would run at logon, current user, interactive, battery allowed.'
    exit 0
  }

  if (-not (Test-Path $appDataDir)) {
    New-Item -ItemType Directory -Path $appDataDir -Force | Out-Null
  }

  # Prefer the sibling helper so the two files stay in sync; fall back to the
  # embedded copy when only this installer was copied.
  $helperSource = Join-Path $PSScriptRoot 'fast-autostart.ps1'
  if (Test-Path -LiteralPath $helperSource) {
    Copy-Item -LiteralPath $helperSource -Destination $helperPath -Force
  } else {
    Set-Content -LiteralPath $helperPath -Encoding utf8 -Value @'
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
'@
  }
  Write-Host "Helper installed: $helperPath"

  # Enable the normal Run entry; the tray checkbox remains the source of truth.
  New-ItemProperty -Path $runKey -Name $runName -PropertyType String -Value ('"{0}"' -f $exe) -Force | Out-Null
  Write-Log "run entry=$exe"

  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
  $action = New-ScheduledTaskAction -Execute $psExe -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $helperPath)
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null

  # Disable Explorer's duplicate launch; the task is the fast launcher.
  if (-not (Test-Path $startupKey)) {
    New-Item -Path $startupKey -Force | Out-Null
  }
  New-ItemProperty -Path $startupKey -Name $runName -PropertyType Binary -Value ([byte[]](3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)) -Force | Out-Null

  Write-Log "task registered $TaskName user=$user"
  Write-Host 'Fast autostart installed.'
  Write-Host "Task: $TaskName (At log on, current user, battery allowed)"
  Write-Host "Autostart log: $(Join-Path $appDataDir 'autostart.log')"
  Write-Host 'Next logon should start MIKUBOARD in seconds.'
  exit 0
} catch {
  Write-Log "ERROR: $($_.Exception.Message)"
  # If task registration failed, leave the Run entry enabled as a slow fallback.
  try {
    if (-not (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue)) {
      if (-not (Test-Path $startupKey)) {
        New-Item -Path $startupKey -Force | Out-Null
      }
      New-ItemProperty -Path $startupKey -Name $runName -PropertyType Binary -Value ([byte[]](2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)) -Force | Out-Null
    }
  } catch {
    # Best effort only.
  }
  Write-Host "ERROR: $($_.Exception.Message)"
  Write-Host "Log: $logFile"
  exit 1
}
