# CPU temperature read from the processor itself, through the PawnIO driver (optional, needs admin).
# Many boards do not report it to Windows. Only reads: the modules in ps/pawnio allow a fixed list of registers.
$pawnDll = Join-Path $env:ProgramFiles 'PawnIO\PawnIOLib.dll'
Add-Type (@'
using System; using System.Runtime.InteropServices; using System.Security.AccessControl; using System.Security.Principal; using System.Threading;
public static class CpuTemp {
  const string Dll = @"__DLL__";
  [DllImport(Dll)] static extern int pawnio_open(out IntPtr h);
  [DllImport(Dll)] static extern int pawnio_load(IntPtr h, byte[] blob, IntPtr size);
  [DllImport(Dll, CharSet = CharSet.Ansi)] static extern int pawnio_execute(IntPtr h, string name, ulong[] input, IntPtr inSize, ulong[] output, IntPtr outSize, out IntPtr ret);
  [DllImport(Dll)] static extern int pawnio_close(IntPtr h);
  static IntPtr dev; static bool amd; static double offset; static Mutex pci;

  // Same rules as the Linux k10temp driver: 0.125 C steps, a 49 C shift in one range, and a marketing offset on a few chips
  public static double Amd(ulong raw, double off) {
    double t = (raw >> 21 & 0x7FF) * 0.125;
    if ((raw & 0x80000) != 0 || (raw & 0x30000) == 0x30000) t -= 49;
    return t - off;
  }
  public static double AmdOffset(string cpu) {
    foreach (string s in new[] { "1600X", "1700X", "1800X" }) if (cpu.Contains("Ryzen") && cpu.Contains(s)) return 20;
    if (cpu.Contains("Ryzen 7 2700X")) return 10;
    if (cpu.Contains("Threadripper 19") || cpu.Contains("Threadripper 29")) return 27;
    return 0;
  }
  // Intel reports how far the package is from its limit (TjMax)
  public static double Intel(ulong status, ulong target) {
    ulong max = target >> 16 & 0xFF;
    return max == 0 ? 0 : (double)max - (status >> 16 & 0x7F);
  }

  public static bool Open(string cpu, bool isAmd, byte[] module) {
    amd = isAmd; offset = AmdOffset(cpu);
    if (pawnio_open(out dev) != 0) { dev = IntPtr.Zero; return false; }
    if (pawnio_load(dev, module, new IntPtr(module.Length)) != 0) { pawnio_close(dev); dev = IntPtr.Zero; return false; }
    if (amd) {
      // Name and access shared by every hardware monitor, so two of them never use the same register pair at once
      MutexSecurity all = new MutexSecurity(); bool made;
      all.AddAccessRule(new MutexAccessRule(new SecurityIdentifier(WellKnownSidType.WorldSid, null), MutexRights.FullControl, AccessControlType.Allow));
      pci = new Mutex(false, @"Global\Access_PCI", out made, all);
    }
    return true;
  }
  static bool Ask(string name, ulong reg, out ulong value) {
    ulong[] o = new ulong[1]; IntPtr n;
    int hr = pawnio_execute(dev, name, new ulong[] { reg }, new IntPtr(1), o, new IntPtr(1), out n);
    value = o[0]; return hr == 0 && n.ToInt64() == 1;
  }
  // Celsius, or 0 when there is no trustworthy reading
  public static int Read() {
    if (dev == IntPtr.Zero) return 0;
    double t = 0; ulong a, b;
    if (amd) {
      bool mine; try { mine = pci.WaitOne(50); } catch (AbandonedMutexException) { mine = true; }
      if (!mine) return 0;
      try { if (Ask("ioctl_read_smn", 0x59800, out a)) t = Amd(a, offset); } finally { pci.ReleaseMutex(); }
    } else if (Ask("ioctl_read_msr", 0x1B1, out a) && Ask("ioctl_read_msr", 0x1A2, out b)) t = Intel(a, b);
    return t > 0 && t < 126 ? (int)Math.Round(t) : 0;
  }
}
'@.Replace('__DLL__', $pawnDll))

function Open-CpuTemp {
  if (-not (Test-Path -LiteralPath $pawnDll)) { return $false }
  $c = Get-ItemProperty 'HKLM:\HARDWARE\DESCRIPTION\System\CentralProcessor\0'
  $amd = $c.VendorIdentifier -eq 'AuthenticAMD'
  if (-not $amd -and $c.VendorIdentifier -ne 'GenuineIntel') { return $false }
  $file = Join-Path $PSScriptRoot ('pawnio\' + $(if ($amd) { 'AMDFamily17.bin' } else { 'IntelMSR.bin' }))
  try { return [CpuTemp]::Open([string]$c.ProcessorNameString, $amd, [IO.File]::ReadAllBytes($file)) } catch { return $false }
}
