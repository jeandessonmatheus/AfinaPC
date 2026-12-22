$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$res = New-Object System.Collections.ArrayList
$base = 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved'
$locs = @(
  @{ loc = 'HKCU'; path = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'; ap = "HKCU:\$base\Run" },
  @{ loc = 'HKLM'; path = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Run'; ap = "HKLM:\$base\Run" },
  @{ loc = 'HKLM32'; path = 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Run'; ap = "HKLM:\$base\Run32" }
)
function IsEnabled($ap, $name) {
  $v = $null
  try { $v = (Get-ItemProperty -LiteralPath $ap -Name $name -ErrorAction Stop).$name } catch {}
  if ($v -is [byte[]] -and $v.Length -gt 0) { return (($v[0] -band 1) -eq 0) }
  return $true
}
foreach ($l in $locs) {
  if (Test-Path -LiteralPath $l.path) {
    $item = Get-Item -LiteralPath $l.path
    foreach ($n in $item.GetValueNames()) {
      if ($n -ne '') { [void]$res.Add(@{ name = $n; cmd = [string]$item.GetValue($n); loc = $l.loc; enabled = (IsEnabled $l.ap $n) }) }
    }
  }
}
$folders = @(
  @{ loc = 'FOLDERUSER'; dir = [Environment]::GetFolderPath('Startup'); ap = "HKCU:\$base\StartupFolder" },
  @{ loc = 'FOLDERALL'; dir = [Environment]::GetFolderPath('CommonStartup'); ap = "HKLM:\$base\StartupFolder" }
)
foreach ($f in $folders) {
  if ($f.dir -and (Test-Path -LiteralPath $f.dir)) {
    Get-ChildItem -LiteralPath $f.dir -File | Where-Object { $_.Name -ne 'desktop.ini' } | ForEach-Object {
      [void]$res.Add(@{ name = $_.Name; cmd = $_.FullName; loc = $f.loc; enabled = (IsEnabled $f.ap $_.Name) })
    }
  }
}
ConvertTo-Json -InputObject @($res) -Depth 4 -Compress
