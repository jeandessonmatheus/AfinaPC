param([string]$Loc, [string]$Name, [string]$Enable)
$ErrorActionPreference = 'Stop'
$base = 'Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved'
$map = @{
  'HKCU' = "HKCU:\$base\Run"; 'HKLM' = "HKLM:\$base\Run"; 'HKLM32' = "HKLM:\$base\Run32"
  'FOLDERUSER' = "HKCU:\$base\StartupFolder"; 'FOLDERALL' = "HKLM:\$base\StartupFolder"
}
$ap = $map[$Loc]
if (-not $ap) { throw 'local invalido' }
if (-not (Test-Path -LiteralPath $ap)) { New-Item -Path $ap -Force | Out-Null }
$bytes = New-Object byte[] 12
if ($Enable -eq '1') { $bytes[0] = 2 } else { $bytes[0] = 3 }
Set-ItemProperty -LiteralPath $ap -Name $Name -Value $bytes -Type Binary
'ok'
