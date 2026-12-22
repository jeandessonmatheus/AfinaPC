$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$g = Get-Process | Group-Object ProcessName | ForEach-Object {
  $s = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum
  @{ name = $_.Name; count = $_.Count; ws = [int64]$s }
} | Sort-Object { $_.ws } -Descending | Select-Object -First 40
ConvertTo-Json -InputObject @($g) -Compress
