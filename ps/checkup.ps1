$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$L = New-Object System.Collections.ArrayList
function Put($k, $v, $s, $x) { [void]$L.Add(@{ k = $k; v = $v; s = $s; x = $x }) }

# Disco
$parts = @(); $worst = 'ok'
Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object {
  $pct = [math]::Round(100 * $_.FreeSpace / $_.Size)
  $parts += ('{0} {1:N1} GB livres de {2:N1} GB ({3}%)' -f $_.DeviceID, ($_.FreeSpace / 1GB), ($_.Size / 1GB), $pct)
  if ($pct -lt 10) { $worst = 'bad' } elseif ($pct -lt 15 -and $worst -ne 'bad') { $worst = 'warn' }
}
Put 'disk' ($parts -join '; ') $worst ''

# Temporarios
$tb = 0
foreach ($d in @($env:TEMP, "$env:SystemRoot\Temp")) {
  $m = Get-ChildItem -LiteralPath $d -Recurse -Force -File -ErrorAction SilentlyContinue | Measure-Object Length -Sum
  if ($m.Sum) { $tb += $m.Sum }
}
Put 'temp' $tb ($(if ($tb -gt 1GB) { 'warn' } else { 'ok' })) ''

# Lixeira
$rb = 0; $cnt = 0
$sh = New-Object -ComObject Shell.Application
foreach ($i in $sh.NameSpace(10).Items()) { $rb += $i.Size; $cnt++ }
Put 'recycle' @{ bytes = $rb; count = $cnt } ($(if ($rb -gt 2GB) { 'warn' } else { 'ok' })) ''

# Windows.old
$wo = Test-Path "$env:SystemDrive\Windows.old"
Put 'windowsold' $wo ($(if ($wo) { 'warn' } else { 'ok' })) ''

# Reinicio pendente
$pend = (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Component Based Servicing\RebootPending') -or (Test-Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired') -or ($null -ne (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager' -Name PendingFileRenameOperations -ErrorAction SilentlyContinue).PendingFileRenameOperations)
Put 'reboot' $pend ($(if ($pend) { 'warn' } else { 'ok' })) ''

# RAM e uptime
$o = Get-CimInstance Win32_OperatingSystem
$tot = $o.TotalVisibleMemorySize * 1KB; $free = $o.FreePhysicalMemory * 1KB
$pct = [math]::Round(100 * ($tot - $free) / $tot)
Put 'ram' @{ pct = $pct; used = ($tot - $free); total = $tot } ($(if ($pct -gt 85) { 'warn' } else { 'ok' })) ''
$up = ((Get-Date) - $o.LastBootUpTime).TotalDays
Put 'uptime' ([math]::Round($up, 1)) ($(if ($up -gt 10) { 'warn' } else { 'ok' })) ''

# Ponto de restauracao
$rp = Get-ComputerRestorePoint | Sort-Object SequenceNumber -Descending | Select-Object -First 1
if ($rp) {
  $dt = [Management.ManagementDateTimeConverter]::ToDateTime($rp.CreationTime)
  $days = [math]::Floor(((Get-Date) - $dt).TotalDays)
  Put 'restore' @{ days = $days; desc = $rp.Description } ($(if ($days -gt 30) { 'warn' } else { 'ok' })) ''
} else { Put 'restore' $null 'warn' '' }

# Antivirus
$av = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct)
if ($av.Count -gt 0) {
  $names = ($av | ForEach-Object { $_.displayName }) -join ', '
  $okav = $false
  foreach ($a in $av) { $hex = '{0:X6}' -f [int]$a.productState; if (($hex.Substring(2, 2) -in @('10', '11')) -and $hex.Substring(4, 2) -eq '00') { $okav = $true } }
  Put 'av' $names ($(if ($okav) { 'ok' } else { 'warn' })) ''
} else { Put 'av' $null 'bad' '' }

# Firewall
$fw = @(Get-NetFirewallProfile)
if ($fw.Count -gt 0) {
  $allon = ($fw | Where-Object { -not $_.Enabled }).Count -eq 0
  Put 'firewall' $allon ($(if ($allon) { 'ok' } else { 'warn' })) ''
}

# UAC
$uac = (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Policies\System' -Name EnableLUA -ErrorAction SilentlyContinue).EnableLUA
Put 'uac' ($uac -eq 1) ($(if ($uac -eq 1) { 'ok' } else { 'warn' })) ''

# Secure Boot
try { $sb = Confirm-SecureBootUEFI; Put 'secureboot' $sb ($(if ($sb) { 'ok' } else { 'warn' })) '' } catch { Put 'secureboot' $null 'info' '' }

# TPM
try {
  $tpm = Get-Tpm
  Put 'tpm' @{ present = $tpm.TpmPresent; ready = $tpm.TpmReady; man = $tpm.ManufacturerIdTxt; ver = $tpm.ManufacturerVersion } ($(if ($tpm.TpmPresent -and $tpm.TpmReady) { 'ok' } else { 'warn' })) ''
} catch { Put 'tpm' $null 'info' '' }

# Ativacao
$lic = Get-CimInstance SoftwareLicensingProduct -Filter "PartialProductKey IS NOT NULL AND Name LIKE 'Windows%'" | Select-Object -First 1
if ($lic) { Put 'activation' ($lic.LicenseStatus -eq 1) ($(if ($lic.LicenseStatus -eq 1) { 'ok' } else { 'warn' })) '' }

# Internet
try {
  $pr = (New-Object Net.NetworkInformation.Ping).Send('1.1.1.1', 2500)
  if ($pr.Status -eq 'Success') { Put 'internet' $pr.RoundtripTime 'ok' '' } else { Put 'internet' $null 'bad' '' }
} catch { Put 'internet' $null 'bad' '' }

# Inicializacao
$sc = @(Get-CimInstance Win32_StartupCommand).Count
Put 'startup' $sc ($(if ($sc -gt 12) { 'warn' } else { 'ok' })) ''

# Discos
$pd = @(Get-PhysicalDisk)
if ($pd.Count -gt 0) {
  $healthy = ($pd | Where-Object { $_.HealthStatus -eq 'Healthy' }).Count
  Put 'diskhealth' @{ total = $pd.Count; healthy = $healthy } ($(if ($healthy -eq $pd.Count) { 'ok' } else { 'bad' })) ''
}

# Dispositivos com problema
$dev = @(Get-PnpDevice -PresentOnly -ErrorAction SilentlyContinue | Where-Object { $_.Status -eq 'Error' }).Count
Put 'devices' $dev ($(if ($dev -gt 0) { 'warn' } else { 'ok' })) ''

# Desligamentos inesperados (30 dias)
$k41 = @(Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41; StartTime = (Get-Date).AddDays(-30) } -ErrorAction SilentlyContinue).Count
Put 'shutdowns' $k41 ($(if ($k41 -ge 5) { 'bad' } elseif ($k41 -ge 1) { 'warn' } else { 'ok' })) ''

# Falhas de programas (7 dias)
$cr = @(Get-WinEvent -FilterHashtable @{ LogName = 'Application'; Id = 1000; StartTime = (Get-Date).AddDays(-7) } -ErrorAction SilentlyContinue).Count
Put 'crashes' $cr ($(if ($cr -ge 10) { 'bad' } elseif ($cr -ge 3) { 'warn' } else { 'ok' })) ''

# Bateria
$bt = Get-CimInstance Win32_Battery | Select-Object -First 1
if ($bt) { Put 'battery' $bt.EstimatedChargeRemaining 'ok' '' } else { Put 'battery' $null 'info' '' }

ConvertTo-Json -InputObject @($L) -Depth 5 -Compress
