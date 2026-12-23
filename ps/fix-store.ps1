$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ProgressPreference = 'SilentlyContinue'
$fail = 0
foreach ($n in 'Microsoft.WindowsStore', 'Microsoft.Windows.ShellExperienceHost', 'Microsoft.Windows.StartMenuExperienceHost') {
  try {
    $p = Get-AppxPackage -Name $n | Select-Object -First 1
    if (-not $p) { throw 'nao instalado nesta conta' }
    Add-AppxPackage -DisableDevelopmentMode -ForceApplicationShutdown -Register (Join-Path $p.InstallLocation 'AppxManifest.xml')
    "OK: $n"
  } catch { "Erro: $n - $($_.Exception.Message)"; $fail = 1 }
}
exit $fail
