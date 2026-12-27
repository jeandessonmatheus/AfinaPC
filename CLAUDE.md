# AfinaPC — guia para o Claude Code

Otimizador e mantenedor de Windows **gratuito e de código aberto** (Electron + Node.js, sem frameworks no front).
Identidade própria: nome AfinaPC, tema roxo escuro, logo "A" em gradiente. **Não copiar nome, logo, textos ou visual
de produtos comerciais** (o projeto nasceu como alternativa grátis a um otimizador pago; só a *funcionalidade* é inspirada).

Idioma da interface e dos comentários: **português do Brasil**.

## Como rodar

```powershell
npm install
npm start          # roda em modo dev; abra o terminal como Administrador para os ajustes funcionarem
npm run check      # valida o catálogo de ajustes (ids únicos, campos obrigatórios)
npm run dist       # gera instalador NSIS + versão portátil em dist/ (pede admin ao abrir)
```

Teste da interface sem Windows (usa backend simulado): `node test/ui-test.js <pasta-para-prints>` (precisa do `playwright`).

## Arquitetura

```
main.js            Janela, bandeja, overlay (janela transparente click-through), atalho global, sampler, IPC
preload.js         Ponte segura: window.afina.call(nome, ...args) e window.afina.on(evento, cb)
src/util.js        run()/ps()/psFile() (execFile, sem shell), reg add/delete, JSON em userData, isAdmin
src/tweaks.js      CATÁLOGO de ~120 ajustes + motor de aplicar/desfazer (guarda valores anteriores em applied.json)
src/handlers.js    Todas as chamadas da interface: manutenção, limpeza, RAM, inicialização, check-up, jogos,
                   winget, rede, Defender, perfis, Boost, config
src/gamewatch.js   Decide quando a cor de um jogo entra e sai (função pura, testada em test/check.js)
src/clips.js       Clipes: captura (ddagrab) e codificação na GPU em pedaços de 2 s, som à parte, junção ao salvar
src/update.js      Atualização pelo GitHub Releases (electron-updater): só avisa; baixar e instalar depende do clique
src/fps.js         FPS pelo PresentMon 2.6.1 (Intel, MIT), que vai junto em ps/presentmon. Precisa de administrador
ps/*.ps1           Scripts PowerShell (somente ASCII! o PS 5.1 lê arquivos sem BOM como ANSI)
renderer/          index.html + app.js (todas as páginas) + styles.css; overlay.html/overlay.js
data/apps.json     Lista de apps do winget (id, nome, categoria, código aberto)
renderer/apps/     Ícone de cada app: `<id>.png` 96x96 + origem em sources.json. App novo precisa dos dois (o `check` cobra);
                   sem ícone oficial confiável, fica a letra e o id entra em `noIcon` no test/check.js. Não inventar ícone
data/gpus.json     Desempenho relativo APROXIMADO das placas (RTX 4090 = 100). Editável
test/              mock.js (backend falso), ui-test.js (Playwright), check.js
```

### Publicar uma versão
1. Suba `version` no `package.json`, rode `npm run check` e `npm run dist`. Na primeira vez, o `dist` precisa de um terminal como
   administrador ou do Modo de Desenvolvedor: o electron-builder cria atalhos simbólicos ao extrair as ferramentas.
2. Anexe à release `v<versão>` do GitHub, de `dist/`: `AfinaPC-Setup-*.exe`, `AfinaPC-Setup-*.exe.blockmap`, `AfinaPC-Portatil-*.exe` e `latest.yml`.
   Sem o `latest.yml` os apps instalados não enxergam a versão. Rascunho e pré-lançamento não são oferecidos.
- Não volte para o electron-builder 25: o instalador dele travava em cerca de 1 a cada 5 execuções (`System.dll`, 0xc0000005). O `toolsets.nsis` 1.2.1 (beta) não compila no Windows.
- Instalação em Arquivos de Programas (`perMachine`): o app roda como administrador, então a pasta dele não pode ser gravável por programas comuns.
- A atualização confere o SHA-512 do `latest.yml`. Sem assinatura, a segurança depende da conta do GitHub (use verificação em duas etapas).
- `cleanup()` em main.js roda antes de instalar: devolve as cores do jogo e salva a gravação.

### Regras de segurança (manter)
- O renderer **nunca** manda comandos: só nomes de chamada da lista em `handlers.js`. Ids de ajuste, apps (winget)
  e categorias de limpeza são validados contra listas fixas. Destinos de rede passam por regex.
- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, CSP no HTML, `validSender` no IPC.
- Processos externos com `execFile`/`spawn` e argumentos em array. Strings em PowerShell passam por `U.psq()`.
- O app nunca desliga o antivírus nem o Windows Update à força; "Liberar no Defender" só exclui a pasta do app.

- A política dos Widgets (`Policies\Microsoft\Dsh`) é protegida pelo driver UCPD do Windows 11, até para administrador. Não contornar (cópia do `reg.exe`, desligar o driver):
  o ajuste `deb_widgets` tenta a política e, se for recusada, desinstala o pacote de Widgets da conta.

### Formato de um ajuste (src/tweaks.js)
```js
add({ id, pages: ['windows'], level: 'essential'|'recommended'|'optional', group, tags: ['FPS','INPUT LAG','REDE','PRIVACIDADE','IA','LIMPO'],
  name, desc, warn, reboot, lap /* gasta bateria */,
  regs: [r(hiveKey, valueName, 'REG_DWORD'|'REG_SZ', on, offPadrao|null)],
  services: [{ n, onMode: 'Manual'|'Disabled', cfgOn: 'demand'|'disabled', stop }],
  tasks: [{ p: '\\Microsoft\\Windows\\...\\', n }],
  pc: [{ sub, set, on, off }],      // powercfg no plano ativo (AC e DC)
  custom: 'nomeEmCUSTOM', post: 'explorer'|'mouse' })
```
Opcionais: `needs: ['%ProgramFiles%\\...']` (basta um existir) e `min: 22000` (build mínima); fora disso o ajuste aparece como indisponível.
Serviço aceita `delayed: true` (volta como automático atrasado) e `cfgOff` (modo ao desfazer sem histórico).
`test/engine.js` aplica e desfaz os ajustes num registro simulado; `npm run check` roda junto e cobra tradução EN/ES de nome, descrição e aviso.
Desfazer: os valores originais são gravados **antes** de mexer e nunca são trocados por uma segunda aplicação; se algo falhar, o histórico fica.
Estado "ativo" = todos os componentes no valor `on`. Desfazer restaura o valor anterior gravado; sem histórico, usa `off`.

## Velocidade (não regredir)
- Nenhuma tela espera leitura lenta: ela abre com a última leitura (`S.seen`, `S.clean`) ou com "Analisando…" e se atualiza depois. Medido: Painel em 0,4 s e troca de tela em até 0,1 s.
- `PAGES[id]` não espera PowerShell (exceção: `tmonitor` e `placas` aguardam `S.hw`, só nos ~2 s após abrir o app). Leitura lenta entra por `live(chamada, caixa, desenhar)`: mostra a última leitura (`last`), relê e redesenha só se mudou e ninguém estiver mexendo ali.
  Lista de ajustes: `seenTweaks()` + `refreshTweaks()`. Chamada que grava precisa estar em `WRITES` (ou `CHANGES`), senão a tela volta com dado velho. O `check:tabs` segura cada leitura e cobra a tela aberta.
- Cada PowerShell custa ~200 ms só para abrir: leia em lote. Em `readall.ps1`, registro e COM no lugar de `Get-CimInstance`/`Get-ScheduledTask` (5 s a menos).
- Trocar de tela com tarefa rodando: `track()`/`busy()` contam a tarefa e `go()` guarda a tela em `kept`, que volta como estava; a faixa `#work` avisa nas outras telas. Tarefa nova usa `busy()` ou `track()` e, no fim, `refresh(id)` em vez de `go(id)`, para não puxar a pessoa de volta. Teste: `npm run check:tabs`.
- `syncSampler()` em main.js: o medidor só roda com o overlay ligado ou com a janela à vista numa tela que mostra os números.

## Sistema visual (redesign v2, "Dark Premium Gaming")

- Tema padrão **roxo** (escuro) e **roxo-claro**; os tokens ficam em `renderer/styles.css` (`:root`). Paleta oficial:
  fundo `#080817`, secundário `#0D0D20`, roxo `#7100FF`/`#A020F0`, azul `#00C8FF`, verde `#00D878`, laranja `#FF9D24`,
  texto `#F5F5FF`, texto secundário `#9292AA`. Temas extras: rosa, rosa-claro, esmeralda, grafite, claro.
  `getCfg()` migra uma única vez quem tinha o rosa de fábrica (`uiRev`).
- Cor por métrica: `--c-ram/cpu/gpu/disk/temp/net`. Ilustrações próprias (logo, foguete, chip, torre) em `renderer/art.js`.
- Menu de 10 itens (`NAV` em app.js); as demais páginas são subabas (`#subnav`, `navOf()`). Página nova precisa entrar no `NAV`.
- Janela sem moldura (`titleBarStyle: hidden` + `titleBarOverlay`): os 34 px do topo (`--bar`) arrastam a janela.
  Botão que ficar nessa faixa precisa de `-webkit-app-region: no-drag`.
- Capas de jogos: `games:cover` lê a imagem que a Steam já guarda no PC ou, nos jogos da EA, `EAAntiCheat.splash.png` da pasta do jogo (deitada: classe `wide`); sem elas, tile em gradiente com a inicial.
- Textos: escreva em português e inclua a frase em EN e ES em `renderer/i18n.js`. Com valores, use tf`...`
  (chave com `{0}`, `{1}`); `npm run check` acusa frase `tf` sem tradução.
- Não há plano pago, conta nem login: nome e e-mail do perfil são opcionais e ficam só em config.json.
- Ícones **Lucide** embutidos em `renderer/icons.js` (gerado do pacote `lucide-static`, licença ISC). Use `icon('nome', tamanho)`.
  Para incluir um ícone novo, copie o conteúdo interno do SVG do pacote para o objeto `window.LUCIDE`.
- Fonte **Inter** local em `renderer/fonts/` (OFL). Sem CDN: a CSP bloqueia recursos externos.
- Componentes em `app.js`: `head()`, `card()`, `cardTitle()`, `sw()` (switch), `btn()`, `ring()`, `spark()` (gráfico SVG),
  `toast()`, `modal()`/`confirmBox()`, `skeleton()` (carregamento), `empty()`, `searchBox()`, `logBox()`.
- Troca de página sem animação (o skeleton só aparece se a tela passar de 120 ms), tooltips por `data-tip`, toasts com ícone.
- Regras do redesign: nada de botão falso ou dado inventado. A "Saúde" do Painel cobra só os ajustes que "Otimizar agora" aplica (`basic` em `tweaks:list`) e é calculada só com dados reais
  (ajustes recomendados ativos, espaço em disco, uso de RAM, data da última manutenção) e mostra os critérios.

### Funções adicionadas no redesign
- `ps/input.ps1` + `input:get/set`: velocidade do ponteiro, linhas por rolagem, duplo clique, atraso e velocidade de
  repetição do teclado via `SystemParametersInfo` (persistente, flag 3). **Não testado em Windows.**
- `appx:list/remove`: remove apps pré-instalados da Microsoft (lista fixa `BLOAT` em handlers.js), só da conta atual.
  Não tem desfazer (reinstala pela Store); a interface avisa e pede confirmação.
- Perfis Equilibrado, Desempenho, Jogos, Economia (+ Sem IA e Padrão do Windows) em `profileIds()`.
- Históricos: `maint-history.json`, `startup-history.json`, `clean-history.json`, `appx-history.json` em userData.
- Eventos `job:step` (etapas em tempo real) para Otimização completa, Manutenção e Instalar apps.
- Segundo plano (`ctx.background` em handlers.js, a cada 5 s): cores por jogo entram e saem com o processo do jogo, e
  `ramAuto` libera a RAM acima de 85%. Só o vigia aplica cor de jogo; ele nunca grava em `cfg.color`. Ao sair, o app
  espera as cores voltarem (`before-quit`). Com algo disso ligado, fechar a janela deixa o app na bandeja.
- Clipes: `renderer/audio.html` é uma janela oculta que capta o som do Windows (loopback do Chromium) e manda PCM por `clips:pcm`.
  O som **não** entra no FFmpeg da captura: isso fazia o vídeo perder quadros. `h264_amf` só aceita o quadro via `vpp_amf`.
- Overlay por jogo: `gameSettings[id].overlay` = `{ mode, pos, metrics }`; `overlayCfg()` em main.js junta com o geral. `pos: 'xy'` é o ponto arrastado.
- Lojas EA, Battle.net e Xbox: `ps/games.ps1`. Battle.net e Xbox **não foram testadas com jogos reais**.
- `ram:close`: pede para o programa fechar (`CloseMainWindow`), nunca à força. A regra do que pode ser fechado fica em `ps/ram-list.ps1`.
- Jogos: opção por jogo "Perfil de desempenho: Jogos" (aplica o perfil antes de abrir).

## O que foi validado e o que NÃO foi

Validado no Linux (sem Windows): sintaxe de todos os .js, catálogo sem ids duplicados, as 25 telas abrindo sem erro
com backend simulado, interações principais (alternar ajuste, aplicar recomendados, perda de pacotes, check-up,
teste de monitor, troca de tema).

Rodou no Windows 11 (RX 7600): todas as telas abrem com o backend real e os clipes gravam a 60 fps com som.
**Ainda não testado:** aplicar os ajustes de verdade, como administrador, no Windows 10 e no 11. Pontos com maior chance de ajuste:
1. `ps/display.ps1` (taxa de atualização máxima via ChangeDisplaySettingsEx) — testar com 2 monitores.
2. `ps/sampler.ps1` — contadores CIM de GPU (`Win32_PerfFormattedData_GPUPerformanceCounters_*`) e temperatura.
   A temperatura da GPU vem do `D3DKMTQueryAdapterInfo` (qualquer marca, sem administrador; testada na RX 7600); com `nvidia-smi`, ele tem prioridade
   porque também dá o consumo em watts. A AMD devolve consumo 0 por essa via.
   A temperatura da CPU vem de `ps/cputemp.ps1` pelo driver opcional PawnIO (só leitura, precisa de administrador; módulos assinados em `ps/pawnio`, LGPL).
   Acesso ao Ryzen sempre dentro da trava `Global\Access_PCI`, dividida com outros monitores. Sem o driver, tenta `MSAcpi_ThermalZoneTemperature`, que muitas placas-mãe não têm.
   **Intel não foi testado em PC real.**
3. `src/fps.js`: ao parar, encerra também a sessão `AfinaPC` do Windows (`logman query -ets` não pode listá-la depois). Teste real, como administrador: `test/fps-live.js`.
   Com o anti-cheat da EA rodando (Battlefield 6), o Windows nega a captura (código 6) e o overlay usa o FPS do driver da AMD (`AmdFps` em `ps/sampler.ps1`, função ADL2_Adapter_FrameMetrics); em outras marcas mostra "bloqueado".
   Não forçar a captura nem entrar no processo do jogo: pode punir a conta da pessoa.
4. `readall.ps1` / `checkup.ps1` / `startup-list.ps1` — conferir saída JSON com 0 ou 1 item (o código já normaliza com `[].concat`).
5. Detecção de jogos da Epic (`.item` em ProgramData) e da Steam (`libraryfolders.vdf`).
6. Valores de registro de políticas novas (Paint, Bloco de Notas, Click to Do, Recall) — confirmar nas builds atuais do Windows 11.

## Próximos passos sugeridos
- [ ] Testar tudo em Windows 10 e 11 como administrador e corrigir o que falhar.
- [ ] Assinatura do executável.
