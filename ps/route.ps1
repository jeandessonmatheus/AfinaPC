param([string]$Target = '1.1.1.1')
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$hops = @()
$lines = & tracert.exe -d -h 20 -w 700 $Target
foreach ($ln in $lines) {
  if ($ln -match '^\s*(\d+)\s+.*?(\d{1,3}(?:\.\d{1,3}){3})\s*$') {
    $ip = $Matches[2]
    if ($ip -ne $Target -or $true) { $hops += @{ n = [int]$Matches[1]; ip = $ip } }
  }
}
$seen = @{}
$uniq = @()
foreach ($h in $hops) { if (-not $seen.ContainsKey($h.ip)) { $seen[$h.ip] = $true; $uniq += $h } }
$stat = @{}
foreach ($h in $uniq) { $stat[$h.ip] = @{ sent = 0; lost = 0; sum = 0 } }
$rounds = 20
for ($r = 0; $r -lt $rounds; $r++) {
  $t0 = Get-Date
  $jobs = @()
  foreach ($h in $uniq) {
    $p = New-Object System.Net.NetworkInformation.Ping
    $jobs += @{ ip = $h.ip; t = $p.SendPingAsync($h.ip, 1000) }
  }
  foreach ($j in $jobs) {
    $stat[$j.ip].sent++
    try {
      [void]$j.t.Wait(1500)
      if ($j.t.IsCompleted -and $j.t.Result.Status -eq 'Success') { $stat[$j.ip].sum += $j.t.Result.RoundtripTime } else { $stat[$j.ip].lost++ }
    } catch { $stat[$j.ip].lost++ }
  }
  $left = 1400 - ((Get-Date) - $t0).TotalMilliseconds
  if ($left -gt 0) { Start-Sleep -Milliseconds ([int]$left) }
}
$out = @()
foreach ($h in $uniq) {
  $s = $stat[$h.ip]; $ok = $s.sent - $s.lost
  $avg = 0; if ($ok -gt 0) { $avg = [math]::Round($s.sum / $ok, 1) }
  $out += @{ hop = $h.n; ip = $h.ip; sent = $s.sent; lost = $s.lost; avg = $avg }
}
ConvertTo-Json -InputObject @($out) -Compress
