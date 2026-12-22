$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type 'using System;using System.Runtime.InteropServices;public class FG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);}'
$nv = Get-Command nvidia-smi -ErrorAction SilentlyContinue
$tick = 0; $cpuT = $null; $gpuT = $null; $gpuW = $null
while ($true) {
  $t0 = Get-Date
  $cpu = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime
  $gp = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Where-Object { $_.Name -like '*engtype_3D*' } | Measure-Object UtilizationPercentage -Sum
  $gpu = [math]::Min(100, [int]$gp.Sum)
  $vm = Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUAdapterMemory | Measure-Object DedicatedUsage -Sum
  $pi = Get-CimInstance Win32_PerfFormattedData_Counters_ProcessorInformation -Filter "Name='_Total'"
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
  $obj = @{ cpu = [int]$cpu; gpu = $gpu; vram = [int64]$vm.Sum; mhz = [int]$pi.ProcessorFrequency; cpuT = $cpuT; gpuT = $gpuT; gpuW = $gpuW; fg = $fg }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  $tick++
  $left = 1000 - ((Get-Date) - $t0).TotalMilliseconds
  if ($left -lt 100) { $left = 100 }
  Start-Sleep -Milliseconds ([int]$left)
}
