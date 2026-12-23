param([string]$Self = '', [string]$Close = '')
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
# A program can be closed only if it has a window, a readable path outside the Windows folder, and is not this app
$win = $env:SystemRoot + '\'
function Test-Closable($p) {
  $p.MainWindowHandle -ne 0 -and $p.Path -and -not $p.Path.StartsWith($win, 'OrdinalIgnoreCase') -and $p.ProcessName -ne $Self
}
if ($Close) {
  # -eq on purpose: Get-Process -Name accepts wildcards
  $t = @(Get-Process | Where-Object { $_.ProcessName -eq $Close -and (Test-Closable $_) })
  if ($t.Count -eq 0) { '{"state":"denied"}'; exit }
  $t | ForEach-Object { [void]$_.CloseMainWindow() }
  for ($i = 0; $i -lt 10; $i++) {
    Start-Sleep -Milliseconds 500
    $left = @(Get-Process | Where-Object { $_.ProcessName -eq $Close })
    if ($left.Count -eq 0) { break }
  }
  $state = 'closed'
  if ($left.Count -gt 0) { $state = $(if (@($left | Where-Object { $_.MainWindowHandle -ne 0 }).Count -gt 0) { 'open' } else { 'background' }) }
  @{ state = $state } | ConvertTo-Json -Compress
  exit
}
$g = Get-Process | Group-Object ProcessName | ForEach-Object {
  $s = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum
  @{ name = $_.Name; count = $_.Count; ws = [int64]$s; can = (@($_.Group | Where-Object { Test-Closable $_ }).Count -gt 0) }
} | Sort-Object { $_.ws } -Descending | Select-Object -First 40
ConvertTo-Json -InputObject @($g) -Compress
