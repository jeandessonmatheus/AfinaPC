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
foreach ($s in $j.services) {
  $svc = Get-CimInstance Win32_Service -Filter ("Name='" + $s + "'")
  if ($svc) { $out.services[$s] = [string]$svc.StartMode } else { $out.services[$s] = $null }
}
foreach ($t in $j.tasks) {
  $x = Get-ScheduledTask -TaskPath $t.p -TaskName $t.n -ErrorAction SilentlyContinue
  if ($x) { $out.tasks[$t.p + $t.n] = [string]$x.State } else { $out.tasks[$t.p + $t.n] = $null }
}
$out | ConvertTo-Json -Depth 4 -Compress
