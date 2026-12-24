param([string]$In)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$j = Get-Content -Raw -Path $In | ConvertFrom-Json
$out = @{ regs = @{}; services = @{}; tasks = @{} }
foreach ($r in $j.regs) {
  $p = $r.k -replace '^(HKCU|HKLM)\\', '$1:\'
  $v = $null
  try { $item = Get-ItemProperty -LiteralPath $p -Name $r.n -ErrorAction Stop; $v = $item.($r.n) } catch {}
  $out.regs[$r.k + '|' + $r.n] = $v
}
# Registry and COM instead of Get-CimInstance/Get-ScheduledTask: about 4 s faster for the whole catalog
$mode = @{ 0 = 'Boot'; 1 = 'System'; 2 = 'Auto'; 3 = 'Manual'; 4 = 'Disabled' }
foreach ($s in $j.services) {
  $v = [Microsoft.Win32.Registry]::GetValue("HKEY_LOCAL_MACHINE\SYSTEM\CurrentControlSet\Services\$s", 'Start', $null)
  if ($null -ne $v) { $out.services[$s] = $mode[[int]$v] } else { $out.services[$s] = $null }
}
if ($j.tasks) {
  $sch = New-Object -ComObject Schedule.Service
  $sch.Connect()
  foreach ($t in $j.tasks) {
    $x = $null
    try { $x = $sch.GetFolder($t.p.TrimEnd('\')).GetTask($t.n) } catch {}
    if ($x) { $out.tasks[$t.p + $t.n] = $(if ($x.Enabled) { 'Ready' } else { 'Disabled' }) } else { $out.tasks[$t.p + $t.n] = $null }
  }
}
$out | ConvertTo-Json -Depth 4 -Compress
