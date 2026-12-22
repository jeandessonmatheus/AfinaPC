param([string]$Action = 'info', [string]$Dev = '', [double]$Bright = 1, [double]$Contrast = 1, [double]$Gamma = 1, [int]$Temp = 0)
# Controle de cor do monitor pela curva de gama (SetDeviceGammaRamp).
# Somente ASCII (PS 5.1 le arquivo sem BOM como ANSI).
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class GammaCtl {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public struct DISPLAY_DEVICE {
    public int cb;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
    public int StateFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
  }
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern bool EnumDisplayDevices(string dev, int idx, ref DISPLAY_DEVICE dd, int flags);
  [DllImport("gdi32.dll", CharSet = CharSet.Ansi)] public static extern IntPtr CreateDC(string drv, string dev, string outp, IntPtr init);
  [DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr hdc);
  [DllImport("gdi32.dll")] public static extern bool SetDeviceGammaRamp(IntPtr hdc, ushort[] ramp);
  // StateFlags: 1 = attached to desktop, 4 = primary.
  public static List<object> List() {
    List<object> l = new List<object>();
    DISPLAY_DEVICE dd = new DISPLAY_DEVICE(); dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
    for (int i = 0; EnumDisplayDevices(null, i, ref dd, 0); i++) {
      if ((dd.StateFlags & 1) != 0) {
        string name = dd.DeviceString;
        DISPLAY_DEVICE mon = new DISPLAY_DEVICE(); mon.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
        if (EnumDisplayDevices(dd.DeviceName, 0, ref mon, 0) && mon.DeviceString.Length > 0) name = mon.DeviceString;
        Dictionary<string, object> o = new Dictionary<string, object>();
        o["dev"] = dd.DeviceName; o["name"] = name; o["primary"] = (dd.StateFlags & 4) != 0;
        l.Add(o);
      }
      dd = new DISPLAY_DEVICE(); dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
    }
    return l;
  }
  public static bool Apply(string dev, ushort[] ramp) {
    IntPtr hdc = CreateDC("DISPLAY", dev, null, IntPtr.Zero);
    if (hdc == IntPtr.Zero) return false;
    bool ok = SetDeviceGammaRamp(hdc, ramp);
    DeleteDC(hdc);
    return ok;
  }
}
"@
function Build-Ramp([double]$b, [double]$c, [double]$g, [int]$t) {
  if ($g -lt 0.1) { $g = 0.1 }
  # Ganho por canal pela temperatura: quente reduz azul, frio reduz vermelho.
  $u = [double]$t / 100.0
  $rg = 1.0; $gg = 1.0; $bg = 1.0
  if ($u -gt 0) { $gg = 1.0 - 0.10 * $u; $bg = 1.0 - 0.30 * $u }
  elseif ($u -lt 0) { $v = -$u; $rg = 1.0 - 0.25 * $v; $gg = 1.0 - 0.08 * $v }
  $gain = @($rg, $gg, $bg)
  $ramp = New-Object 'uint16[]' 768
  for ($ch = 0; $ch -lt 3; $ch++) {
    for ($i = 0; $i -lt 256; $i++) {
      $v = $i / 255.0
      $v = [Math]::Pow($v, 1.0 / $g)        # gama
      $v = ($v - 0.5) * $c + 0.5            # contraste
      $v = $v * $b * $gain[$ch]             # brilho + temperatura
      if ($v -lt 0) { $v = 0 } elseif ($v -gt 1) { $v = 1 }
      $ramp[$ch * 256 + $i] = [uint16][Math]::Round($v * 65535.0)
    }
  }
  return $ramp
}
if ($Action -eq 'info') {
  ConvertTo-Json -InputObject @([GammaCtl]::List()) -Compress
} elseif ($Action -eq 'set') {
  $ramp = Build-Ramp $Bright $Contrast $Gamma $Temp
  [string]([GammaCtl]::Apply($Dev, $ramp) -and $true)
} elseif ($Action -eq 'reset') {
  $ramp = Build-Ramp 1 1 1 0
  [string]([GammaCtl]::Apply($Dev, $ramp) -and $true)
}
