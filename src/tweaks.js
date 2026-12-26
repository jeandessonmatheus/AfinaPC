'use strict';
// Catálogo de ajustes do AfinaPC + motor de aplicar/desfazer.
// Cada ajuste guarda os valores anteriores em applied.json, então "Desfazer" volta ao que estava.
const fs = require('fs');
const path = require('path');
const os = require('os');
const U = require('./util');
const { run, ps, psFile } = U;

const D = 'REG_DWORD', S = 'REG_SZ';
const CU = 'HKCU\\', LM = 'HKLM\\';
const r = (k, n, t, on, off = null) => ({ k, n, t, on: String(on), off: off === null ? null : String(off) });

const C = [];
function add(o) {
  C.push(Object.assign({
    level: 'recommended', tags: [], regs: [], services: [], tasks: [], pc: [],
    warn: '', reboot: false, lap: false, post: null, custom: null, group: 'Geral',
    needs: [], min: 0, // needs: basta um destes caminhos existir; min: build mínima do Windows
  }, o));
}

// ───────────────────────── DEBLOAT ─────────────────────────
add({ id: 'deb_widgets', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['LIMPO'],
  name: 'Desligar os Widgets (notícias e interesses)',
  desc: 'Desliga o painel de Widgets, que fica carregando notícias em segundo plano.', min: 22000, custom: 'widgets',
  warn: 'Se o Windows não deixar mudar essa configuração, o app Widgets é desinstalado desta conta. Desfazer reinstala pela Microsoft Store e precisa de internet.' });

add({ id: 'deb_diagtrack', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Serviço de telemetria (DiagTrack) em Manual',
  desc: 'Coloca "Experiências do Usuário Conectado e Telemetria" em Manual e para o serviço.',
  services: [{ n: 'DiagTrack', onMode: 'Manual', cfgOn: 'demand', stop: true }] });

add({ id: 'deb_edge', pages: ['debloat'], level: 'essential', group: 'Desempenho', tags: ['LIMPO'],
  name: 'Não deixar o Edge carregado sem uso',
  desc: 'Desliga a inicialização acelerada e o modo em segundo plano do Microsoft Edge.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'StartupBoostEnabled', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'BackgroundModeEnabled', D, 0)] });

add({ id: 'deb_chat', pages: ['debloat'], level: 'essential', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem Chat do Teams na barra de tarefas',
  desc: 'Remove o botão de Chat (Teams pessoal) da barra de tarefas e impede que ele volte.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Chat', 'ChatIcon', D, 3), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'TaskbarMn', D, 0, 1)] });

add({ id: 'deb_consumer', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['LIMPO', 'PRIVACIDADE'],
  name: 'Não instalar apps patrocinados sozinho',
  desc: 'Impede o Windows de instalar jogos e apps sugeridos sem perguntar ("experiências do consumidor").',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', 'DisableWindowsConsumerFeatures', D, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SilentInstalledAppsEnabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'PreInstalledAppsEnabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'OemPreInstalledAppsEnabled', D, 0, 1)] });

add({ id: 'deb_telemetry', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Telemetria no mínimo',
  desc: 'Envia à Microsoft só os dados de diagnóstico obrigatórios para a sua edição do Windows.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', 'AllowTelemetry', D, 0)] });

add({ id: 'deb_tasks_telemetry', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar tarefas agendadas de telemetria',
  desc: 'Avaliador de compatibilidade, programa de experiência do usuário e envio de relatórios deixam de acordar sozinhos.',
  tasks: [
    { p: '\\Microsoft\\Windows\\Application Experience\\', n: 'Microsoft Compatibility Appraiser' },
    { p: '\\Microsoft\\Windows\\Application Experience\\', n: 'ProgramDataUpdater' },
    { p: '\\Microsoft\\Windows\\Customer Experience Improvement Program\\', n: 'Consolidator' },
    { p: '\\Microsoft\\Windows\\Customer Experience Improvement Program\\', n: 'UsbCeip' }] });

add({ id: 'deb_tasks_collect', pages: ['debloat'], level: 'essential', group: 'Desempenho', tags: ['LIMPO'],
  name: 'Desligar tarefas de coleta de dados',
  desc: 'Tarefas que coletam dados de disco, uso de recursos e economia de energia em segundo plano.',
  tasks: [
    { p: '\\Microsoft\\Windows\\DiskDiagnostic\\', n: 'Microsoft-Windows-DiskDiagnosticDataCollector' },
    { p: '\\Microsoft\\Windows\\Power Efficiency Diagnostics\\', n: 'AnalyzeSystem' }] });

add({ id: 'deb_appcompat', pages: ['debloat'], level: 'essential', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar a telemetria de compatibilidade',
  desc: 'Para o inventário de programas e o rastreador de aplicativos usados pelo avaliador de compatibilidade.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat', 'AITEnable', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat', 'DisableInventory', D, 1), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\AppCompat', 'DisableUAR', D, 1)] });

add({ id: 'deb_delivery', pages: ['debloat'], level: 'essential', group: 'Atualizações', tags: ['REDE'],
  name: 'Não enviar atualizações para outros PCs',
  desc: 'O Windows deixa de usar a sua internet para distribuir atualizações a outros computadores.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\DeliveryOptimization', 'DODownloadMode', D, 0)] });

add({ id: 'deb_activity', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar o histórico de atividades',
  desc: 'Para de registrar e sincronizar as atividades que você faz no PC (linha do tempo).',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'EnableActivityFeed', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'PublishUserActivities', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'UploadUserActivities', D, 0)] });

add({ id: 'deb_adid', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar o ID de publicidade',
  desc: 'Impede apps de usarem um identificador seu para anúncios personalizados.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo', 'Enabled', D, 0, 1)] });

add({ id: 'deb_tailored', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem experiências personalizadas com diagnóstico',
  desc: 'O Windows não usa seus dados de diagnóstico para sugerir dicas e anúncios sob medida.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Privacy', 'TailoredExperiencesWithDiagnosticDataEnabled', D, 0, 1)] });

add({ id: 'deb_tips', pages: ['debloat'], level: 'recommended', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem dicas e sugestões do Windows',
  desc: 'Desliga sugestões no menu Iniciar, notificações de "dicas" e anúncios na tela de configurações.',
  regs: [
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-338389Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-338388Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-310093Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-338393Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-353694Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-353696Enabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SystemPaneSuggestionsEnabled', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SoftLandingEnabled', D, 0, 1)] });

add({ id: 'deb_lockscreen', pages: ['debloat'], level: 'recommended', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem anúncios na tela de bloqueio',
  desc: 'Remove curiosidades e anúncios do Windows Spotlight na tela de bloqueio.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'RotatingLockScreenOverlayEnabled', D, 0, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\ContentDeliveryManager', 'SubscribedContent-338387Enabled', D, 0, 1)] });

add({ id: 'deb_feedback', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem pedidos de feedback',
  desc: 'O Windows deixa de perguntar o que você achou dele.',
  regs: [r(CU + 'Software\\Microsoft\\Siuf\\Rules', 'NumberOfSIUFInPeriod', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection', 'DoNotShowFeedbackNotifications', D, 1)] });

add({ id: 'deb_werr', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar o relatório de erros',
  desc: 'Para a coleta e o envio de relatórios de falhas à Microsoft. Os erros continuam no Visualizador de Eventos.',
  warn: 'Evite se você ajuda a Microsoft a diagnosticar falhas de propósito.',
  regs: [r(LM + 'SOFTWARE\\Microsoft\\Windows\\Windows Error Reporting', 'Disabled', D, 1, 0)] });

add({ id: 'deb_bing', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem Bing e sugestões da web na busca',
  desc: 'A busca do Iniciar procura só no PC, sem mandar o que você digita para a internet.',
  regs: [r(CU + 'Software\\Policies\\Microsoft\\Windows\\Explorer', 'DisableSearchBoxSuggestions', D, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'BingSearchEnabled', D, 0, 1)] });

add({ id: 'deb_dmwap', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar o serviço de push de telemetria (dmwappushservice)',
  desc: 'Serviço que encaminha mensagens de gerenciamento e telemetria.',
  services: [{ n: 'dmwappushservice', onMode: 'Disabled', cfgOn: 'disabled', stop: true }] });

add({ id: 'deb_location', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar a localização do Windows',
  desc: 'Bloqueia o serviço de localização para todos os apps.',
  warn: 'Mapas, clima e "Encontrar meu dispositivo" deixam de funcionar.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\LocationAndSensors', 'DisableLocation', D, 1)] });

add({ id: 'deb_cortana', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar a Cortana',
  desc: 'Desativa a Cortana por política.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\Windows Search', 'AllowCortana', D, 0)] });

add({ id: 'deb_remoteassist', pages: ['debloat'], level: 'optional', group: 'Segurança', tags: ['PRIVACIDADE'],
  name: 'Desligar a Assistência Remota',
  desc: 'Impede que alguém peça ou ofereça controle remoto pelo recurso nativo do Windows.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\Remote Assistance', 'fAllowToGetHelp', D, 0, 1)] });

// ───────────────────────── IA (aparece em Debloat, Windows e Defender e IA) ─────────────────────────
add({ id: 'ai_copilot', pages: ['ai', 'debloat', 'windows'], level: 'essential', group: 'IA', tags: ['IA', 'PRIVACIDADE'],
  name: 'Desligar o Copilot do Windows',
  desc: 'Desativa o assistente Copilot por política, para este usuário e para o PC inteiro.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsCopilot', 'TurnOffWindowsCopilotFeature', D, 1), r(CU + 'Software\\Policies\\Microsoft\\Windows\\WindowsCopilot', 'TurnOffWindowsCopilotFeature', D, 1)] });

add({ id: 'ai_recall', pages: ['ai', 'debloat', 'windows'], level: 'essential', group: 'IA', tags: ['IA', 'PRIVACIDADE'],
  name: 'Desligar o Recall (capturas de tela)',
  desc: 'Impede que o Windows salve e analise capturas periódicas da sua tela (PCs Copilot+).',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI', 'DisableAIDataAnalysis', D, 1), r(CU + 'Software\\Policies\\Microsoft\\Windows\\WindowsAI', 'DisableAIDataAnalysis', D, 1)] });

add({ id: 'ai_clicktodo', pages: ['ai', 'debloat', 'windows'], level: 'essential', group: 'IA', tags: ['IA'],
  name: 'Desligar o "Clique para Fazer" (Click to Do)',
  desc: 'Desativa a sobreposição de IA que analisa o que está na tela para sugerir ações.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI', 'DisableClickToDo', D, 1)] });

add({ id: 'ai_recall_feature', pages: ['ai', 'debloat'], level: 'essential', group: 'IA', tags: ['IA'], reboot: true, custom: 'recallfeature',
  name: 'Remover o componente Recall',
  desc: 'Desinstala o recurso opcional Recall do Windows (vale após reiniciar). Dá para reinstalar desfazendo.',
  warn: 'Só existe em versões recentes do Windows 11; nas outras o estado aparece como indisponível.' });

add({ id: 'ai_paint', pages: ['ai', 'windows'], level: 'recommended', group: 'IA', tags: ['IA'],
  name: 'Sem IA no Paint',
  desc: 'Desliga Cocreator, Preenchimento Generativo e Criador de Imagens no Paint.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Paint', 'DisableCocreator', D, 1), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Paint', 'DisableGenerativeFill', D, 1), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Paint', 'DisableImageCreator', D, 1)] });

add({ id: 'ai_notepad', pages: ['ai', 'windows'], level: 'recommended', group: 'IA', tags: ['IA'],
  name: 'Sem IA no Bloco de Notas',
  desc: 'Desliga os recursos de IA (reescrever, resumir) do Bloco de Notas.',
  regs: [r(LM + 'SOFTWARE\\Policies\\WindowsNotepad', 'DisableAIFeatures', D, 1)] });

add({ id: 'ai_edge', pages: ['ai', 'windows'], level: 'recommended', group: 'IA', tags: ['IA'],
  name: 'Sem Copilot na barra lateral do Edge',
  desc: 'Desliga a barra lateral e o contexto de página do Copilot no Microsoft Edge.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'HubsSidebarEnabled', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'CopilotPageContext', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'Microsoft365CopilotChatIconEnabled', D, 0)] });

add({ id: 'ai_search', pages: ['ai', 'windows'], level: 'recommended', group: 'IA', tags: ['IA', 'PRIVACIDADE'],
  name: 'Pesquisa sem Bing e sem nuvem',
  desc: 'Tira os destaques de pesquisa e a busca em contas da nuvem do campo de pesquisa do Windows.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\SearchSettings', 'IsDynamicSearchBoxEnabled', D, 0, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\SearchSettings', 'IsAADCloudSearchEnabled', D, 0, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\SearchSettings', 'IsMSACloudSearchEnabled', D, 0, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'BingSearchEnabled', D, 0, 1)] });

add({ id: 'ai_apps', pages: ['ai'], level: 'optional', group: 'IA', tags: ['IA'], custom: 'copilotapps',
  name: 'Desinstalar os apps do Copilot',
  desc: 'Remove os apps do Copilot instalados no Windows.',
  warn: 'Não dá para desfazer pelo AfinaPC: para reinstalar, use a Microsoft Store.' });

// ───────────────────────── WINDOWS ─────────────────────────
add({ id: 'win_powerplan', pages: ['windows'], level: 'recommended', group: 'Desempenho', tags: ['FPS', 'INPUT LAG'], lap: true, custom: 'powerplan',
  name: 'Plano de energia AfinaPC',
  desc: 'Cria e ativa o plano "AfinaPC Desempenho" (cópia do Alto Desempenho): o processador não reduz o clock para economizar.',
  warn: 'Evite em notebook na bateria: o consumo e o calor aumentam.' });

add({ id: 'win_memcomp', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: ['FPS'], reboot: true, custom: 'mmagent',
  name: 'Desligar a compressão de memória',
  desc: 'Com bastante RAM, comprimir páginas só gasta processador. Desliga o recurso (vale após reiniciar).',
  warn: 'Evite com 8 GB de RAM ou menos: a compressão ajuda quando a memória aperta.' });

add({ id: 'win_prio', pages: ['windows'], level: 'recommended', group: 'Desempenho', tags: ['FPS', 'INPUT LAG'],
  name: 'Priorizar o programa em primeiro plano',
  desc: 'Dá fatias de processador maiores e mais frequentes para a janela ativa (jogo ou programa aberto).',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\PriorityControl', 'Win32PrioritySeparation', D, 38, 2)] });

add({ id: 'win_lastaccess', pages: ['windows'], level: 'recommended', group: 'Avançado', tags: ['FPS'], reboot: true,
  name: 'Não gravar a data de último acesso',
  desc: 'O NTFS deixa de escrever no disco a cada arquivo aberto só para atualizar a data de acesso.',
  warn: 'Evite se você precisa saber quando cada arquivo foi aberto (auditoria).',
  // O Windows regrava o valor: 1 e 3 são desligado, com ou sem o bit 0x80000000.
  regs: [{ ...r(LM + 'SYSTEM\\CurrentControlSet\\Control\\FileSystem', 'NtfsDisableLastAccessUpdate', D, 1, 2147483650), also: [3, 0x80000001, 0x80000003] }] });

add({ id: 'win_sysmain', pages: ['windows'], level: 'recommended', group: 'Desempenho', tags: ['FPS'],
  name: 'Desligar o SysMain (Superfetch)',
  desc: 'Para de pré-carregar programas na memória. Em SSD quase não faz diferença e libera processador e disco.',
  warn: 'Evite se o Windows está instalado em HD mecânico.',
  services: [{ n: 'SysMain', onMode: 'Disabled', cfgOn: 'disabled', stop: true }] });

add({ id: 'win_storagesense', pages: ['windows'], level: 'recommended', group: 'Desempenho', tags: ['LIMPO'],
  name: 'Desligar o Sensor de Armazenamento automático',
  desc: 'O Windows deixa de fazer limpezas sozinho em horários aleatórios; você limpa quando quiser.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\StorageSense\\Parameters\\StoragePolicy', '01', D, 0, 1)] });

add({ id: 'win_faststartup', pages: ['windows'], level: 'recommended', group: 'Avançado', tags: [], reboot: true,
  name: 'Desligar a Inicialização Rápida',
  desc: 'O desligamento passa a ser completo: evita problemas com dual boot, drivers e atualizações.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Power', 'HiberbootEnabled', D, 0, 1)] });

add({ id: 'win_gamemode', pages: ['windows'], level: 'recommended', group: 'Jogos', tags: ['FPS'],
  name: 'Modo de Jogo do Windows ligado',
  desc: 'Garante o Modo de Jogo ligado: o jogo ganha prioridade e o Windows Update não instala durante a partida.',
  regs: [r(CU + 'Software\\Microsoft\\GameBar', 'AutoGameModeEnabled', D, 1), r(CU + 'Software\\Microsoft\\GameBar', 'AllowAutoGameMode', D, 1)] });

add({ id: 'win_mmcss_games', pages: ['windows'], level: 'recommended', group: 'Jogos', tags: ['FPS'],
  name: 'Prioridade alta para jogos',
  desc: 'Ajusta o perfil "Games" do agendador multimídia: mais prioridade de processador e GPU para o jogo.',
  regs: [
    r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games', 'GPU Priority', D, 8, 8),
    r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games', 'Priority', D, 6, 2),
    r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games', 'Scheduling Category', S, 'High', 'Medium'),
    r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile\\Tasks\\Games', 'SFIO Priority', S, 'High', 'Normal')] });

add({ id: 'win_reserve', pages: ['windows'], level: 'recommended', group: 'Jogos', tags: ['FPS', 'INPUT LAG'],
  name: 'Menos reserva para tarefas de fundo',
  desc: 'Reduz de 20% para 10% a fatia do processador reservada a tarefas de baixa prioridade.',
  regs: [r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile', 'SystemResponsiveness', D, 10, 20)] });

add({ id: 'win_nothrottle', pages: ['windows'], level: 'recommended', group: 'Rede', tags: ['REDE', 'INPUT LAG'],
  name: 'Sem limite de pacotes de rede para multimídia',
  desc: 'Remove o NetworkThrottlingIndex, que limita pacotes por milissegundo enquanto há som tocando.',
  regs: [r(LM + 'SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile', 'NetworkThrottlingIndex', D, 4294967295, 10)] });

add({ id: 'win_nagle', pages: ['windows'], level: 'optional', group: 'Avançado', tags: ['REDE', 'INPUT LAG'], custom: 'nagle',
  name: 'Desligar o algoritmo de Nagle',
  desc: 'Envia pacotes pequenos na hora em vez de agrupá-los: pode baixar o ping em alguns jogos online.',
  warn: 'Resultado varia por jogo e rede; teste antes de manter.' });

add({ id: 'win_wifi_power', pages: ['windows'], level: 'recommended', group: 'Rede', tags: ['REDE'], lap: true,
  name: 'Wi-Fi sem economia de energia',
  desc: 'O adaptador Wi-Fi fica no desempenho máximo do plano ativo: conexão mais estável e ping menor.',
  warn: 'Evite em notebook na bateria: o Wi-Fi gasta mais.',
  pc: [{ sub: '19cbb8fa-5279-450e-9fac-8a3d5fedd0c1', set: '12bbebe6-58d6-4636-95bb-3217ef867c1a', on: 0, off: 3 }] });

add({ id: 'win_usb_suspend', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: ['INPUT LAG'], lap: true,
  name: 'Sem suspensão seletiva de USB',
  desc: 'Mouse, teclado e headset USB não entram em economia: evita atrasos ao "acordar" o dispositivo.',
  warn: 'Evite em notebook na bateria.',
  pc: [{ sub: '2a737441-1930-4402-8d77-b2bebba308a3', set: '48e6b7a6-50f5-4782-a5d4-53bb8f07e226', on: 0, off: 1 }] });

add({ id: 'win_visualfx', pages: ['windows'], level: 'recommended', group: 'Personalização', tags: ['FPS'],
  name: 'Efeitos visuais leves',
  desc: 'Desliga animações de janelas, da barra de tarefas; menos trabalho para a GPU fora do jogo.',
  regs: [r(CU + 'Control Panel\\Desktop\\WindowMetrics', 'MinAnimate', S, '0', '1'), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'TaskbarAnimations', D, 0, 1)] });

add({ id: 'win_transparency', pages: ['windows'], level: 'optional', group: 'Personalização', tags: ['FPS'],
  name: 'Desligar a transparência',
  desc: 'Remove o efeito acrílico de menus e barra de tarefas; alivia a GPU em máquinas modestas.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'EnableTransparency', D, 0, 1)] });

add({ id: 'win_classicmenu', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [], custom: 'classicmenu', post: 'explorer',
  name: 'Menu de contexto clássico',
  desc: 'O clique direito volta a mostrar todas as opções, sem o "Mostrar mais opções". Reinicia o Explorer.',
  warn: 'Só tem efeito no Windows 11.' });

add({ id: 'win_taskbar_left', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [],
  name: 'Barra de tarefas alinhada à esquerda',
  desc: 'Ícones da barra de tarefas à esquerda, como no Windows 10.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'TaskbarAl', D, 0, 1)] });

add({ id: 'win_fileext', pages: ['windows'], level: 'recommended', group: 'Segurança', tags: ['PRIVACIDADE'],
  name: 'Mostrar extensões de arquivo',
  desc: 'Exibe .exe, .pdf, .txt no Explorer: mais fácil identificar arquivos suspeitos e golpes com nomes duplos.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'HideFileExt', D, 0, 1)] });

add({ id: 'win_hidden', pages: ['windows'], level: 'optional', group: 'Geral', tags: [],
  name: 'Mostrar arquivos e pastas ocultos',
  desc: 'O Explorer passa a listar itens ocultos.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'Hidden', D, 1, 2)] });

add({ id: 'win_thispc', pages: ['windows'], level: 'optional', group: 'Geral', tags: [],
  name: 'Explorer abre em "Este Computador"',
  desc: 'Em vez de Acesso rápido, o Explorer abre direto nas unidades.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'LaunchTo', D, 1, 2)] });

add({ id: 'win_toasts', pages: ['windows'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Desligar as notificações do Windows',
  desc: 'Acaba com os balões de notificação (toasts).',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications', 'ToastEnabled', D, 0, 1)] });

add({ id: 'win_updatenotify', pages: ['windows'], level: 'optional', group: 'Atualizações', tags: [],
  name: 'Windows Update só avisa, não instala sozinho',
  desc: 'O Windows avisa antes de baixar e instalar, em vez de reiniciar o PC por conta própria.',
  warn: 'Evite se você esquece de atualizar: as correções de segurança dependem disso.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', 'NoAutoUpdate', D, 0), r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate\\AU', 'AUOptions', D, 2)] });

add({ id: 'win_menudelay', pages: ['windows'], level: 'recommended', group: 'Personalização', tags: ['INPUT LAG'],
  name: 'Menus sem atraso',
  desc: 'Reduz o tempo de espera para abrir menus de 400 ms para 0.',
  regs: [r(CU + 'Control Panel\\Desktop', 'MenuShowDelay', S, '0', '400')] });

add({ id: 'win_startupdelay', pages: ['windows'], level: 'recommended', group: 'Desempenho', tags: [],
  name: 'Sem atraso nos programas de inicialização',
  desc: 'Os programas da inicialização abrem logo ao entrar no Windows, sem a espera artificial de alguns segundos.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Serialize', 'StartupDelayInMSec', D, 0)] });

add({ id: 'win_shutdown', pages: ['windows'], level: 'recommended', group: 'Avançado', tags: [],
  name: 'Desligar mais rápido',
  desc: 'Reduz de 5 s para 2 s a espera por programas e serviços que travam ao desligar.',
  warn: 'Programas que demoram para salvar podem ser encerrados antes de terminar.',
  regs: [r(CU + 'Control Panel\\Desktop', 'WaitToKillAppTimeout', S, '2000', '5000'), r(CU + 'Control Panel\\Desktop', 'HungAppTimeout', S, '2000', '5000'), r(LM + 'SYSTEM\\CurrentControlSet\\Control', 'WaitToKillServiceTimeout', S, '2000', '5000')] });

add({ id: 'win_gamedvr', pages: ['windows'], level: 'optional', group: 'Jogos', tags: ['FPS'],
  name: 'Desligar a captura da Xbox Game Bar',
  desc: 'Desliga a gravação em segundo plano do Game DVR, que consome GPU e disco.',
  warn: 'O atalho Win+Alt+R de gravar os últimos segundos deixa de funcionar.',
  regs: [r(CU + 'System\\GameConfigStore', 'GameDVR_Enabled', D, 0, 1), r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\GameDVR', 'AppCaptureEnabled', D, 0, 1)] });

add({ id: 'win_fso', pages: ['windows'], level: 'optional', group: 'Jogos', tags: ['FPS', 'INPUT LAG'],
  name: 'Tela cheia clássica nos jogos',
  desc: 'Desliga as otimizações de tela cheia do Windows para todos os jogos (modo exclusivo tradicional).',
  warn: 'Pode ajudar ou piorar conforme o jogo; teste.',
  regs: [r(CU + 'System\\GameConfigStore', 'GameDVR_FSEBehaviorMode', D, 2, 0), r(CU + 'System\\GameConfigStore', 'GameDVR_HonorUserFSEBehaviorMode', D, 1, 0), r(CU + 'System\\GameConfigStore', 'GameDVR_DXGIHonorFSEWindowsCompatible', D, 1, 0)] });

// ───────────────────────── MOUSE ─────────────────────────
add({ id: 'mouse_accel', pages: ['mouse'], level: 'recommended', group: 'Mouse', tags: ['INPUT LAG'], post: 'mouse',
  name: 'Desligar a aceleração do mouse',
  desc: 'Desmarca "Aprimorar precisão do ponteiro": o cursor anda exatamente o que a mão andou.',
  regs: [r(CU + 'Control Panel\\Mouse', 'MouseSpeed', S, '0', '1'), r(CU + 'Control Panel\\Mouse', 'MouseThreshold1', S, '0', '6'), r(CU + 'Control Panel\\Mouse', 'MouseThreshold2', S, '0', '10')] });

add({ id: 'mouse_nodelay', pages: ['mouse'], level: 'optional', group: 'Mouse', tags: ['INPUT LAG'],
  name: 'Mouse sem atrasos',
  desc: 'Dica ao parar o mouse em 10 ms (padrão 400 ms) e sem rastro do ponteiro.',
  regs: [r(CU + 'Control Panel\\Mouse', 'MouseHoverTime', S, '10', '400'), r(CU + 'Control Panel\\Mouse', 'MouseTrails', S, '0', '0')] });

// ───────────────────────── TECLADO ─────────────────────────
add({ id: 'kb_sticky', pages: ['keyboard'], level: 'recommended', group: 'Teclado', tags: ['INPUT LAG'],
  name: 'Sem atalho de Teclas de Aderência',
  desc: 'Apertar Shift cinco vezes no meio do jogo não abre mais a janela de acessibilidade.',
  regs: [r(CU + 'Control Panel\\Accessibility\\StickyKeys', 'Flags', S, '506', '510')] });

add({ id: 'kb_fast', pages: ['keyboard'], level: 'optional', group: 'Teclado', tags: ['INPUT LAG'],
  name: 'Teclado com resposta mais rápida',
  desc: 'Menor atraso antes de a tecla começar a repetir e repetição na velocidade máxima.',
  warn: 'Evite se você prefere o ritmo padrão de digitação: teclas repetem mais cedo.',
  regs: [r(CU + 'Control Panel\\Keyboard', 'KeyboardDelay', S, '0', '1'), r(CU + 'Control Panel\\Keyboard', 'KeyboardSpeed', S, '31', '31')] });

add({ id: 'kb_numlock', pages: ['keyboard'], level: 'optional', group: 'Teclado', tags: [],
  name: 'Num Lock ligado ao iniciar',
  desc: 'O teclado numérico já começa ativo na tela de login e na sessão.',
  regs: [r(CU + 'Control Panel\\Keyboard', 'InitialKeyboardIndicators', S, '2', '0')] });

add({ id: 'kb_nofilters', pages: ['keyboard'], level: 'recommended', group: 'Teclado', tags: ['INPUT LAG'],
  name: 'Teclado sem filtros de acessibilidade',
  desc: 'Desliga os atalhos de Teclas de Aderência, Alternância, Filtragem e Teclas do Mouse que as ativam no meio do jogo.',
  warn: 'Mexe nos mesmos valores que "Sem atalho de Teclas de Aderência": use um dos dois.',
  regs: [r(CU + 'Control Panel\\Accessibility\\StickyKeys', 'Flags', S, '506', '510'), r(CU + 'Control Panel\\Accessibility\\Keyboard Response', 'Flags', S, '122', '126'), r(CU + 'Control Panel\\Accessibility\\ToggleKeys', 'Flags', S, '58', '62'), r(CU + 'Control Panel\\Accessibility\\MouseKeys', 'Flags', S, '186', '190')] });

add({ id: 'kb_altshift', pages: ['keyboard'], level: 'optional', group: 'Teclado', tags: ['INPUT LAG'],
  name: 'Sem troca de idioma por Alt+Shift',
  desc: 'Alt+Shift e Ctrl+Shift deixam de trocar o idioma do teclado no meio do jogo. A troca continua por Win+Espaço.',
  warn: 'Evite se você troca de idioma pelo Alt+Shift de propósito. Vale após sair e entrar na conta.',
  regs: [r(CU + 'Keyboard Layout\\Toggle', 'Hotkey', S, '3', '1'), r(CU + 'Keyboard Layout\\Toggle', 'Language Hotkey', S, '3', '1'), r(CU + 'Keyboard Layout\\Toggle', 'Layout Hotkey', S, '3', '2')] });

add({ id: 'kb_narrator', pages: ['keyboard'], level: 'recommended', group: 'Teclado', tags: ['INPUT LAG'],
  name: 'Sem atalho do Narrador (Ctrl+Win+Enter)',
  desc: 'O Narrador não abre mais por acidente com Ctrl+Win+Enter.',
  regs: [r(CU + 'Software\\Microsoft\\Narrator\\NoRoam', 'WinEnterLaunchEnabled', D, 0, 1)] });

// ───────────────────────── GPU ─────────────────────────
add({ id: 'gpu_aspm', pages: ['gpu'], level: 'recommended', group: 'Desempenho', tags: ['FPS', 'INPUT LAG'], lap: true,
  name: 'Desligar a economia de energia do PCI Express',
  desc: 'O link entre placa de vídeo, SSD e processador deixa de entrar em economia, reduzindo latência.',
  warn: 'Evite em notebook na bateria: consome um pouco mais.',
  pc: [{ sub: '501a4d13-42af-4429-9fd1-a8218c268e20', set: 'ee12f906-d277-404b-b6da-e5fa1a576df5', on: 0, off: 2 }] });

add({ id: 'gpu_refresh', pages: ['gpu'], level: 'recommended', group: 'Jogos', tags: ['FPS', 'INPUT LAG'], custom: 'refresh',
  name: 'Monitor na taxa de atualização máxima',
  desc: 'Coloca cada monitor no maior Hz que ele aceita na resolução atual (muita gente joga a 60 Hz sem saber).' });

add({ id: 'gpu_hags', pages: ['gpu'], level: 'recommended', group: 'Jogos', tags: ['FPS', 'INPUT LAG'], reboot: true,
  name: 'Agendamento de GPU acelerado por hardware',
  desc: 'A placa de vídeo gerencia a própria fila de quadros, reduzindo a latência. Vale após reiniciar.',
  warn: 'Evite se notar travadas em gravação/transmissão depois de ativar; desfaça e compare.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers', 'HwSchMode', D, 2, 1)] });

// ───────────────────────── AMPLIAÇÃO ─────────────────────────
// Chaves conferidas nos modelos .admx do Windows e na documentação de cada navegador.
add({ id: 'deb_office', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem telemetria do Office',
  desc: 'O Word, o Excel e os outros apps do Office param de enviar dados de diagnóstico à Microsoft. Os recursos online ainda enviam o que precisam para funcionar.',
  needs: ['%ProgramFiles%\\Microsoft Office\\root', '%ProgramFiles(x86)%\\Microsoft Office\\root'],
  regs: [r(CU + 'Software\\Policies\\Microsoft\\office\\common\\clienttelemetry', 'SendTelemetry', D, 3)] });

add({ id: 'deb_edgeclean', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['LIMPO', 'PRIVACIDADE'],
  name: 'Edge sem anúncios e sugestões',
  desc: 'Tira notícias da nova aba, Rewards, assistente de compras, recomendações e o envio de dados de navegação para personalização.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'NewTabPageContentEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'ShowMicrosoftRewards', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'EdgeShoppingAssistantEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'ShowRecommendationsEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'SpotlightExperiencesAndRecommendationsEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'PersonalizationReportingEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'DiagnosticData', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Microsoft\\Edge', 'HideFirstRunExperience', D, 1)] });

add({ id: 'deb_brave', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['LIMPO', 'PRIVACIDADE'],
  name: 'Brave sem carteira, Rewards e VPN',
  desc: 'Desliga a carteira de criptomoedas, o Rewards, a VPN, as notícias, o Talk e as estatísticas de uso do Brave.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  needs: ['%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', '%ProgramFiles(x86)%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  regs: [r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveWalletDisabled', D, 1),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveRewardsDisabled', D, 1),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveVPNDisabled', D, 1),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveNewsDisabled', D, 1),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveTalkDisabled', D, 1),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveP3AEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveStatsPingEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveWebDiscoveryEnabled', D, 0)] });

add({ id: 'deb_firefox', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Firefox sem telemetria',
  desc: 'Desliga o envio de dados de uso, os estudos da Mozilla e o agente que verifica o navegador padrão.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  needs: ['%ProgramFiles%\\Mozilla Firefox\\firefox.exe', '%ProgramFiles(x86)%\\Mozilla Firefox\\firefox.exe', '%LOCALAPPDATA%\\Mozilla Firefox\\firefox.exe'],
  regs: [r(LM + 'SOFTWARE\\Policies\\Mozilla\\Firefox', 'DisableTelemetry', D, 1),
    r(LM + 'SOFTWARE\\Policies\\Mozilla\\Firefox', 'DisableFirefoxStudies', D, 1),
    r(LM + 'SOFTWARE\\Policies\\Mozilla\\Firefox', 'DisableDefaultBrowserAgent', D, 1)] });

add({ id: 'deb_chrome', pages: ['debloat'], level: 'optional', group: 'Desempenho', tags: ['LIMPO', 'PRIVACIDADE'],
  name: 'Chrome fecha de verdade',
  desc: 'Ao fechar a janela, o Chrome não continua rodando em segundo plano. Também para de enviar estatísticas de uso.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  needs: ['%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe', '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe', '%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe'],
  regs: [r(LM + 'SOFTWARE\\Policies\\Google\\Chrome', 'BackgroundModeEnabled', D, 0),
    r(LM + 'SOFTWARE\\Policies\\Google\\Chrome', 'MetricsReportingEnabled', D, 0)] });

add({ id: 'deb_wpbt', pages: ['debloat'], level: 'optional', group: 'Segurança', tags: ['LIMPO'], reboot: true,
  name: 'Bloquear programas embutidos na placa-mãe',
  desc: 'Impede o fabricante de instalar programas no Windows a partir da BIOS (WPBT), mesmo depois de formatar.',
  warn: 'Em notebooks, o rastreamento antifurto e o assistente de drivers do fabricante podem parar de se reinstalar.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\Session Manager', 'DisableWpbtExecution', D, 1)] });

add({ id: 'deb_inking', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem coleta do que você digita',
  desc: 'O Windows para de guardar palavras digitadas, escrita à mão e contatos para montar um dicionário pessoal.',
  regs: [r(CU + 'Software\\Microsoft\\InputPersonalization', 'RestrictImplicitInkCollection', D, 1, 0),
    r(CU + 'Software\\Microsoft\\InputPersonalization', 'RestrictImplicitTextCollection', D, 1, 0),
    r(CU + 'Software\\Microsoft\\InputPersonalization\\TrainedDataStore', 'HarvestContacts', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Personalization\\Settings', 'AcceptedPrivacyPolicy', D, 0, 1)] });

add({ id: 'deb_speech', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem reconhecimento de voz online',
  desc: 'A sua voz deixa de ser enviada aos servidores da Microsoft. O reconhecimento feito no próprio PC continua.',
  regs: [r(CU + 'Software\\Microsoft\\Speech_OneCore\\Settings\\OnlineSpeechPrivacy', 'HasAccepted', D, 0)] });

add({ id: 'deb_langlist', pages: ['debloat'], level: 'recommended', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Não informar seus idiomas aos sites',
  desc: 'Os sites deixam de ler a lista de idiomas do Windows, usada para ajudar a identificar você.',
  regs: [r(CU + 'Control Panel\\International\\User Profile', 'HttpAcceptLanguageOptOut', D, 1)] });

add({ id: 'deb_launchtrack', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Não registrar os apps que você abre',
  desc: 'O Windows para de anotar quais programas você usa para personalizar o Iniciar e a busca.',
  warn: 'A lista de apps mais usados do Iniciar some.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'Start_TrackProgs', D, 0, 1)] });

add({ id: 'deb_onedrive', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['LIMPO'],
  name: 'Impedir o OneDrive de rodar',
  desc: 'Bloqueia a sincronização do OneDrive por política. O programa continua instalado.',
  warn: 'Arquivos que estão só na nuvem deixam de abrir neste PC, e a Área de Trabalho e os Documentos param de ter cópia no OneDrive. Baixe o que precisar antes.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\OneDrive', 'DisableFileSyncNGSC', D, 1)] });

add({ id: 'deb_scoobe', pages: ['debloat'], level: 'recommended', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem "Vamos terminar de configurar seu PC"',
  desc: 'Tira a tela azul que aparece depois de atualizações oferecendo OneDrive, Microsoft 365 e Edge.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\UserProfileEngagement', 'ScoobeSystemSettingEnabled', D, 0, 1)] });

add({ id: 'deb_syncads', pages: ['debloat'], level: 'recommended', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem anúncios no Explorador de Arquivos',
  desc: 'Desliga os avisos de provedores de sincronização, usados para oferecer OneDrive e Microsoft 365.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'ShowSyncProviderNotifications', D, 0, 1)] });

add({ id: 'deb_accountads', pages: ['debloat'], level: 'recommended', group: 'Geral', tags: ['LIMPO'],
  name: 'Sem ofertas de conta em Configurações',
  desc: 'Remove as ofertas do Microsoft 365 e os avisos sobre a conta Microsoft dentro do Windows.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\CloudContent', 'DisableConsumerAccountStateContent', D, 1)] });

add({ id: 'deb_maps', pages: ['debloat'], level: 'optional', group: 'Desempenho', tags: ['LIMPO'],
  name: 'Desligar o serviço de mapas offline',
  desc: 'O MapsBroker baixa e atualiza mapas para o app Mapas. Sem uso, só ocupa memória.',
  services: [{ n: 'MapsBroker', onMode: 'Disabled', cfgOn: 'disabled', delayed: true, stop: true }] });

add({ id: 'deb_retail', pages: ['debloat'], level: 'optional', group: 'Geral', tags: ['LIMPO'],
  name: 'Desligar o modo de demonstração de loja',
  desc: 'O serviço RetailDemo só serve para PCs em vitrine de loja.',
  services: [{ n: 'RetailDemo', onMode: 'Disabled', cfgOn: 'disabled', cfgOff: 'demand', stop: true }] });

add({ id: 'deb_cdp', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem compartilhamento entre dispositivos',
  desc: 'O PC deixa de procurar e trocar dados com seus outros aparelhos pela conta Microsoft.',
  warn: 'O Vincular ao Celular e o compartilhamento por proximidade param de funcionar.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'EnableCdp', D, 0)] });

add({ id: 'deb_clipcloud', pages: ['debloat'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Área de transferência só neste PC',
  desc: 'O que você copia não é enviado à nuvem da Microsoft. O histórico local (Win+V) continua.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\System', 'AllowCrossDeviceClipboard', D, 0)] });

add({ id: 'win_bgapps', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: ['LIMPO'],
  name: 'Apps da Store não rodam em segundo plano',
  desc: 'Apps da Microsoft Store só funcionam enquanto estão abertos.',
  warn: 'Alarmes, e-mail, WhatsApp e outros apps da Store podem parar de avisar quando estiverem fechados.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy', 'LetAppsRunInBackground', D, 2)] });

add({ id: 'win_parking', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: ['FPS', 'INPUT LAG'], lap: true,
  name: 'Núcleos do processador sempre acordados',
  desc: 'O Windows deixa de "estacionar" núcleos parados, o que evita pequenas travadas quando o jogo precisa deles.',
  warn: 'Gasta mais energia e esquenta mais. Vale só para o plano de energia em uso. Evite nos Ryzen X3D com dois blocos de núcleos (como 7950X3D e 9950X3D): neles, estacionar núcleos ajuda nos jogos.',
  pc: [{ sub: '54533251-82be-4824-96c1-47b60b740d00', set: '0cc5b647-c1df-4637-891a-dec35c318583', on: 100, off: 10 }] });

add({ id: 'win_powerthrottle', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: ['FPS'], lap: true, reboot: true,
  name: 'Sem limite de energia em programas de fundo',
  desc: 'O Windows deixa de reduzir a velocidade do processador para programas que não estão em primeiro plano.',
  warn: 'Gasta mais bateria.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\Power\\PowerThrottling', 'PowerThrottlingOff', D, 1)] });

add({ id: 'win_hibernate', pages: ['windows'], level: 'optional', group: 'Avançado', tags: ['LIMPO'], custom: 'hibernate',
  name: 'Desligar a hibernação',
  desc: 'Apaga o hiberfil.sys, que ocupa vários GB no disco do Windows.',
  warn: 'Hibernar e a Inicialização Rápida deixam de existir. Em notebook, se a bateria acabar com o PC suspenso, o que não foi salvo se perde.' });

add({ id: 'win_wsearch', pages: ['windows'], level: 'optional', group: 'Desempenho', tags: [],
  name: 'Desligar a indexação de arquivos',
  desc: 'O serviço WSearch para de ler o disco em segundo plano. Ajuda mais em HD do que em SSD.',
  warn: 'A busca do Windows fica bem mais lenta, e a busca do Outlook pode parar de achar mensagens.',
  services: [{ n: 'WSearch', onMode: 'Disabled', cfgOn: 'disabled', delayed: true, stop: true }] });

add({ id: 'win_ipv4', pages: ['windows'], level: 'optional', group: 'Rede', tags: ['REDE'], reboot: true,
  name: 'Preferir IPv4',
  desc: 'Usa IPv4 antes de IPv6 sem desligar o IPv6. Ajuda quando o IPv6 do provedor é lento ou instável.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Services\\Tcpip6\\Parameters', 'DisabledComponents', D, 32)] });

add({ id: 'win_teredo', pages: ['windows'], level: 'optional', group: 'Rede', tags: ['REDE'],
  name: 'Desligar o túnel Teredo',
  desc: 'Fecha o túnel que leva IPv6 por dentro do IPv4. Quase nada usa isso hoje.',
  warn: 'O chat e o multijogador do Xbox no PC, e alguns jogos como Forza, dependem do Teredo.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\TCPIP\\v6Transition', 'Teredo_State', S, 'Disabled')] });

add({ id: 'win_llmnr', pages: ['windows'], level: 'optional', group: 'Segurança', tags: ['REDE'],
  name: 'Desligar o LLMNR',
  desc: 'O PC deixa de perguntar nomes para a rede toda, um pedido que invasores usam para roubar senhas em Wi-Fi público.',
  warn: 'Em redes antigas, outros PCs podem não abrir mais pelo nome; use o endereço IP.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows NT\\DNSClient', 'EnableMulticast', D, 0)] });

add({ id: 'win_autoplay', pages: ['windows'], level: 'optional', group: 'Segurança', tags: [],
  name: 'Sem Reprodução Automática',
  desc: 'Pen drives, celulares e discos não abrem nem executam nada sozinhos ao conectar.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\AutoplayHandlers', 'DisableAutoplay', D, 1, 0),
    r(LM + 'SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer', 'NoDriveTypeAutoRun', D, 255)] });

add({ id: 'win_driverswu', pages: ['windows'], level: 'optional', group: 'Atualizações', tags: [],
  name: 'Windows Update sem drivers',
  desc: 'O Windows para de trocar o driver da placa de vídeo e de outras peças por conta própria.',
  warn: 'Você passa a cuidar dos drivers. Um aparelho novo pode não funcionar até você instalar o dele.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsUpdate', 'ExcludeWUDriversInQualityUpdate', D, 1)] });

add({ id: 'win_longpaths', pages: ['windows'], level: 'optional', group: 'Avançado', tags: [],
  name: 'Aceitar caminhos longos',
  desc: 'Remove o limite de 260 letras no caminho dos arquivos para os programas que aceitam. Útil para quem programa.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\FileSystem', 'LongPathsEnabled', D, 1, 0)] });

add({ id: 'win_bsod', pages: ['windows'], level: 'optional', group: 'Avançado', tags: [],
  name: 'Tela azul com detalhes',
  desc: 'Se o Windows travar, a tela de erro mostra os códigos técnicos que ajudam a achar a causa.',
  regs: [r(LM + 'SYSTEM\\CurrentControlSet\\Control\\CrashControl', 'DisplayParameters', D, 1)] });

add({ id: 'win_xboxbtn', pages: ['windows'], level: 'optional', group: 'Jogos', tags: [],
  name: 'Botão Xbox do controle não abre a Game Bar',
  desc: 'Evita que a Game Bar apareça por cima do jogo quando você aperta o botão do meio do controle.',
  regs: [r(CU + 'Software\\Microsoft\\GameBar', 'UseNexusForGameBarEnabled', D, 0, 1)] });

add({ id: 'win_dark', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [], post: 'explorer',
  name: 'Tema escuro',
  desc: 'Deixa o Windows e os apps no modo escuro. O Explorador reinicia para aplicar.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'AppsUseLightTheme', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', 'SystemUsesLightTheme', D, 0, 1)] });

add({ id: 'win_startrec', pages: ['windows'], level: 'optional', group: 'Personalização', tags: ['LIMPO'], min: 22000,
  name: 'Iniciar sem sugestões',
  desc: 'Tira dicas, atalhos e apps promovidos da área Recomendados do menu Iniciar.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'Start_IrisRecommendations', D, 0, 1)] });

add({ id: 'win_recents', pages: ['windows'], level: 'optional', group: 'Privacidade', tags: ['PRIVACIDADE'],
  name: 'Sem arquivos recentes',
  desc: 'O Iniciar e o Explorador param de mostrar os últimos arquivos e as pastas mais usadas.',
  warn: 'As listas de arquivos recentes ao clicar com o botão direito na barra de tarefas também somem.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'Start_TrackDocs', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer', 'ShowRecent', D, 0, 1),
    r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer', 'ShowFrequent', D, 0, 1)] });

add({ id: 'win_photoviewer', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [],
  name: 'Visualizador de Fotos clássico',
  desc: 'Traz de volta o visualizador leve do Windows 7 na lista "Abrir com" para JPG, PNG, BMP e GIF.',
  regs: [r(LM + 'SOFTWARE\\Microsoft\\Windows Photo Viewer\\Capabilities\\FileAssociations', '.jpg', S, 'PhotoViewer.FileAssoc.Tiff'),
    r(LM + 'SOFTWARE\\Microsoft\\Windows Photo Viewer\\Capabilities\\FileAssociations', '.jpeg', S, 'PhotoViewer.FileAssoc.Tiff'),
    r(LM + 'SOFTWARE\\Microsoft\\Windows Photo Viewer\\Capabilities\\FileAssociations', '.png', S, 'PhotoViewer.FileAssoc.Tiff'),
    r(LM + 'SOFTWARE\\Microsoft\\Windows Photo Viewer\\Capabilities\\FileAssociations', '.bmp', S, 'PhotoViewer.FileAssoc.Tiff'),
    r(LM + 'SOFTWARE\\Microsoft\\Windows Photo Viewer\\Capabilities\\FileAssociations', '.gif', S, 'PhotoViewer.FileAssoc.Tiff')] });

add({ id: 'win_endtask', pages: ['windows'], level: 'optional', group: 'Geral', tags: [], min: 22631,
  name: '"Finalizar tarefa" na barra de tarefas',
  desc: 'Clique com o botão direito no ícone de um programa travado para fechá-lo sem abrir o Gerenciador de Tarefas.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced\\TaskbarDeveloperSettings', 'TaskbarEndTask', D, 1, 0)] });

add({ id: 'win_taskview', pages: ['windows'], level: 'optional', group: 'Personalização', tags: ['LIMPO'],
  name: 'Sem o botão Visão de Tarefas',
  desc: 'Tira o botão da barra de tarefas. O atalho Win+Tab continua funcionando.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'ShowTaskViewButton', D, 0, 1)] });

add({ id: 'win_searchicon', pages: ['windows'], level: 'optional', group: 'Personalização', tags: ['LIMPO'],
  name: 'Busca da barra de tarefas só com ícone',
  desc: 'Troca a caixa de pesquisa larga por um ícone e libera espaço na barra.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Search', 'SearchboxTaskbarMode', D, 1, 2)] });

add({ id: 'win_seconds', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [],
  name: 'Segundos no relógio',
  desc: 'Mostra os segundos no relógio da barra de tarefas.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'ShowSecondsInSystemClock', D, 1)] });

add({ id: 'win_compact', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [], min: 22000,
  name: 'Explorador de Arquivos compacto',
  desc: 'Diminui o espaço entre os itens e mostra mais arquivos por tela.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced', 'UseCompactMode', D, 1, 0)] });

add({ id: 'win_nolock', pages: ['windows'], level: 'optional', group: 'Personalização', tags: [],
  name: 'Pular a tela de bloqueio',
  desc: 'Vai direto para a senha ou o PIN, sem a tela com o relógio e a foto. A senha continua sendo pedida.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\Personalization', 'NoLockScreen', D, 1)] });

add({ id: 'gpu_windowed', pages: ['gpu'], level: 'optional', group: 'Jogos', tags: ['INPUT LAG'], custom: 'windowed', min: 22000,
  name: 'Otimizações para jogos em janela',
  desc: 'Jogos DirectX 10 e 11 em janela ou sem bordas passam a usar o modo de exibição novo, com menos atraso.',
  warn: 'Se um jogo piscar ou travar depois disso, desfaça.' });

add({ id: 'gpu_vrr', pages: ['gpu'], level: 'optional', group: 'Jogos', tags: [], custom: 'vrr',
  name: 'Taxa de atualização variável em mais jogos',
  desc: 'Liga o VRR do Windows em jogos DirectX 11 de tela cheia que não têm suporte próprio. Precisa de monitor FreeSync ou G-Sync.' });

add({ id: 'kb_printscreen', pages: ['keyboard'], level: 'optional', group: 'Teclado', tags: [],
  name: 'Print Screen livre',
  desc: 'A tecla volta a copiar a tela em vez de abrir a Ferramenta de Captura. Win+Shift+S continua abrindo.',
  regs: [r(CU + 'Control Panel\\Keyboard', 'PrintScreenKeyForSnippingEnabled', D, 0)] });

add({ id: 'kb_winkeys', pages: ['keyboard'], level: 'optional', group: 'Teclado', tags: [], post: 'explorer',
  name: 'Bloquear atalhos da tecla Windows',
  desc: 'Win+D, Win+L e parecidos deixam de tirar você do jogo. O Explorador reinicia para aplicar.',
  warn: 'Atalhos úteis, como Win+E e Win+V, também param em todo o Windows.',
  regs: [r(CU + 'Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer', 'NoWinKeys', D, 1)] });

add({ id: 'ai_settings', pages: ['ai'], level: 'optional', group: 'IA', tags: ['IA'], min: 26100,
  name: 'Sem agente de IA em Configurações',
  desc: 'Desliga a busca com IA que tenta mudar opções do Windows por você.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\WindowsAI', 'DisableSettingsAgent', D, 1)] });

add({ id: 'ai_models', pages: ['ai'], level: 'optional', group: 'IA', tags: ['IA', 'PRIVACIDADE'], min: 26100,
  name: 'Apps sem acesso à IA do Windows',
  desc: 'Nega aos apps da Store o uso dos modelos de IA que vêm com o Windows.',
  regs: [r(LM + 'SOFTWARE\\Policies\\Microsoft\\Windows\\AppPrivacy', 'LetAppsAccessSystemAIModels', D, 2)] });

add({ id: 'ai_chrome', pages: ['ai'], level: 'optional', group: 'IA', tags: ['IA'],
  name: 'Sem Gemini no Chrome',
  desc: 'Desliga o Gemini e os recursos de IA generativa do Google Chrome.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  needs: ['%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe', '%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe', '%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe'],
  regs: [r(LM + 'SOFTWARE\\Policies\\Google\\Chrome', 'GenAiDefaultSettings', D, 2),
    r(LM + 'SOFTWARE\\Policies\\Google\\Chrome', 'GeminiSettings', D, 1)] });

add({ id: 'ai_brave', pages: ['ai'], level: 'optional', group: 'IA', tags: ['IA'],
  name: 'Sem Leo no Brave',
  desc: 'Desliga o Leo, o assistente de IA do Brave.',
  warn: 'O navegador passa a mostrar "Gerenciado pela sua organização". É só o aviso padrão de que existem políticas ativas.',
  needs: ['%ProgramFiles%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', '%ProgramFiles(x86)%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe', '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\Application\\brave.exe'],
  regs: [r(LM + 'SOFTWARE\\Policies\\BraveSoftware\\Brave', 'BraveAIChatEnabled', D, 0)] });

// ───────────────────────── Implementações "custom" ─────────────────────────
const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

// As opções gráficas do Windows dividem um único texto: "SwapEffectUpgradeEnable=1;VRROptimizeEnable=0;".
function dxSet(text, name, value) {
  const parts = String(text || '').split(';').filter(p => p && p.split('=')[0] !== name);
  if (value !== null) parts.push(name + '=' + value);
  return parts.length ? parts.join(';') + ';' : '';
}
const dxGet = (text, name) => { const p = String(text || '').split(';').find(x => x.split('=')[0] === name); return p ? p.split('=')[1] : null; };
const DX = ['HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', 'DirectXUserGlobalSettings'];
const dxRead = async () => ((await run('reg', ['query', DX[0], '/v', DX[1]])).stdout.match(/REG_SZ\s+(.*)/) || [])[1] || '';
async function dxWrite(name, value) {
  const text = dxSet((await dxRead()).trim(), name, value);
  const x = text ? await U.regAdd(DX[0], DX[1], S, text) : await U.regDel(DX[0], DX[1]);
  if (text && x.code !== 0) throw new Error(x.stderr.trim() || 'falhou');
}
const dxFlag = name => ({
  async check() { return dxGet((await dxRead()).trim(), name) === '1'; },
  async apply() { const prev = dxGet((await dxRead()).trim(), name); await dxWrite(name, '1'); return { prev }; },
  async revert(p) { await dxWrite(name, p ? p.prev : null); },
});

// Comando recusado vira erro: quem desfaz precisa saber que não deu certo.
const sure = x => { if (x.code !== 0) throw new Error((x.stderr || x.stdout).trim() || 'falhou'); return x; };
const NAGLE_KEYS = "Get-ChildItem 'HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces'";

const CUSTOM = {
  windowed: dxFlag('SwapEffectUpgradeEnable'),
  vrr: dxFlag('VRROptimizeEnable'),
  hibernate: {
    async check() {
      const x = await run('reg', ['query', 'HKLM\\SYSTEM\\CurrentControlSet\\Control\\Power', '/v', 'HibernateEnabled']);
      const m = x.stdout.match(/0x([0-9a-f]+)/i); return m ? parseInt(m[1], 16) === 0 : null;
    },
    async apply() { const x = await run('powercfg', ['/hibernate', 'off']); if (x.code !== 0) throw new Error((x.stderr || x.stdout).trim() || 'falhou'); },
    async revert() { sure(await run('powercfg', ['/hibernate', 'on'])); },
  },
  powerplan: {
    async check() { const x = await run('powercfg', ['/getactivescheme']); if (x.code !== 0) return null; return /AfinaPC/i.test(x.stdout); },
    async apply() {
      const act = await run('powercfg', ['/getactivescheme']);
      const prev = (act.stdout.match(GUID) || [])[0] || null;
      let d = await run('powercfg', ['/duplicatescheme', '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c']);
      let g = (d.stdout.match(GUID) || [])[0];
      if (!g) { d = await run('powercfg', ['/duplicatescheme', 'e9a42b02-d5df-448d-aa00-03f14749eb61']); g = (d.stdout.match(GUID) || [])[0]; }
      if (!g) throw new Error('Não foi possível criar o plano de energia.');
      await run('powercfg', ['/changename', g, 'AfinaPC Desempenho', 'Plano criado pelo AfinaPC']);
      await run('powercfg', ['/setactive', g]);
      return { prev, mine: g };
    },
    async revert(prev) {
      sure(await run('powercfg', ['/setactive', (prev && prev.prev) || '381b4222-f694-41f0-9685-ff5bb260df2e']));
      const l = await run('powercfg', ['/list']);
      for (const line of l.stdout.split(/\r?\n/)) if (/AfinaPC/i.test(line)) { const g = (line.match(GUID) || [])[0]; if (g) await run('powercfg', ['/delete', g]); }
    },
  },
  mmagent: {
    async check() { const x = await ps('(Get-MMAgent).MemoryCompression'); if (x.code !== 0) return null; return /false/i.test(x.stdout); },
    async apply() { const x = await ps('Disable-MMAgent -MemoryCompression'); if (x.code !== 0) throw new Error(x.stderr.trim() || 'falhou'); },
    async revert() { sure(await ps('Enable-MMAgent -MemoryCompression')); },
  },
  nagle: {
    async check() {
      const x = await ps("$b='HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces';$n=0;$t=0;Get-ChildItem $b | ForEach-Object { $p=Get-ItemProperty $_.PSPath; if($p.DhcpIPAddress -or $p.IPAddress){ $t++; if($p.TcpAckFrequency -eq 1 -and $p.TCPNoDelay -eq 1){$n++} } }; if($t -gt 0 -and $n -eq $t){'1'}else{'0'}");
      if (x.code !== 0) return null; return x.stdout.trim() === '1';
    },
    async apply() {
      const x = await ps(`$r=@();${NAGLE_KEYS} | ForEach-Object { $p=Get-ItemProperty $_.PSPath; if($p.DhcpIPAddress -or $p.IPAddress){ $r+=@{i=$_.PSChildName;v=@($p.TcpAckFrequency,$p.TCPNoDelay)}; New-ItemProperty -Path $_.PSPath -Name TcpAckFrequency -Value 1 -PropertyType DWord -Force | Out-Null; New-ItemProperty -Path $_.PSPath -Name TCPNoDelay -Value 1 -PropertyType DWord -Force | Out-Null } }; ConvertTo-Json -Compress -Depth 3 -InputObject $r`);
      sure(x); return { prev: U.parseJson(x, []) || [] };
    },
    async revert(p) {
      const num = v => Number.isInteger(v) ? String(v) : '$null';
      const old = ((p && p.prev) || []).map(o => `'${U.psq(o.i)}'=@(${num(o.v[0])},${num(o.v[1])})`).join(';');
      sure(await ps(`$old=@{${old}};${NAGLE_KEYS} | ForEach-Object { $k=$_; $n=0; foreach($name in 'TcpAckFrequency','TCPNoDelay'){ $v=$null; if($old[$k.PSChildName]){ $v=$old[$k.PSChildName][$n] }; $n++; if($null -ne $v){ New-ItemProperty -Path $k.PSPath -Name $name -Value $v -PropertyType DWord -Force | Out-Null } elseif($k.GetValueNames() -contains $name){ Remove-ItemProperty -Path $k.PSPath -Name $name } } }`));
    },
  },
  refresh: {
    async check() {
      const x = await psFile('display.ps1', ['-Action', 'info']); if (x.code !== 0) return null;
      const l = [].concat(U.parseJson(x, []) || []); if (!l.length) return null;
      return l.every(m => m.cur >= m.max);
    },
    async apply() {
      const x = await psFile('display.ps1', ['-Action', 'info']);
      const l = [].concat(U.parseJson(x, []) || []);
      const prev = [];
      for (const m of l) { prev.push({ dev: m.dev, hz: m.cur }); if (m.cur < m.max) await psFile('display.ps1', ['-Action', 'set', '-Dev', m.dev, '-Hz', String(m.max)]); }
      return { prev };
    },
    async revert(p) {
      const here = new Set([].concat(U.parseJson(sure(await psFile('display.ps1', ['-Action', 'info'])), []) || []).map(m => m.dev)); // tela desconectada não conta
      for (const m of ((p && p.prev) || []).filter(m => here.has(m.dev))) {
        const x = sure(await psFile('display.ps1', ['-Action', 'set', '-Dev', m.dev, '-Hz', String(m.hz)]));
        if (!['0', '1'].includes(x.stdout.trim())) throw new Error('O Windows recusou a mudança.'); // 0: feito, 1: vale ao reiniciar
      }
    },
  },
  classicmenu: {
    key: 'HKCU\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}',
    async check() { return U.regKeyExists(this.key + '\\InprocServer32'); },
    async apply() { const x = await U.regAdd(this.key + '\\InprocServer32', '', 'REG_SZ', ''); if (x.code !== 0) throw new Error(x.stderr.trim()); },
    async revert() { if (await U.regKeyExists(this.key)) sure(await run('reg', ['delete', this.key, '/f'])); },
  },
  // O driver UCPD do Windows 11 recusa gravar esta política, mesmo como administrador. Não contornar: nesse caso sai o app, que a pessoa pode remover.
  widgets: {
    key: 'HKLM\\SOFTWARE\\Policies\\Microsoft\\Dsh', name: 'AllowNewsAndInterests',
    async policy() { const m = (await run('reg', ['query', this.key, '/v', this.name])).stdout.match(/0x([0-9a-f]+)/i); return m ? parseInt(m[1], 16) : null; },
    async installed() { return sure(await ps("(Get-AppxPackage -Name 'MicrosoftWindows.Client.WebExperience' | Measure-Object).Count")).stdout.trim() !== '0'; },
    async check() { return await this.policy() === 0 || !(await this.installed()); },
    async apply() {
      const value = await this.policy();
      await U.regAdd(this.key, this.name, D, 0);
      if (await this.policy() === 0) return { value };
      const removed = await this.installed();
      if (removed) sure(await ps("Get-AppxPackage -Name 'MicrosoftWindows.Client.WebExperience' | Remove-AppxPackage -ErrorAction Stop"));
      return { value, removed };
    },
    async revert(prev, p) {
      const old = p && p.regs.find(x => x.n === this.name); // histórico gravado até a 1.1.4
      const value = prev ? prev.value : old && old.exists ? Number(old.value) : null;
      if (await this.policy() === 0) sure(value === null ? await U.regDel(this.key, this.name) : await U.regAdd(this.key, this.name, D, value));
      if ((p && !(prev && prev.removed)) || await this.installed()) return;
      await run('winget', ['install', '--id', '9MSSGKG348SP', '--source', 'msstore', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], { timeout: 300000 });
      if (!(await this.installed())) throw new Error('Não foi possível reinstalar os Widgets. Instale "Windows Web Experience Pack" pela Microsoft Store.');
    },
  },
  recallfeature: {
    async state() { const x = await ps("$f=Get-WindowsOptionalFeature -Online -FeatureName Recall; if($f){[string]$f.State}else{'NA'}"); const s = x.stdout.trim(); return x.code !== 0 || !s || s === 'NA' ? null : s; },
    async check() { const s = await this.state(); return s && /^Disable/.test(s); }, // Disabled, DisablePending (falta reiniciar) ou DisabledWithPayloadRemoved
    async apply() { const state = await this.state(); sure(await ps('Disable-WindowsOptionalFeature -Online -FeatureName Recall -NoRestart | Out-Null')); return { state }; },
    async revert(prev, p) {
      // Só reinstala se o Recall estava ligado antes. Histórico até a 1.1.4 não guardava isso: se os arquivos já saíram do Windows, fica como está.
      if (prev ? /^Disable/.test(prev.state) : p && await this.state() === 'DisabledWithPayloadRemoved') return;
      sure(await ps('Enable-WindowsOptionalFeature -Online -FeatureName Recall -NoRestart | Out-Null'));
    },
  },
  copilotapps: {
    async check() { const x = await ps("(Get-AppxPackage -AllUsers | Where-Object { $_.Name -match 'Microsoft.Copilot|Windows.Ai.Copilot' } | Measure-Object).Count"); if (x.code !== 0) return null; return x.stdout.trim() === '0'; },
    async apply() { await ps("$ErrorActionPreference='SilentlyContinue';Get-AppxPackage -AllUsers | Where-Object { $_.Name -match 'Microsoft.Copilot|Windows.Ai.Copilot' } | Remove-AppxPackage -AllUsers"); },
    async revert() { /* reinstalar pela Microsoft Store */ },
  },
};

const POST = {
  async explorer() { await run('cmd.exe', ['/c', 'taskkill /f /im explorer.exe & start explorer.exe']); },
  async mouse(on) {
    await ps(`Add-Type -Namespace W -Name M -MemberDefinition '[DllImport("user32.dll")] public static extern bool SystemParametersInfo(int a,int b,int[] c,int d);'; [void][W.M]::SystemParametersInfo(4,0,[int[]](${on ? '0,0,0' : '6,10,1'}),3)`);
  },
};

// ───────────────────────── Motor ─────────────────────────
const byId = Object.fromEntries(C.map(t => [t.id, t]));
const hist = () => U.readJson('applied.json', {});
const saveHist = h => U.writeJson('applied.json', h);

function regOn(c, v) {
  if (v === null || v === undefined) return false;
  if (c.t === D) return [c.on, ...(c.also || [])].some(x => (Number(v) >>> 0) === (Number(x) >>> 0));
  return String(v) === c.on;
}

let snapN = 0;
async function snapshot(list) {
  const regs = [], services = new Set(), tasks = [];
  for (const t of list) {
    t.regs.forEach(c => regs.push({ k: c.k, n: c.n }));
    t.services.forEach(s => services.add(s.n));
    t.tasks.forEach(x => tasks.push({ p: x.p, n: x.n }));
  }
  const file = path.join(os.tmpdir(), `afinapc-read-${process.pid}-${++snapN}.json`); // uma leitura não pode pisar na outra
  fs.writeFileSync(file, JSON.stringify({ regs, services: [...services], tasks }));
  const x = await psFile('readall.ps1', ['-In', file]);
  fs.rmSync(file, { force: true });
  const j = U.parseJson(x);
  if (!j || !j.regs) throw new Error('Não foi possível ler os ajustes atuais do Windows. Nada foi alterado.');
  return j;
}

// /qh em vez de /query: o segundo não mostra as opções ocultas, como o estacionamento de núcleos.
async function readPc(c) {
  const x = await run('powercfg', ['/qh', 'SCHEME_CURRENT', c.sub, c.set]);
  const m = x.stdout.match(/0x[0-9a-fA-F]{8}/g);
  if (!m || m.length < 2) return null;
  return { ac: parseInt(m[m.length - 2], 16), dc: parseInt(m[m.length - 1], 16) };
}

const build = () => Number(os.release().split('.')[2]) || 0;
const expand = p => p.replace(/%([^%]+)%/g, (_, n) => process.env[n] || '');
const fits = t => build() >= t.min && (!t.needs.length || t.needs.some(p => fs.existsSync(expand(p))));

async function readStates(list = C) {
  const snap = await snapshot(list);
  const out = {};
  await Promise.all(list.map(async t => {
    let ok = true, unavailable = false;
    if (!fits(t)) { out[t.id] = { on: false, unavailable: true }; return; }
    for (const c of t.regs) if (!regOn(c, snap.regs[c.k + '|' + c.n])) ok = false;
    for (const s of t.services) {
      const m = snap.services[s.n];
      if (m === null || m === undefined) { unavailable = true; ok = false; } else if (m !== s.onMode) ok = false;
    }
    if (t.tasks.length) {
      let found = 0;
      for (const x of t.tasks) { const st = snap.tasks[x.p + x.n]; if (st !== null && st !== undefined) { found++; if (st !== 'Disabled') ok = false; } }
      if (!found) { unavailable = true; ok = false; }
    }
    for (const p of t.pc) { const v = await readPc(p); if (!v || v.ac !== p.on || v.dc !== p.on) ok = false; }
    if (t.custom) {
      try { const v = await CUSTOM[t.custom].check(); if (v === null) { unavailable = true; ok = false; } else if (!v) ok = false; } catch { unavailable = true; ok = false; }
    }
    out[t.id] = { on: ok && !unavailable, unavailable };
  }));
  return out;
}

async function list(page) {
  const defs = page ? C.filter(t => t.pages.includes(page)) : C;
  const st = await readStates(defs);
  const h = hist();
  return defs.map(t => ({
    id: t.id, pages: t.pages, level: t.level, group: t.group, tags: t.tags, name: t.name, desc: t.desc,
    warn: t.warn, reboot: t.reboot, lap: t.lap, on: st[t.id].on, unavailable: st[t.id].unavailable,
    source: st[t.id].on ? (h[t.id] ? 'app' : 'system') : null,
  }));
}

function details(id) {
  const t = byId[id]; if (!t) return null;
  const lines = [];
  t.regs.forEach(c => lines.push(`Registro: ${c.k}\\${c.n} = ${c.on}` + (c.off === null ? ' (ao desfazer: remove o valor)' : ` (padrão: ${c.off})`)));
  t.services.forEach(s => lines.push(`Serviço: ${s.n} → ${s.cfgOn}`));
  t.tasks.forEach(x => lines.push(`Tarefa agendada desativada: ${x.p}${x.n}`));
  t.pc.forEach(p => lines.push(`Opção de energia ${p.sub}/${p.set} = ${p.on}`));
  if (t.custom) lines.push(`Ação especial: ${t.custom}`);
  return { id, name: t.name, desc: t.desc, warn: t.warn, reboot: t.reboot, lines };
}

async function applyOne(t) {
  const prev = { regs: [], services: {}, tasks: {}, pc: [], custom: null };
  const snap = await snapshot([t]);
  for (const c of t.regs) { const v = snap.regs[c.k + '|' + c.n]; prev.regs.push({ k: c.k, n: c.n, exists: v !== null && v !== undefined, value: v }); }
  for (const s of t.services) prev.services[s.n] = snap.services[s.n];
  for (const x of t.tasks) prev.tasks[x.p + x.n] = snap.tasks[x.p + x.n];
  for (const p of t.pc) prev.pc.push(await readPc(p));
  // Guarda os valores originais antes de mexer. Se o ajuste já está no histórico, os valores de lá é que são os originais.
  if (prev.pc.some(v => !v)) throw new Error('Não foi possível ler os ajustes atuais do Windows. Nada foi alterado.');
  const h = hist(), old = h[t.id];
  h[t.id] = { at: new Date().toISOString(), prev: (old && old.prev) || prev }; saveHist(h);
  const errs = [];
  for (const c of t.regs) { const x = await U.regAdd(c.k, c.n, c.t, c.on); if (x.code !== 0) errs.push(c.n + ': ' + ((x.stderr || x.stdout).trim() || 'erro')); }
  for (const s of t.services) {
    if (prev.services[s.n] == null) continue;
    const x = await run('sc', ['config', s.n, 'start=', s.cfgOn]);
    if (x.code !== 0) errs.push(s.n + ': ' + (x.stdout || x.stderr).trim());
    if (s.stop) await run('sc', ['stop', s.n]);
  }
  for (const x of t.tasks) {
    if (prev.tasks[x.p + x.n] == null) continue;
    await ps(`Disable-ScheduledTask -TaskPath '${U.psq(x.p)}' -TaskName '${U.psq(x.n)}' | Out-Null`);
  }
  for (const p of t.pc) {
    await run('powercfg', ['/setacvalueindex', 'SCHEME_CURRENT', p.sub, p.set, String(p.on)]);
    await run('powercfg', ['/setdcvalueindex', 'SCHEME_CURRENT', p.sub, p.set, String(p.on)]);
  }
  if (t.pc.length) await run('powercfg', ['/setactive', 'SCHEME_CURRENT']);
  if (t.custom) {
    try { const c = (await CUSTOM[t.custom].apply()) || null; if (c && !h[t.id].prev.custom) { h[t.id].prev.custom = c; saveHist({ ...hist(), [t.id]: h[t.id] }); } } catch (e) { errs.push(e.message); }
  }
  if (t.post) await POST[t.post](true);
  let st;
  try { st = await readStates([t]); } catch { return { id: t.id, ok: false, error: 'O ajuste foi aplicado, mas não deu para confirmar. Dá para desfazer em Restauração.' }; }
  if (!st[t.id].on) {
    return { id: t.id, ok: false, error: errs.length ? errs.join('; ') : 'O Windows não confirmou a mudança (pode estar bloqueada por política ou pelo antivírus).' };
  }
  return { id: t.id, ok: true };
}

async function revertOne(t) {
  const entry = hist()[t.id]; const p = entry && entry.prev;
  // Outra tela já desfez: sem histórico, seguir adiante trocaria o valor original recém-devolvido pelo padrão.
  if (!entry && !(await readStates([t]))[t.id].on) return { id: t.id, ok: true };
  const errs = [], fail = (what, x) => errs.push(what + ': ' + ((x.stderr || x.stdout).trim() || 'erro'));
  const set = async (c, v) => { const x = await U.regAdd(c.k, c.n, c.t, v); if (x.code !== 0) fail(c.n, x); };
  // Apagar o que já não existe também dá erro: só conta se o valor continuar lá.
  const del = async c => { const x = await U.regDel(c.k, c.n); if (x.code !== 0 && (await run('reg', ['query', c.k, ...(c.n === '' ? ['/ve'] : ['/v', c.n])])).code === 0) fail(c.n, x); };
  for (const c of t.regs) {
    const pv = p && p.regs.find(x => x.k === c.k && x.n === c.n);
    if (pv) {
      if (pv.exists) await set(c, c.t === D ? String(Number(pv.value) >>> 0) : String(pv.value));
      else await del(c);
    } else if (c.off === null) await del(c);
    else await set(c, c.off);
  }
  const MODE = { Auto: 'auto', Manual: 'demand', Disabled: 'disabled' };
  for (const s of t.services) {
    const pm = p && p.services[s.n];
    const cfg = pm === 'Auto' || (!pm && !s.cfgOff) ? (s.delayed ? 'delayed-auto' : 'auto') : MODE[pm] || s.cfgOff || 'auto';
    const x = await run('sc', ['config', s.n, 'start=', cfg]);
    if (x.code !== 0 && x.code !== 1060) fail(s.n, x); // 1060: o serviço não existe neste PC
    if (cfg.endsWith('auto') && s.stop) await run('sc', ['start', s.n]);
  }
  for (const x of t.tasks) {
    const ps0 = p && p.tasks[x.p + x.n];
    if (ps0 === 'Disabled' || (p && ps0 == null)) continue; // já estava desligada, ou não existe neste PC
    const y = await ps(`if(Get-ScheduledTask -TaskPath '${U.psq(x.p)}' -TaskName '${U.psq(x.n)}' -ErrorAction SilentlyContinue){ Enable-ScheduledTask -TaskPath '${U.psq(x.p)}' -TaskName '${U.psq(x.n)}' | Out-Null }`);
    if (y.code !== 0) fail(x.n, y);
  }
  for (let i = 0; i < t.pc.length; i++) {
    const c = t.pc[i]; const pv = p && p.pc[i];
    for (const [way, v] of [['/setacvalueindex', pv ? pv.ac : c.off], ['/setdcvalueindex', pv ? pv.dc : c.off]]) {
      const x = await run('powercfg', [way, 'SCHEME_CURRENT', c.sub, c.set, String(v)]);
      if (x.code !== 0) fail(t.name, x);
    }
  }
  if (t.pc.length) await run('powercfg', ['/setactive', 'SCHEME_CURRENT']);
  if (t.custom) { try { await CUSTOM[t.custom].revert(p && p.custom, p); } catch (e) { errs.push(e.message); } }
  if (t.post) await POST[t.post](false);
  if (errs.length) return { id: t.id, ok: false, error: errs.join('; ') }; // o histórico fica, para tentar de novo
  const h = hist(); delete h[t.id]; saveHist(h);
  return { id: t.id, ok: true };
}

async function restorePoint(desc) {
  if (!U.isWin) return { ok: false, msg: 'Somente Windows.' };
  await ps('Enable-ComputerRestore -Drive "$env:SystemDrive\\" -ErrorAction SilentlyContinue');
  const x = await ps(`Checkpoint-Computer -Description '${U.psq('AfinaPC: ' + desc)}' -RestorePointType MODIFY_SETTINGS -WarningAction SilentlyContinue`);
  if (x.code !== 0) return { ok: false, msg: x.stderr.trim() || 'Não foi possível criar o ponto de restauração.' };
  return { ok: true };
}

// Um ajuste por vez, mesmo com duas telas pedindo: aplicar e desfazer juntos misturariam os valores originais.
let last = Promise.resolve();
const turn = fn => { const p = last.then(fn); last = p.catch(() => {}); return p; };

async function applyMany(ids, log = () => {}) {
  const res = [];
  for (const id of ids) {
    const t = byId[id]; if (!t) { res.push({ id, ok: false, error: 'Ajuste desconhecido.' }); continue; }
    log(`Aplicando: ${t.name}…`);
    try { const x = await turn(() => applyOne(t)); res.push(x); log(x.ok ? '  ✓ pronto' : '  ✗ ' + x.error); } catch (e) { res.push({ id, ok: false, error: e.message }); log('  ✗ ' + e.message); }
  }
  return res;
}

async function revertMany(ids, log = () => {}) {
  const res = [];
  for (const id of ids) {
    const t = byId[id]; if (!t) continue;
    log(`Desfazendo: ${t.name}…`);
    try { const x = await turn(() => revertOne(t)); res.push(x); log(x.ok ? '  ✓ pronto' : '  ✗ ' + x.error); } catch (e) { res.push({ id, ok: false, error: e.message }); log('  ✗ ' + e.message); }
  }
  return res;
}

function history() {
  const h = hist();
  return Object.entries(h).filter(([id]) => byId[id]).map(([id, v]) => ({ id, at: v.at, name: byId[id].name, group: byId[id].group })).sort((a, b) => a.at < b.at ? 1 : -1);
}

module.exports = { C, byId, list, details, readStates, applyMany, revertMany, history, restorePoint, dxSet };
