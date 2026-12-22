$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type 'using System;using System.Runtime.InteropServices;public class FG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);}'
$nv = Get-Command nvidia-smi -ErrorAction SilentlyContinue
$tick = 0; $cpuT = $null; $gpuT = $null; $gpuW = $null; $disk = $null; $prev = $null; $prevAt = $null
while ($true) {
  $t0 = Get-Date
  $cpu = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
  $gp = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.Name -like '*engtype_3D*' } | Measure-Object UtilizationPercentage -Sum
  $gpu = [math]::Min(100, [int]$gp.Sum)
  $vm = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object DedicatedUsage -Sum
  $pi = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
  # Each CIM query costs about 300 ms, so disk is read every other tick and network uses the cheap .NET counters
  if ($tick % 2 -eq 0) {
    $idle = (Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk -Filter "Name='_Total'").PercentIdleTime
    if ($null -ne $idle) { $disk = 100 - [math]::Min(100, [int]$idle) }
  }
  # Busiest adapter only: a VPN and the real adapter would count the same bytes twice
  $now = Get-Date; $down = $null; $up = $null; $best = -1; $cur = @{}
  foreach ($n in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($n.NetworkInterfaceType -eq 'Loopback' -or $n.OperationalStatus -ne 'Up') { continue }
    $st = $n.GetIPStatistics(); $cur[$n.Id] = @($st.BytesReceived, $st.BytesSent)
    if ($prev -and $prev.ContainsKey($n.Id)) {
      $sec = ($now - $prevAt).TotalSeconds
      $d = [math]::Max(0, ($st.BytesReceived - $prev[$n.Id][0]) / $sec); $u = [math]::Max(0, ($st.BytesSent - $prev[$n.Id][1]) / $sec)
      if ($d + $u -gt $best) { $best = $d + $u; $down = [int64]$d; $up = [int64]$u }
    }
  }
  $prev = $cur; $prevAt = $now
  if ($tick % 3 -eq 0) {
    $z = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
    if ($z) { $cpuT = [math]::Round($z.CurrentTemperature / 10 - 273.15) }
  }
  if ($nv -and ($tick % 2 -eq 0)) {
    $o = & nvidia-smi --query-gpu=temperature.gpu,power.draw --format=csv,noheader,nounits
    if ($o) { $f = ([string]$o).Split(','); $gpuT = [int]$f[0].Trim(); $gpuW = [math]::Round([double]$f[1].Trim()) }
  }
  $fg = ''
  try {
    $h = [FG]::GetForegroundWindow(); $fpid = [uint32]0
    [void][FG]::GetWindowThreadProcessId($h, [ref]$fpid)
    $fg = (Get-Process -Id $fpid -ErrorAction SilentlyContinue).ProcessName
  } catch {}
  $obj = @{ cpu = [int]$cpu; gpu = $gpu; vram = [int64]$vm.Sum; mhz = [int]$pi.ProcessorFrequency; cpuT = $cpuT; gpuT = $gpuT; gpuW = $gpuW; fg = $fg; disk = $disk; down = $down; up = $up }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  $tick++
  $left = 1000 - ((Get-Date) - $t0).TotalMilliseconds
  if ($left -lt 100) { $left = 100 }
  Start-Sleep -Milliseconds ([int]$left)
}
