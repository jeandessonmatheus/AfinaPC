$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Name Mem -Namespace W -MemberDefinition '[DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);'
$before = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB
Get-Process | ForEach-Object { try { [void][W.Mem]::EmptyWorkingSet($_.Handle) } catch {} }
Start-Sleep -Milliseconds 800
$after = (Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory * 1KB
@{ before = [int64]$before; after = [int64]$after } | ConvertTo-Json -Compress
