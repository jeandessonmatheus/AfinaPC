$ErrorActionPreference = 'Stop'
try {
  Restart-Service -Name bthserv -Force
  'bthserv: ' + (Get-Service -Name bthserv).Status
} catch { 'Erro: ' + $_.Exception.Message; exit 1 }
