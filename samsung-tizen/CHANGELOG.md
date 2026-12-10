# Changelog — GPTV Streaming (Samsung Tizen)

## 0.1.0 — 2026-12-10

### Integração final

- Fiação das telas novas: `index.html` ganhou as seções
  `screen-legal`, `screen-policy`, `screen-continue` e
  `screen-channeldetail` e os scripts `js/screens-legal.js` e
  `js/screens-continue.js` (depois de `screens-guide.js`); o array
  `SCREENS` de `js/app.js` aceita as rotas `legal`, `policy`,
  `continue` e `channeldetail`.
- A rota Legal em Configurações abre a tela de verdade — o aviso de
  "em breve" da fase de navegação foi removido.
- Teclas coloridas no player alinhadas ao Android e ao mapeamento
  global: vermelho sai do player (voltar) e verde alterna
  reproduzir/pausar; a linha de dicas do player mostra as quatro
  teclas (vermelho, verde, amarelo, azul).
- Estilos das telas do guia, Legal, Continuar assistindo, detalhe do
  canal, pagamento e PIN parental — antes sem regra de CSS própria —
  agora seguem o mesmo tema escuro (espaçamento, tipografia,
  contraste e anel de foco do controle remoto).

Primeira versão do GPTV Streaming para Samsung Tizen — v0.1 construída
a partir do modelo Android (`com.rork.gptv`), adaptada para TV
(controle remoto, tela grande, WebView Tizen).

### Conexão

- Dois modos de conexão: entrar com código da conta GPTV e modo
  stream (15 dias grátis, sem código).
- Conexão Xtream Codes por servidor, usuário e senha, com as
  credenciais salvas no aparelho.
- Tela inicial (splash) com barra de progresso do carregamento
  real (iniciar, configurações, dados salvos, licença, pronto) e
  fluxo de conexão com mensagens de erro amigáveis (servidor
  inalcançável, credenciais inválidas, sem rede).

### Trial e pagamento

- Trial de 15 dias no modo stream, com contagem de dias restantes;
  ao expirar, o app direciona para a tela de pagamento.
- Assinatura **mensal via Paggone/Pix**: geração do Pix no backend,
  QR Code e código copia-e-cola no app, polling de confirmação a
  cada 5 segundos e liberação automática do acesso após a
  confirmação (revalidação da licença via `LicenseGate.check()`).
- Sem Google Play Billing: o modelo Android usava plano anual
  (`gptv_anual`) e vitalício (`gptv_premium_vitalicia`); o Samsung
  usa apenas Paggone/Pix mensal. Nenhuma chave da Paggone vive no app.
- O preço mensal vem do backend; sem valor devolvido, a tela exibe
  "Consulte o valor no app" — nenhum preço inventado.

### Canais, guia e player

- Canais ao vivo, filmes e séries via Xtream Codes (`player_api.php`),
  com categorias.
- Guia de programação (EPG) com "Agora" e "A seguir" via
  `get_short_epg`; streams diretos do servidor Xtream para a TV,
  sem proxy de vídeo no backend.
- Busca, favoritos e histórico (locais, no aparelho).
- Player com controles de TV: play/pause, volume, mudo, áudio,
  legendas, proporção de tela e mensagens de buffering, reconexão
  e erro de conexão.

### Idiomas

- Três idiomas com as mesmas 398 chaves em todos os arquivos:
  pt-BR (padrão), inglês e espanhol.
- Troca de idioma imediata em Configurações, sem reiniciar o app.

### Navegação e teclas coloridas

- Barra de navegação persistente nas telas principais (Início,
  Canais, Filmes, Séries, Minha Lista), com Buscar e Configurações,
  espelhando a top bar do Android TV — sem o item extra da barra do
  Android. Item da tela atual marcado e foco visível no controle
  remoto (setas + OK).
- Teclas coloridas iguais às do Android TV: vermelho = voltar,
  verde = reproduzir o canal em foco (ou o primeiro ao vivo),
  amarelo = buscar, azul = histórico. No player, vermelho sai do
  player (voltar) e verde alterna reproduzir/pausar.

### Configurações

- Seções na mesma ordem do Android: Cache, EPG, Catálogo,
  Reprodução, Premium, Conta e Legal — sem a seção que o Samsung
  não oferece.
- Cache: tamanho dos dados locais, contagem do catálogo e da
  programação em cache, limpeza do catálogo e da programação salva.
- EPG: intervalo de atualização, fuso horário e atualização manual.
- Catálogo: intervalo e sincronização manual com o painel Xtream.
- Reprodução: qualidade de vídeo, perfil de buffer, proporção da
  tela, idioma de áudio e de legenda, legendas.
- Premium: status da licença e acesso à assinatura (só no modo
  Xtream; o modo código não tem assinatura).
- Conta: idioma, conexão, controle parental com PIN de 4 dígitos
  (com hash), gerenciar conexões e Sair/Desconectar com confirmação.
- Legal: abertura da tela de informações legais, link de parceria
  `parceiro.gptv.online` com abertura no navegador da TV quando
  disponível, suporte via Telegram/WhatsApp e Sobre o app
  (versão 0.1.0).

### Documentação

- `docs/PAGGONE.md`: contrato do backend de pagamento (endpoints,
  request/response, fluxo completo e liberação automática).
- `docs/CANAIS.md`: fonte de canais Xtream Codes (ações do
  `player_api.php`, URLs de stream, EPG).
- `docs/POLITICA-COBRANCA.md`: registro formal da revogação da
  política de não-cobrança de 16/10/2026 e da decisão vigente de
  10/12/2026 (trial de 15 dias + mensalidade via Paggone/Pix).

### Pendente (fora da v0.1)

- Ícone final `icon.png` a partir da logo do Android.
- Backend: `POST /paggone/pix`, `GET /paggone/status`, webhook da
  Paggone e preço mensal.
- Contatos oficiais de suporte (Telegram/WhatsApp) em `config.js`.
- Calibragem do EPG (lote de `get_short_epg` e cache local).
