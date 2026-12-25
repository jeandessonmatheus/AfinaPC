# Real reading test. Run as administrator. Only reads: 5 s idle, 8 s with every core busy, 5 s idle again.
param([string]$Out = (Join-Path $env:TEMP 'afinapc-cputemp.txt'))
. "$PSScriptRoot\..\ps\cputemp.ps1"
$log = New-Object Collections.Generic.List[string]
function Say($t) { $log.Add($t); Write-Host $t }
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(544)
Say ("CPU: " + (Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0').ProcessorNameString.Trim())
Say "admin: $admin  driver: $(Test-Path -LiteralPath $pawnDll)  opened: $(Open-CpuTemp)"
function Take($name, $sec) { $v = 1..($sec * 2) | ForEach-Object { [CpuTemp]::Read(); Start-Sleep -Milliseconds 500 }; Say ("{0}: {1}" -f $name, ($v -join ' ')) }
Take 'idle' 5
$end = (Get-Date).AddSeconds(8)
$pool = 1..[Environment]::ProcessorCount | ForEach-Object {
  $p = [PowerShell]::Create().AddScript('param($e) while ((Get-Date) -lt $e) { for ($i = 0; $i -lt 200000; $i++) { } }').AddArgument($end)
  @{ p = $p; h = $p.BeginInvoke() }
}
Take 'load' 8
$pool | ForEach-Object { [void]$_.p.EndInvoke($_.h); $_.p.Dispose() }
Take 'after' 5
$log | Set-Content -LiteralPath $Out -Encoding ASCII
Start-Sleep 2
