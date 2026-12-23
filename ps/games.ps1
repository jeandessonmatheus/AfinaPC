param([string[]]$Roots)
# Games from Battle.net, the EA app and the Xbox app. Only reads the registry and the games' own config files
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$out = New-Object System.Collections.ArrayList
$keys = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
foreach ($k in Get-ItemProperty $keys) {
  $dir = ([string]$k.InstallLocation).Trim('"').TrimEnd('\')
  $u = [string]$k.UninstallString
  if (-not $dir -or -not (Test-Path -LiteralPath $dir)) { continue }
  if ($u -match 'Blizzard Uninstaller\.exe.*--uid=([^\s"]+)' -and $Matches[1] -notmatch '^battle\.net') {
    [void]$out.Add(@{ store = 'Battle.net'; id = $Matches[1]; name = [string]$k.DisplayName; dir = $dir })
  } elseif ($u -match '\\EAInstaller\\.*uninstall_game') {
    [void]$out.Add(@{ store = 'EA'; id = [string]$k.PSChildName; name = [string]$k.DisplayName; dir = $dir })
  }
}
# Each drive with Xbox games has a .GamingRoot file: "RGBX", a count, then the folder name in UTF-16
if (-not $Roots) {
  $Roots = @(Get-PSDrive -PSProvider FileSystem | ForEach-Object {
    $f = Join-Path $_.Root '.GamingRoot'
    if (Test-Path -LiteralPath $f) {
      $b = [IO.File]::ReadAllBytes($f)
      if ($b.Length -gt 8) { Join-Path $_.Root ([Text.Encoding]::Unicode.GetString($b, 8, $b.Length - 8).Split([char]0)[0]) }
    }
  })
}
foreach ($r in $Roots) {
  foreach ($d in Get-ChildItem -LiteralPath $r -Directory) {
    $c = Join-Path $d.FullName 'Content'
    $x = $null; $x = [xml](Get-Content -LiteralPath (Join-Path $c 'MicrosoftGame.config') -Raw)
    if (-not $x) { continue }
    $g = $x.Game; $e = @($g.ExecutableList.Executable)[0]
    $p = Get-AppxPackage -Name $g.Identity.Name | Select-Object -First 1
    $app = $(if ($e.Id) { $e.Id } else { 'Game' })
    $aumid = $null; if ($p) { $aumid = $p.PackageFamilyName + '!' + $app }
    $exe = $null; if ($e.Name) { $exe = Join-Path $c $e.Name }
    $name = [string]$g.ShellVisuals.DefaultDisplayName
    if (-not $name -or $name -like 'ms-resource:*') { $name = $d.Name }
    [void]$out.Add(@{ store = 'Xbox'; id = [string]$g.Identity.Name; name = $name; dir = $c; exe = $exe; aumid = $aumid })
  }
}
ConvertTo-Json -InputObject @($out) -Compress
