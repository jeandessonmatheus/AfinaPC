param([string]$Action = 'info', [string]$Dev = '', [int]$Hz = 0)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class Disp {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public struct DEVMODE {
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
    public short dmSpecVersion; public short dmDriverVersion; public short dmSize; public short dmDriverExtra;
    public int dmFields;
    public int dmPositionX; public int dmPositionY; public int dmDisplayOrientation; public int dmDisplayFixedOutput;
    public short dmColor; public short dmDuplex; public short dmYResolution; public short dmTTOption; public short dmCollate;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
    public short dmLogPixels; public int dmBitsPerPel; public int dmPelsWidth; public int dmPelsHeight;
    public int dmDisplayFlags; public int dmDisplayFrequency;
    public int dmICMMethod; public int dmICMIntent; public int dmMediaType; public int dmDitherType;
    public int dmReserved1; public int dmReserved2; public int dmPanningWidth; public int dmPanningHeight;
  }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public struct DISPLAY_DEVICE {
    public int cb;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
    public int StateFlags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
  }
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern bool EnumDisplaySettings(string dev, int mode, ref DEVMODE dm);
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern int ChangeDisplaySettingsEx(string dev, ref DEVMODE dm, IntPtr hwnd, int flags, IntPtr lp);
  [DllImport("user32.dll", CharSet = CharSet.Ansi)] public static extern bool EnumDisplayDevices(string dev, int idx, ref DISPLAY_DEVICE dd, int flags);
  static DEVMODE NewMode() { DEVMODE d = new DEVMODE(); d.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE)); return d; }
  public static string[] Devices() {
    List<string> l = new List<string>();
    DISPLAY_DEVICE dd = new DISPLAY_DEVICE(); dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
    for (int i = 0; EnumDisplayDevices(null, i, ref dd, 0); i++) {
      if ((dd.StateFlags & 1) != 0) l.Add(dd.DeviceName);
      dd = new DISPLAY_DEVICE(); dd.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE));
    }
    return l.ToArray();
  }
  public static int[] Info(string dev) {
    DEVMODE cur = NewMode();
    if (!EnumDisplaySettings(dev, -1, ref cur)) return null;
    int max = cur.dmDisplayFrequency;
    DEVMODE m = NewMode();
    for (int i = 0; EnumDisplaySettings(dev, i, ref m); i++) {
      if (m.dmPelsWidth == cur.dmPelsWidth && m.dmPelsHeight == cur.dmPelsHeight && m.dmBitsPerPel == cur.dmBitsPerPel && m.dmDisplayFrequency > max) max = m.dmDisplayFrequency;
      m = NewMode();
    }
    return new int[] { cur.dmPelsWidth, cur.dmPelsHeight, cur.dmDisplayFrequency, max };
  }
  public static int SetHz(string dev, int hz) {
    DEVMODE cur = NewMode();
    if (!EnumDisplaySettings(dev, -1, ref cur)) return -99;
    cur.dmDisplayFrequency = hz;
    cur.dmFields = cur.dmFields | 0x400000;
    return ChangeDisplaySettingsEx(dev, ref cur, IntPtr.Zero, 1, IntPtr.Zero);
  }
}
"@
if ($Action -eq 'info') {
  $out = @()
  foreach ($d in [Disp]::Devices()) {
    $i = [Disp]::Info($d)
    if ($i) { $out += @{ dev = $d; w = $i[0]; h = $i[1]; cur = $i[2]; max = $i[3] } }
  }
  ConvertTo-Json -InputObject @($out) -Compress
} elseif ($Action -eq 'set') {
  [string][Disp]::SetHz($Dev, $Hz)
}
