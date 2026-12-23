$ErrorActionPreference = 'Stop'
# Win+Ctrl+Shift+B: the Windows shortcut that restarts the graphics driver
Add-Type -Name Kb -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);'
$keys = 0x5B, 0x11, 0x10, 0x42
foreach ($k in $keys) { [W.Kb]::keybd_event($k, 0, 0, [UIntPtr]::Zero) }
Start-Sleep -Milliseconds 80
[array]::Reverse($keys)
foreach ($k in $keys) { [W.Kb]::keybd_event($k, 0, 2, [UIntPtr]::Zero) }
'Win+Ctrl+Shift+B enviado ao Windows.'
