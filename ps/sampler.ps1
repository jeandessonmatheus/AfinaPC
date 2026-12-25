$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type 'using System;using System.Runtime.InteropServices;public class FG{[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")]public static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);}'
# GPU temperature through the call Task Manager uses (D3DKMT): any brand with a WDDM 2.4+ driver, no admin needed
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class GpuTemp {
  [StructLayout(LayoutKind.Sequential)] struct Adapter { public uint h; public uint luidLow; public int luidHigh; public uint sources; public int present; }
  [StructLayout(LayoutKind.Sequential)] struct EnumArgs { public uint count; public IntPtr list; }
  [StructLayout(LayoutKind.Sequential)] struct Query { public uint h; public int type; public IntPtr data; public uint size; }
  [StructLayout(LayoutKind.Sequential)] struct Perf { public uint index; public ulong memHz, memMaxHz, memMaxOcHz, memBand, pcieBand; public uint fanRpm, power, temp; public byte state; }
  [DllImport("gdi32.dll")] static extern int D3DKMTEnumAdapters2(ref EnumArgs e);
  [DllImport("gdi32.dll")] static extern int D3DKMTQueryAdapterInfo(ref Query q);
  [DllImport("gdi32.dll")] static extern int D3DKMTCloseAdapter(ref uint h);
  static bool Ask(uint h, int type, IntPtr data, int size) {
    Query q = new Query(); q.h = h; q.type = type; q.data = data; q.size = (uint)size;
    return D3DKMTQueryAdapterInfo(ref q) == 0;
  }
  // Celsius of the adapter with the most dedicated memory; 0 when the driver does not report it
  public static int Read() {
    EnumArgs e = new EnumArgs(); if (D3DKMTEnumAdapters2(ref e) != 0 || e.count == 0) return 0;
    int step = Marshal.SizeOf(typeof(Adapter)), ps = Marshal.SizeOf(typeof(Perf)), temp = 0; long most = 0;
    e.list = Marshal.AllocHGlobal(step * (int)e.count); IntPtr buf = Marshal.AllocHGlobal(ps);
    try {
      if (D3DKMTEnumAdapters2(ref e) != 0) return 0;
      for (int i = 0; i < e.count; i++) {
        Adapter a = (Adapter)Marshal.PtrToStructure(new IntPtr(e.list.ToInt64() + i * step), typeof(Adapter));
        if (Ask(a.h, 3, buf, 24) && Marshal.ReadInt64(buf) > most) {
          most = Marshal.ReadInt64(buf);
          Marshal.StructureToPtr(new Perf(), buf, false);
          temp = Ask(a.h, 62, buf, ps) ? (int)((Perf)Marshal.PtrToStructure(buf, typeof(Perf))).temp : 0;
        }
        D3DKMTCloseAdapter(ref a.h);
      }
    } finally { Marshal.FreeHGlobal(e.list); Marshal.FreeHGlobal(buf); }
    return temp > 0 && temp < 1500 ? (int)Math.Round(temp / 10.0) : 0;
  }
}
'@
# FPS reported by the AMD driver itself (ADL), for games whose anti-cheat denies the Windows capture. No admin needed.
# shortcut: reads the first display of the first supported adapter; pick the display the game is on if that proves wrong
$amdFps = $false
if (Test-Path -LiteralPath "$env:SystemRoot\System32\atiadlxx.dll") {
  Add-Type @'
using System; using System.Runtime.InteropServices;
public static class AmdFps {
  const string Dll = "atiadlxx.dll"; const CallingConvention C = CallingConvention.Cdecl;
  delegate IntPtr Alloc(int size); static Alloc alloc = Marshal.AllocHGlobal;
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32), DllImport(Dll, CallingConvention = C)] static extern int ADL2_Main_Control_Create(Alloc cb, int connected, out IntPtr ctx);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32), DllImport(Dll, CallingConvention = C)] static extern int ADL2_Adapter_NumberOfAdapters_Get(IntPtr ctx, out int n);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32), DllImport(Dll, CallingConvention = C)] static extern int ADL2_Adapter_FrameMetrics_Caps(IntPtr ctx, int adapter, out int supported);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32), DllImport(Dll, CallingConvention = C)] static extern int ADL2_Adapter_FrameMetrics_Start(IntPtr ctx, int adapter, int display);
  [DefaultDllImportSearchPaths(DllImportSearchPath.System32), DllImport(Dll, CallingConvention = C)] static extern int ADL2_Adapter_FrameMetrics_Get(IntPtr ctx, int adapter, int display, out float fps);
  static IntPtr ctx; static int adapter = -1;
  public static bool Open() {
    int n, ok;
    if (ADL2_Main_Control_Create(alloc, 1, out ctx) != 0 || ADL2_Adapter_NumberOfAdapters_Get(ctx, out n) != 0) return false;
    for (int i = 0; i < n; i++)
      if (ADL2_Adapter_FrameMetrics_Caps(ctx, i, out ok) == 0 && ok == 1 && ADL2_Adapter_FrameMetrics_Start(ctx, i, 0) == 0) { adapter = i; return true; }
    return false;
  }
  public static int Read() { float f; return ADL2_Adapter_FrameMetrics_Get(ctx, adapter, 0, out f) == 0 && f > 0 && f < 2000 ? (int)Math.Round(f) : 0; }
}
'@
  try { $amdFps = [AmdFps]::Open() } catch { }
}
# Compiling the CPU reader costs about half a second, so only when its driver is there
$cpuSensor = $false
if (Test-Path -LiteralPath (Join-Path $env:ProgramFiles 'PawnIO\PawnIOLib.dll')) { . "$PSScriptRoot\cputemp.ps1"; $cpuSensor = Open-CpuTemp }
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
  if ($cpuSensor) {
    $c = [CpuTemp]::Read(); $cpuT = $(if ($c) { $c } else { $null })
  } elseif ($tick % 3 -eq 0) {
    $z = Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | Select-Object -First 1
    if ($z) { $cpuT = [math]::Round($z.CurrentTemperature / 10 - 273.15) }
  }
  if ($tick % 2 -eq 0) {
    $gpuT = $null; $gpuW = $null
    if ($nv) {
      $o = & nvidia-smi --query-gpu=temperature.gpu,power.draw --format=csv,noheader,nounits
      if ($o) { $f = ([string]$o).Split(','); $gpuT = [int]$f[0].Trim(); $gpuW = [math]::Round([double]$f[1].Trim()) }
    }
    if (-not $gpuT) { $c = [GpuTemp]::Read(); if ($c) { $gpuT = $c } }
  }
  $fg = ''
  try {
    $h = [FG]::GetForegroundWindow(); $fpid = [uint32]0
    [void][FG]::GetWindowThreadProcessId($h, [ref]$fpid)
    $fg = (Get-Process -Id $fpid -ErrorAction SilentlyContinue).ProcessName
  } catch {}
  $drvFps = $null
  if ($amdFps) { $c = [AmdFps]::Read(); if ($c) { $drvFps = $c } }
  $obj = @{ drvFps = $drvFps; cpu = [int]$cpu; gpu = $gpu; vram = [int64]$vm.Sum; mhz = [int]$pi.ProcessorFrequency; cpuT = $cpuT; gpuT = $gpuT; gpuW = $gpuW; fg = $fg; disk = $disk; down = $down; up = $up }
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress))
  [Console]::Out.Flush()
  $tick++
  $left = 1000 - ((Get-Date) - $t0).TotalMilliseconds
  if ($left -lt 100) { $left = 100 }
  Start-Sleep -Milliseconds ([int]$left)
}
