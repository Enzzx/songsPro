# Songsterr Helper (Extensão para Firefox e Chrome)

Extensão WebExtension (Manifest V3) para Firefox e Chrome que mantém o painel nativo de controles do **Songsterr** intacto (ícones, layout e posição originais), substitui **1 para 1** os botões correspondentes às funcionalidades implementadas pela extensão e bloqueia os popups do site sem alterar o restante do comportamento da cifra e do painel.

## Funcionalidades

- **Substituição 1 para 1 no painel do site**: preserva integralmente o painel original do Songsterr, seus ícones SVG, layout e comportamento nativos (incluindo Play/Pause, Voltar ao início e recolher/expandir o painel), interceptando apenas os controles extras/desbloqueados pela extensão:
- **Controles diretos**:
  - **Metrônomo** (`metronome`)
  - **Contagem inicial** (`countin`)
  - **Solo (faixa atual)** (`solo`)
  - **Silenciar faixa atual** (`mute`)
  - **Mixer de faixas (Solo / Silenciar)** (`trackMixer`): ativa os botões de **Solo** (ouvir) e **Silenciar** (mutar) de cada faixa dentro do painel/modal de faixas do Songsterr, permitindo isolar uma ou várias faixas simultaneamente ou silenciar faixas individuais (com proteção para não silenciar todas ao mesmo tempo).
  - **Baixar tablatura (.gp)** (`download`): exporta o estado atual do player do Songsterr diretamente como arquivo Guitar Pro 7/8 (`.gp`), combinando as faixas carregadas em memória com as demais faixas da revisão e aplicando velocidade, Solo/Mute, volumes do mixer e transposição ativos.
  - **Imprimir tablatura** (`print`)
- **Popovers ancorados no botão nativo**:
  - **Loop (A/B)** (`loop`): abre um popover compacto ancorado ao botão de Loop original para marcar os pontos **A** e **B**, ativar/desativar o trecho, limpar os pontos e alternar *Contagem entre loops*, mantendo o estado sincronizado com o player do Songsterr.
  - **Velocidade** (`speed`): abre um popover compacto ancorado ao botão de Velocidade original com passos de 5% (`−` / `+`), reset rápido para `100%`, controle deslizante (`15%`–`200%`) e atalhos (`50%`, `75%`, `100%`, `125%`).
- **Estrutura da música (`structure`)**: botão injetado no painel nativo que abre um painel flutuante no mesmo estilo visual do painel/popovers do Songsterr. Ele identifica as seções da cifra (marcadores formais ou textos de seção), agrupa as seções em padrões de acordes (A, B, C…) e mostra, dentro de cada seção, subfileiras com a sequência do padrão de acordes, repetições (incluindo barras de repetição e finais alternativos) e atalhos para ir ao trecho ou fazer loop.
- **Bloqueio de popups do site (pré-ativado)**: impede a exibição do banner de anúncio do topo (`#showroom`), do modal de anúncios encadeado ("Ads help us support…"), de popups de anúncios/promoções/Songsterr Plus e de popups de sincronização/interrupção que aparecem durante a reprodução. No modal de limites do áudio Original, aciona o link **continuar com pausas de sincronização** em vez do botão \"Use Synth\", preservando o áudio Original; também retoma a reprodução quando pausada pelo aviso e mantém a rolagem automática acompanhando o avanço do cursor da cifra após o popup ser fechado/ocultado. Os diálogos funcionais do próprio site — como o de **baixar tablatura** (`#download_modal`, `download_edits_*`) e o de **imprimir tablatura** (`[data-tab-control="print"]`) — são explicitamente protegidos e nunca tratados como popup. Os efeitos compensatórios no CSS (desfoque e visibilidade do cursor) só são aplicados quando um popup é efetivamente bloqueado, mantendo o restante da cifra e do painel inalterado. Pode ser ativado ou desativado diretamente no popup da extensão.
- **Controle individual no popup**: ative ou desative cada substituição individualmente; qualquer botão desmarcado volta imediatamente a executar o comportamento original do Songsterr.
- **Seletor visual manual (fallback)**: caso o layout do Songsterr mude, clique em **Selecionar painel** no popup para apontar diretamente para o container de controles desejado.

## Estrutura de pastas

```text
songsterr-firefox-extension/
├── manifest.json            # Manifesto MV3 padrão (Firefox)
├── manifest.firefox.json    # Manifesto MV3 para Firefox (background.scripts + gecko)
├── manifest.chrome.json     # Manifesto MV3 para Chrome (service_worker + world: MAIN)
├── scripts/
│   └── build.mjs            # Gera dist/firefox/ e dist/chrome/
├── shared/
│   └── webext.js            # Camada compatível browser.*/chrome.* e onMessage
├── background/
│   └── background.js        # Estado padrão e mensagens globais
├── content/
│   ├── catalog.js           # Catálogo de controles, identificadores e ícones builtin
│   ├── detector.js          # Detecção automática do painel nativo no Songsterr
│   ├── picker.js            # Seletor visual de elemento na página
│   ├── gp-exporter.js       # Serializador GPIF XML + empacotador ZIP (.gp)
│   ├── page-bridge.js       # Ponte no contexto da página (MAIN world) com o store
│   ├── songsterr-api.js     # API no content script (comunicação com page-bridge + export)
│   ├── popup-blocker.js     # Bloqueador de popups de anúncios e sincronização
│   ├── song-structure.js    # Análise de seções, acordes, padrões e repetições da música
│   ├── structure-sidebar.js # Painel flutuante com seções e subfileiras de padrões
│   ├── panel-ui.js          # Interceptação 1 para 1, popovers ancorados e sincronização
│   ├── content.js           # Ciclo de vida na SPA do Songsterr
│   └── content.css          # Indicadores sutis, popovers ancorados e ocultação de popups
├── popup/
│   ├── popup.html           # Controle rápido na barra do navegador
│   ├── popup.css
│   └── popup.js
├── options/
│   ├── options.html         # Página de preferências
│   └── options.js
├── icons/
│   ├── icon.svg             # Ícone vetorial da extensão
│   └── icon-*.png           # Ícones 16/32/48/96/128 px
└── README.md
```

## Como gerar os pacotes (Firefox e Chrome)

```bash
node scripts/build.mjs
```

Isso gera duas pastas prontas para carregar nos navegadores:
- `dist/firefox/`
- `dist/chrome/`

## Como testar no Firefox

1. Abra o Firefox e acesse `about:debugging#/runtime/this-firefox`.
2. Clique em **Carregar extensão temporária...** (*Load Temporary Add-on...*) — ou em **Recarregar** caso já esteja carregada.
3. Selecione o arquivo `manifest.json` na raiz desta pasta (ou em `dist/firefox/manifest.json`).
4. Abra uma cifra em [https://www.songsterr.com](https://www.songsterr.com) e clique nos botões do próprio painel do site (ou ajuste quais botões são substituídos pelo ícone da extensão na barra do navegador).

## Como testar no Chrome / Chromium

1. Gere os pacotes executando `node scripts/build.mjs` (se ainda não gerou).
2. Abra o Chrome e acesse `chrome://extensions`.
3. Ative o **Modo do desenvolvedor** (*Developer mode*) no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta `dist/chrome/`.
5. Abra uma cifra em [https://www.songsterr.com](https://www.songsterr.com).
