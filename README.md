# AfinaPC

Otimizador e mantenedor de Windows **gratuito**, sem conta, sem assinatura, sem anúncios e sem telemetria.

> **Em testes.** Nem todos os ajustes foram aplicados num Windows real. Deixe o ponto de restauração ligado nas Configurações antes de otimizar.

## O que ele faz
- **Otimização completa**: um clique aplica os ajustes essenciais e recomendados, limpa o lixo e libera RAM, com ponto de restauração antes.
- **Debloat, Windows, Mouse, Teclado, GPU**: 119 ajustes, cada um com explicação, aviso do que se perde e botão Desfazer.
- **Defender e IA**: desliga Copilot, Recall, Clique para Fazer e a IA do Paint, Bloco de Notas, Edge e pesquisa.
- **Perfis**: pacotes prontos (Equilibrado, Desempenho, Jogos, Economia, Sem IA e Padrão do Windows) e perfis seus, exportáveis.
- **Manutenção**: SFC, DISM, CHKDSK, rede, áudio, Explorer, fila de impressão, Windows Update, TRIM e a Revisão semanal.
- **Limpeza**, **Memória**, **Inicialização**, **Meu PC**, **Check-up** e **Restauração**.
- **Jogos**: encontra jogos da Steam, Epic, EA, Battle.net e Xbox, com "Preparar e jogar", cores e overlay por jogo.
- **Clipes**: guarda os últimos segundos da partida, com som, usando a placa de vídeo (precisa do FFmpeg).
- **Instalar apps**: 299 programas pelo winget, de uma vez.
- **Overlay de jogo**: CPU, GPU, RAM, temperaturas e FPS (com PresentMon) por cima do jogo, com atalho.
- **Ferramentas**: teste de mouse, de monitor (movimento, pixels mortos, vazamento de luz), de velocidade, perda de pacotes e comparador de placas de vídeo.

## Baixar
As versões prontas ficam em [Releases](https://github.com/jeandessonmatheus/AfinaPC/releases): `AfinaPC-Setup` instala e avisa quando sai versão nova; `AfinaPC-Portatil` roda sem instalar e só avisa.

O programa não tem assinatura digital, que é paga. Por isso o Windows pode mostrar o aviso do SmartScreen. Baixe só desta página.

## Como usar (desenvolvimento)
1. Instale o [Node.js LTS](https://nodejs.org).
2. Abra o **PowerShell como Administrador** nesta pasta.
3. `npm install` e depois `npm start`.

## Gerar o instalador
`npm run dist` cria em `dist/` um instalador e uma versão portátil. O app pede permissão de administrador ao abrir, porque mexe em configurações do sistema.

## Temperatura e FPS no overlay
A temperatura da CPU depende da placa-mãe. Se ela não informar, o botão na página Overlay instala o PawnIO, driver gratuito que lê direto do processador (Ryzen e Intel).

O FPS usa o PresentMon, ferramenta gratuita da Intel, que já vem com o app. Ele lê eventos do Windows e não entra no processo do jogo. Alguns anti-cheats, como o da EA (Battlefield 6), impedem essa leitura. Nesses jogos, em placas AMD, o overlay usa o FPS informado pelo driver (sem o 1% low); nas outras, mostra "bloqueado".

## Segurança
O app só acessa a internet para verificar atualizações (GitHub, pode ser desligado em Configurações), nos testes de rede que você inicia e quando instala apps pelo winget.

Tudo o que o app muda fica registrado e pode ser desfeito em **Restauração**. Ele nunca desliga o antivírus nem o Windows Update à força.

Licença: MIT. Ícones: Lucide (ISC). Ícones dos apps: parte do [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) (Apache-2.0), parte dos links reunidos pelo índice do [UniGetUI](https://github.com/Devolutions/UniGetUI) (Chocolatey, Wikimedia e outros) e parte dos sites e repositórios de cada app, redimensionados e alguns com fundo para contraste; a origem de cada um está em `renderer/apps/sources.json`. Os logos são marcas dos seus donos e servem só para identificar cada app; o AfinaPC não tem vínculo com eles. Fonte: Inter (SIL Open Font License). Leitura do processador: [PawnIO.Modules](https://github.com/namazso/PawnIO.Modules) 0.2.12 (LGPL-2.1, sem alterações, em `ps/pawnio`). FPS: [PresentMon](https://github.com/GameTechDev/PresentMon) 2.6.1 (MIT, Intel, sem alterações, em `ps/presentmon`).
