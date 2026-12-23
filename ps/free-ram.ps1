param([switch]$Auto)
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Name Mem -Namespace W -MemberDefinition '[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);'
# In automatic mode the program in front (usually the game) is left alone, so it does not stutter
$front = [uint32]0
if ($Auto) { [void][W.Mem]::GetWindowThreadProcessId([W.Mem]::GetForegroundWindow(), [ref]$front) }
$before = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB
Get-Process | Where-Object { $front -eq 0 -or $_.Id -ne $front } | ForEach-Object { try { [void][W.Mem]::EmptyWorkingSet($_.Handle) } catch {} }
Start-Sleep -Milliseconds 800
$after = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB
@{ before = [int64]$before; after = [int64]$after } | ConvertTo-Json -Compress
