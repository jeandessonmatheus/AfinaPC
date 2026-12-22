param([string]$Action = 'get', [string]$Key = '', [int]$Value = 0)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Namespace W -Name S -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, ref uint c, uint d);
[DllImport("user32.dll", EntryPoint = "SystemParametersInfo")] public static extern bool SpiSet(uint a, uint b, IntPtr c, uint d);
[DllImport("user32.dll")] public static extern uint GetDoubleClickTime();
'@
function G($code) { $v = [uint32]0; [void][W.S]::SystemParametersInfo($code, 0, [ref]$v, 0); return $v }
if ($Action -eq 'get') {
  @{ mouseSpeed = (G 0x70); wheelLines = (G 0x68); kbDelay = (G 0x16); kbSpeed = (G 0x0A); dblClick = [W.S]::GetDoubleClickTime() } | ConvertTo-Json -Compress
} elseif ($Action -eq 'set') {
  $ok = $false
  switch ($Key) {
    'mouseSpeed' { $ok = [W.S]::SpiSet(0x71, 0, [IntPtr]$Value, 3) }
    'wheelLines' { $ok = [W.S]::SpiSet(0x69, [uint32]$Value, [IntPtr]::Zero, 3) }
    'kbDelay'    { $ok = [W.S]::SpiSet(0x17, [uint32]$Value, [IntPtr]::Zero, 3) }
    'kbSpeed'    { $ok = [W.S]::SpiSet(0x0B, [uint32]$Value, [IntPtr]::Zero, 3) }
    'dblClick'   { $ok = [W.S]::SpiSet(0x20, [uint32]$Value, [IntPtr]::Zero, 3) }
  }
  if ($ok) { 'ok' } else { throw 'falhou' }
}
