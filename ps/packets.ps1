param([string]$Target = '1.1.1.1', [int]$Rate = 15, [int]$Seconds = 10)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$total = $Rate * $Seconds
$tasks = New-Object System.Collections.ArrayList
$sw = [Diagnostics.Stopwatch]::StartNew()
$step = 1000.0 / $Rate
for ($i = 0; $i -lt $total; $i++) {
  while ($sw.Elapsed.TotalMilliseconds -lt ($i * $step)) { Start-Sleep -Milliseconds 1 }
  $p = New-Object System.Net.NetworkInformation.Ping
  [void]$tasks.Add(@{ i = $i; p = $p; t = $p.SendPingAsync($Target, 1000) })
}
$res = @()
foreach ($x in $tasks) {
  $ms = -1
  try {
    [void]$x.t.Wait(3000)
    if ($x.t.IsCompleted -and $x.t.Result.Status -eq 'Success') { $ms = [int]$x.t.Result.RoundtripTime }
  } catch {}
  $res += @{ i = $x.i; ms = $ms }
}
ConvertTo-Json -InputObject @($res) -Compress
