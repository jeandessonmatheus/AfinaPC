$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$os = Get-CimInstance Win32_OperatingSystem
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController | ForEach-Object { @{ name = $_.Name; driver = $_.DriverVersion; ram = $_.AdapterRAM; hz = $_.CurrentRefreshRate; w = $_.CurrentHorizontalResolution; h = $_.CurrentVerticalResolution } })
$mem = @(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{ cap = $_.Capacity; speed = $_.Speed; man = $_.Manufacturer; part = ([string]$_.PartNumber).Trim(); slot = $_.DeviceLocator } })
$bb = Get-CimInstance Win32_BaseBoard
$bios = Get-CimInstance Win32_BIOS
$disks = @(Get-CimInstance Win32_DiskDrive | ForEach-Object { @{ model = $_.Model; size = $_.Size; type = $_.MediaType; iface = $_.InterfaceType } })
$vols = @(Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3" | ForEach-Object { @{ id = $_.DeviceID; size = $_.Size; free = $_.FreeSpace } })
$bat = @(Get-CimInstance Win32_Battery).Count
$r = @{
  os = $os.Caption; build = $os.BuildNumber; arch = $os.OSArchitecture
  cpu = @{ name = $cpu.Name; cores = $cpu.NumberOfCores; threads = $cpu.NumberOfLogicalProcessors; mhz = $cpu.MaxClockSpeed }
  gpus = $gpus; mem = $mem
  board = @{ man = $bb.Manufacturer; product = $bb.Product }
  bios = @{ ver = $bios.SMBIOSBIOSVersion; date = [string]$bios.ReleaseDate }
  disks = $disks; vols = $vols; battery = ($bat -gt 0)
}
$r | ConvertTo-Json -Depth 5 -Compress
