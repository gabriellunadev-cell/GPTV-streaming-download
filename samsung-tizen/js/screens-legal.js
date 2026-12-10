/* GPTV Streaming — Samsung Tizen v0.1.0
 * Screens (legal): Legal e Segurança + documentos (PolicyScreen).
 *
 * Espelha o modelo Android (ui/screens/LegalScreens.kt + SettingsScreen):
 * uma só seção "Legal e Segurança" com os 5 documentos — Privacidade,
 * Termos, Pagamentos, Segurança e Listas de Reprodução — mais contato
 * com o suporte e "Apagar todos os meus dados". Cada documento abre
 * numa tela própria, com data de atualização e versão.
 *
 * Diferenças para o Android, porque os fatos são outros nesta
 * plataforma (o texto descreve o comportamento real deste app):
 *   - Pagamento: mensal via Paggone/Pix dentro do app (não Google Play
 *     nem Premium anual/vitalício); sem débito automático.
 *   - Segurança: a senha fica só no aparelho, na área privada do app
 *     (não há Android Keystore no Tizen); atualizações pela loja Samsung.
 *   - Privacidade: o servidor GPTV (api.gptv.online) valida o acesso e
 *     controla trial/assinatura, mas nunca recebe a senha do painel
 *     Xtream (ela vai só ao painel indicado pelo usuário).
 *
 * Navegação por controle remoto: usa o Focus global (setas/OK/Voltar);
 * cada seção do documento é focável para rolar o texto parte a parte.
 * Os textos dos documentos ficam neste arquivo, em pt-BR/en/es
 * (POLICY_DOCS), como no Android; só o cromo da tela usa i18n JSON.
 *
 * Chaves i18n usadas aqui (i18n/*.json):
 *   legal.title, legal.aboutText, legal.privacy, legal.terms,
 *   legal.payments, legal.security, legal.playlists, legal.support,
 *   legal.wipe, legal.wipeConfirmTitle, legal.wipeConfirmBody,
 *   legal.updated, legal.version, legal.docNotFound, legal.docNotFoundBody,
 *   common.back, common.cancel
 */
(function (global) {
  'use strict';

  function t(key, fallback, params) {
    var v = null;
    try {
      if (global.I18n && typeof global.I18n.t === 'function') v = global.I18n.t(key, params);
    } catch (e) {}
    if (!v || v === key) return (fallback !== undefined ? fallback : key);
    return v;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function $(id) { return document.getElementById(id); }

  /** Devolve a <section> da tela, criando-a dentro de #app se faltar
   *  (mesmo padrão de js/screens-payment.js). */
  function section(id) {
    var node = $('screen-' + id);
    if (node) return node;
    node = document.createElement('section');
    node.id = 'screen-' + id;
    node.className = 'screen';
    var app = $('app') || document.body;
    app.appendChild(node);
    return node;
  }

  function show(screenId, params) {
    if (global.App && typeof global.App.show === 'function') global.App.show(screenId, params);
  }

  function goBack() {
    if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
  }

  function cfg() { return global.GPTV_CONFIG || {}; }

  function supportUrl() {
    var s = cfg().support || {};
    return s.telegramUrl || 'https://t.me/gpsuporte';
  }

  function openExternal(url) {
    if (!url) return;
    // Na TV não há navegador externo confiável: abre via tizen
    // ApplicationControl quando disponível; senão, mostra a URL para o
    // usuário digitar no celular (mesmo padrão de screens-core.js).
    try {
      if (global.tizen && tizen.application) {
        var req = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', url);
        tizen.application.launchAppControl(req, null, function () {}, function () {
          if (global.App && typeof global.App.modal === 'function') {
            global.App.modal({ title: t('legal.support', 'Contato e suporte (Telegram)'), body: url });
          }
        });
        return;
      }
    } catch (e) {}
    if (global.App && typeof global.App.modal === 'function') {
      global.App.modal({ title: t('legal.support', 'Contato e suporte (Telegram)'), body: url });
    } else {
      global.window.open(url, '_blank');
    }
  }

  function currentLang() {
    var lang = 'pt-BR';
    try {
      lang = (global.I18n && (global.I18n.current || global.I18n.language)) || 'pt-BR';
    } catch (e) {}
    return POLICY_DOCS[lang] ? lang : 'pt-BR';
  }

  function docById(id) {
    var docs = POLICY_DOCS[currentLang()];
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].id === id) return docs[i];
    }
    return null;
  }

  var DOC_LIST = [
    { id: 'privacidade', titleKey: 'legal.privacy', fallback: 'Política de Privacidade' },
    { id: 'termos', titleKey: 'legal.terms', fallback: 'Termos de Uso' },
    { id: 'pagamentos', titleKey: 'legal.payments', fallback: 'Política de Pagamentos' },
    { id: 'seguranca', titleKey: 'legal.security', fallback: 'Política de Segurança' },
    { id: 'listas', titleKey: 'legal.playlists', fallback: 'Informações sobre Listas de Reprodução' }
  ];

  /* ------------------------------------------------------------------
   * Screens.legal — lista de documentos + suporte + apagar dados
   * ------------------------------------------------------------------ */
  function renderLegal() {
    var sec = section('legal');
    if (!sec) return;

    var html = '<div class="legal">' +
      '<div class="screen-header"><h1>' + esc(t('legal.title', 'Legal e Segurança')) + '</h1>' +
      '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
      '<p class="lead">' + esc(t('legal.aboutText',
        'O GPTV é um reprodutor para listas Xtream fornecidas por você. Nenhum conteúdo é distribuído pelo aplicativo.')) + '</p>' +
      '<div class="scroll-area"><div class="list">';

    DOC_LIST.forEach(function (d) {
      html += '<div class="list-item focusable" data-action="doc" data-doc="' + esc(d.id) + '" tabindex="0">' +
        '<div class="meta"><div class="name">' + esc(t(d.titleKey, d.fallback)) + '</div></div>' +
        '<span class="action">›</span></div>';
    });

    html += '<div class="list-item focusable" data-action="support" tabindex="0">' +
      '<div class="meta"><div class="name">' + esc(t('legal.support', 'Contato e suporte (Telegram)')) + '</div></div>' +
      '<span class="action">›</span></div>';

    html += '<div class="list-item danger-item focusable" data-action="wipe" tabindex="0">' +
      '<div class="meta"><div class="name">' + esc(t('legal.wipe', 'Apagar todos os meus dados')) + '</div></div>' +
      '<span class="action">›</span></div>';

    html += '</div></div></div>';
    sec.innerHTML = html;

    sec.querySelectorAll('[data-action]').forEach(function (node) {
      node.addEventListener('click', function () {
        var action = node.getAttribute('data-action');
        if (action === 'back') { goBack(); return; }
        if (action === 'doc') { show('policy', { doc: node.getAttribute('data-doc') }); return; }
        if (action === 'support') { openExternal(supportUrl()); return; }
        if (action === 'wipe') { confirmWipe(); }
      });
    });
  }

  /** Exclusão total dos dados locais (Android: Legal e Segurança):
   *  conexões, senhas, catálogo, EPG, favoritos, histórico e progresso.
   *  As preferências (idioma, qualidade etc.) são mantidas. */
  function confirmWipe() {
    if (!global.App || typeof global.App.modal !== 'function') return;
    global.App.modal({
      title: t('legal.wipeConfirmTitle', 'Apagar todos os meus dados?'),
      body: t('legal.wipeConfirmBody',
        'Isto remove conexões, senhas, catálogo, favoritos, histórico e progresso deste aparelho. Esta ação não pode ser desfeita.'),
      actions: [
        { label: t('common.cancel', 'Cancelar') },
        {
          label: t('legal.wipe', 'Apagar todos os meus dados'), primary: true,
          onClick: function () { doWipe(); }
        }
      ]
    });
  }

  function doWipe() {
    try { if (global.Store && typeof global.Store.logout === 'function') global.Store.logout(); } catch (e) {}
    try { if (global.Store && typeof global.Store.setFavorites === 'function') global.Store.setFavorites([]); } catch (e) {}
    try { if (global.Store && typeof global.Store.setHistory === 'function') global.Store.setHistory([]); } catch (e) {}
    try { if (global.Store && typeof global.Store.setContinueWatching === 'function') global.Store.setContinueWatching([]); } catch (e) {}
    try { if (global.Store && typeof global.Store.setProfiles === 'function') global.Store.setProfiles([]); } catch (e) {}
    try { if (global.Channels && typeof global.Channels.invalidateCatalog === 'function') global.Channels.invalidateCatalog(); } catch (e) {}
    try { if (global.Epg && typeof global.Epg.clearCache === 'function') global.Epg.clearCache(); } catch (e) {}
    show('connect', null, true);
  }

  /* ------------------------------------------------------------------
   * Screens.policy — um documento legal (params: { doc })
   * ------------------------------------------------------------------ */
  function renderPolicy(params) {
    var sec = section('policy');
    if (!sec) return;
    var docId = (params && params.doc) || '';
    var doc = docById(docId);

    if (!doc) {
      sec.innerHTML = '<div class="legal">' +
        '<div class="screen-header"><h1>' + esc(t('legal.title', 'Legal e Segurança')) + '</h1>' +
        '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
        '<p class="empty">' + esc(t('legal.docNotFoundBody',
          'Escolha um documento na lista de Legal e Segurança.')) + '</p></div>';
      bindBack(sec);
      return;
    }

    var titleKey = null;
    DOC_LIST.forEach(function (d) { if (d.id === doc.id) titleKey = d.titleKey; });
    var title = titleKey ? t(titleKey, doc.id) : doc.id;

    var html = '<div class="legal">' +
      '<div class="screen-header"><h1>' + esc(title) + '</h1>' +
      '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
      '<p class="small muted">' + esc(t('legal.updated', 'Última atualização: {date}', { date: doc.updated })) + '</p>' +
      '<p class="small muted">' + esc(t('legal.version', 'Versão do documento: {version}', { version: doc.version })) + '</p>' +
      '<div class="scroll-area">';

    doc.sections.forEach(function (s) {
      html += '<div class="card focusable" tabindex="0"><h3>' + esc(s.h) + '</h3>';
      s.blocks.forEach(function (b) {
        if (b.p) html += '<p>' + esc(b.p) + '</p>';
        else if (b.b) {
          b.b.forEach(function (item) { html += '<p>•  ' + esc(item) + '</p>'; });
        }
      });
      html += '</div>';
    });

    html += '</div></div>';
    sec.innerHTML = html;
    bindBack(sec);
  }

  function bindBack(sec) {
    var back = sec.querySelector('[data-action="back"]');
    if (back) back.addEventListener('click', function () { goBack(); });
  }

  /* ------------------------------------------------------------------
   * Documentos legais. Estrutura igual à do Android (PolicyDocuments):
   * id, data de atualização, versão e seções com parágrafos e listas.
   * O texto descreve o comportamento real DESTE aplicativo (Samsung).
   * ------------------------------------------------------------------ */
  var POLICY_DOCS = {
    'pt-BR': [
      {
        id: 'privacidade', updated: '10 de dezembro de 2026', version: '1.0',
        sections: [
          { h: '1. Introdução', blocks: [
            { p: 'O GPTV é um aplicativo de reprodução e gerenciamento de conteúdo fornecido pelo próprio usuário: você conecta a sua própria fonte de conteúdo compatível (por exemplo, um servidor Xtream Codes ao qual você já tem acesso) e o aplicativo reproduz e organiza esse conteúdo na sua TV.' },
            { p: 'Esta política explica, de forma verdadeira, quais dados o aplicativo manipula, onde ficam armazenados e como você pode excluí-los.' }
          ] },
          { h: '2. Dados que o aplicativo manipula', blocks: [
            { b: [
              'Dados de conexão que você digita: endereço do servidor, nome de usuário e senha da sua própria fonte de conteúdo.',
              'Registros locais de uso: favoritos, histórico de canais assistidos e progresso de reprodução (para retomar de onde parou).',
              'Preferências do aplicativo: qualidade preferida, tamanho do buffer, legendas e demais opções das Configurações.',
              'Cache local: catálogo, guia de programação (EPG) e trechos de mídia já reproduzidos, para uso mais rápido.'
            ] }
          ] },
          { h: '3. Dados que NÃO coletamos', blocks: [
            { b: [
              'Não coletamos dados de analytics, estatísticas de uso ou telemetria.',
              'Não exibimos publicidade e não usamos rastreadores.',
              'Não coletamos relatórios de falhas automatizados.',
              'Não acessamos sua localização, contatos, fotos ou arquivos pessoais.'
            ] }
          ] },
          { h: '4. Como os dados são utilizados', blocks: [
            { p: 'Os dados de conexão são usados exclusivamente para o aplicativo se comunicar com o servidor que você indicou e exibir o catálogo dele. Favoritos, histórico e progresso existem para melhorar sua experiência dentro do próprio aparelho. Para validar o acesso, o aplicativo também se comunica com o servidor GPTV (api.gptv.online), que registra a ativação e controla o período gratuito e a assinatura. A sua senha do painel Xtream nunca é enviada a esse servidor.' }
          ] },
          { h: '5. Armazenamento e segurança', blocks: [
            { b: [
              'Tudo fica armazenado apenas no armazenamento interno da sua TV, em área privada do aplicativo.',
              'Sua senha de conexão fica guardada apenas no aparelho e nunca é enviada ao backend GPTV — só ao painel Xtream que você indicou.',
              'Nenhuma senha, token ou chave é embutida no código do aplicativo.',
              'A comunicação acontece diretamente entre o aplicativo e o servidor que você indicou — necessário para autenticar e carregar o catálogo.'
            ] }
          ] },
          { h: '6. Compartilhamento com terceiros', blocks: [
            { p: 'Não compartilhamos nenhum dado. O tráfego de rede do aplicativo é a comunicação direta com o servidor de conteúdo que você mesmo configurou e com o servidor GPTV, apenas para validar o acesso e o pagamento. A escolha do servidor de conteúdo é sua e a segurança desse serviço é responsabilidade de quem o opera.' }
          ] },
          { h: '7. Retenção', blocks: [
            { p: 'Os dados permanecem no aparelho enquanto o aplicativo estiver instalado e as conexões salvas existirem. Não existe cópia em nuvem dos seus dados feita pelos desenvolvedores. O servidor GPTV guarda apenas o necessário para controlar o período gratuito e a assinatura.' }
          ] },
          { h: '8. Exclusão', blocks: [
            { p: 'Você pode apagar todos os dados locais a qualquer momento em Legal e Segurança › Apagar todos os meus dados. Desinstalar o aplicativo também remove todos os dados armazenados.' }
          ] },
          { h: '9. Direitos do usuário', blocks: [
            { p: 'Como todos os dados ficam no seu aparelho, você tem controle total: pode consultá-los usando o próprio aplicativo, removê-los individualmente (favoritos, histórico) ou por completo (exclusão total ou desinstalação).' }
          ] },
          { h: '10. Contato', blocks: [
            { p: 'Dúvidas sobre esta política: suporte via Telegram em https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'termos', updated: '10 de dezembro de 2026', version: '1.0',
        sections: [
          { h: '1. Aceitação', blocks: [
            { p: 'Ao instalar e utilizar o GPTV, você concorda com estes Termos de Uso. Se não concordar, não utilize o aplicativo.' }
          ] },
          { h: '2. Finalidade do aplicativo', blocks: [
            { p: 'O GPTV é um aplicativo de reprodução e gerenciamento de conteúdo fornecido pelo próprio usuário. O aplicativo não fornece listas de reprodução, canais, filmes ou séries. O usuário é responsável por utilizar apenas fontes e conteúdos para os quais possua autorização ou direitos de acesso.' }
          ] },
          { h: '3. O que o GPTV não fornece', blocks: [
            { b: [
              'O GPTV não fornece listas de reprodução.',
              'O GPTV não fornece canais, filmes ou séries.',
              'O GPTV não fornece credenciais de terceiros.',
              'O GPTV não hospeda, não armazena e não distribui conteúdo audiovisual.',
              'O GPTV não comercializa conteúdo audiovisual de terceiros.',
              'O GPTV não recomenda, indica ou disponibiliza fontes de conteúdo.'
            ] }
          ] },
          { h: '4. Responsabilidade do usuário', blocks: [
            { b: [
              'Utilizar somente fontes de conteúdo legítimas, às quais tenha direito de acesso.',
              'Manter em dia sua relação com o fornecedor da sua fonte de conteúdo.',
              'Não utilizar o GPTV para violar direitos autorais ou qualquer legislação aplicável.',
              'Não utilizar o aplicativo para distribuir, revender ou compartilhar conteúdo não autorizado.'
            ] }
          ] },
          { h: '5. Conteúdo de terceiros', blocks: [
            { p: 'Todo o conteúdo exibido pelo GPTV vem do servidor que você configurou. O GPTV não hospeda, não controla, não verifica e não se responsabiliza por esse conteúdo, pela sua disponibilidade ou pela sua legalidade.' }
          ] },
          { h: '6. Propriedade intelectual', blocks: [
            { p: 'O aplicativo GPTV, sua marca e seu design pertencem aos seus desenvolvedores. Marcas, logotipos e conteúdos exibidos através das fontes configuradas pelo usuário pertencem aos respectivos titulares. O GPTV não deve ser utilizado para burlar medidas de proteção ou acessar conteúdo sem autorização.' }
          ] },
          { h: '7. Comportamento proibido', blocks: [
            { b: [
              'Usar o aplicativo com fontes ilegais ou não autorizadas.',
              'Revender, sublicenciar ou redistribuir o aplicativo sem permissão.',
              'Tentar reverter engenharia para extrair credenciais de terceiros.',
              'Utilizar o aplicativo para fins ilícitos.'
            ] }
          ] },
          { h: '8. Assinatura mensal', blocks: [
            { p: 'Após o período gratuito de 15 dias (modo Xtream), a assinatura mensal mantém o seu acesso liberado. O pagamento é feito dentro do aplicativo, via Pix (Paggone), e o acesso é liberado automaticamente após a confirmação. Quem entra com um código GPTV válido tem acesso completo e não é cobrado. Detalhes em: Legal e Segurança › Política de Pagamentos.' },
            { p: 'Licença e período de teste: usuários que conectam a própria lista (Xtream) têm um período de teste gratuito de 15 dias, contado pelo servidor do GPTV a partir da primeira ativação válida no aparelho. A licença do aplicativo é independente do conteúdo: a assinatura refere-se ao aplicativo e ao acesso, e não ao fornecimento de listas, canais, filmes, séries ou credenciais.' }
          ] },
          { h: '9. Suspensão e encerramento', blocks: [
            { p: 'Você pode encerrar o uso a qualquer momento desinstalando o aplicativo e apagando seus dados locais. Podemos atualizar, limitar ou descontinuar funcionalidades do aplicativo, comunicando da melhor forma possível dentro do produto.' }
          ] },
          { h: '10. Limitação de responsabilidade', blocks: [
            { p: 'O GPTV é fornecido "no estado em que se encontra", sem garantias de funcionamento ininterrupto ou livre de erros. Na extensão máxima permitida pela lei, os desenvolvedores não respondem por danos decorrentes do uso do aplicativo ou das fontes configuradas pelo usuário.' }
          ] },
          { h: '11. Atualizações e contato', blocks: [
            { p: 'Estes termos podem ser atualizados; a versão vigente fica sempre disponível nesta tela. Dúvidas: suporte via Telegram em https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'pagamentos', updated: '10 de dezembro de 2026', version: '1.0',
        sections: [
          { h: '1. Visão geral', blocks: [
            { p: 'Toda cobrança do GPTV é feita dentro do aplicativo, via Pix, pelo Paggone. O aplicativo não coleta dados de cartão e não possui página de pagamento própria. O período de teste gratuito (15 dias, para quem conecta a própria lista Xtream) é contado pelo servidor; quem entra com um código GPTV válido tem acesso completo sem cobrança.' }
          ] },
          { h: '2. O que você paga', blocks: [
            { b: [
              'Assinatura mensal: acesso completo a canais ao vivo, filmes e séries enquanto a assinatura estiver válida.',
              'O pagamento é feito por Pix, gerado na tela de assinatura, com QR Code e código copia e cola.',
              'Não há débito automático: cada mês é pago com um novo Pix gerado no aplicativo.'
            ] }
          ] },
          { h: '3. Quem cobra e quando', blocks: [
            { p: 'A cobrança é feita pelo Paggone, no momento em que você gera o Pix na tela de assinatura. O valor exibido na tela vem do servidor GPTV e pode variar conforme o plano vigente. O acesso é liberado automaticamente assim que o pagamento é confirmado.' }
          ] },
          { h: '4. Renovação e cancelamento', blocks: [
            { p: 'A assinatura vale pelo período pago. Ao terminar, o acesso é pausado até um novo pagamento — basta gerar um novo Pix na tela de assinatura. Como não há débito automático, não é preciso cancelar nada: se você não pagar o próximo mês, nenhuma nova cobrança acontece.' }
          ] },
          { h: '5. Reembolsos', blocks: [
            { p: 'Reembolsos seguem as regras do Pix e do Paggone. Se você pagou e o acesso não foi liberado, fale com o suporte pelo Telegram em https://t.me/gpsuporte, com o comprovante do pagamento.' }
          ] },
          { h: '6. Período gratuito', blocks: [
            { p: 'Quem conecta a própria lista (Xtream) tem 15 dias grátis, contados pelo servidor a partir da primeira ativação válida no aparelho. Ao fim do período, o aplicativo abre a tela de pagamento. Quem entra com um código GPTV válido não passa pelo período gratuito: tem acesso completo sem cobrança.' }
          ] },
          { h: '7. Impostos', blocks: [
            { p: 'Impostos aplicáveis, quando existirem, já estão incluídos no valor exibido na tela de assinatura.' }
          ] },
          { h: '8. Suporte', blocks: [
            { p: 'Dúvidas sobre pagamentos: suporte via Telegram em https://t.me/gpsuporte. Cobranças e confirmações são processadas pelo Paggone.' }
          ] }
        ]
      },
      {
        id: 'seguranca', updated: '10 de dezembro de 2026', version: '1.0',
        sections: [
          { h: '1. Proteção de credenciais', blocks: [
            { b: [
              'A senha da sua fonte de conteúdo fica armazenada apenas no seu aparelho, na área privada do aplicativo.',
              'Nenhuma senha, token ou chave é embutida no código do aplicativo.',
              'Credenciais não são gravadas em logs nem em arquivos abertos.'
            ] }
          ] },
          { h: '2. Armazenamento', blocks: [
            { p: 'Todos os dados ficam no armazenamento interno privado do aplicativo, acessível somente pelo próprio sistema em nome do GPTV. Nada é salvo em armazenamento compartilhado ou nuvem.' }
          ] },
          { h: '3. Comunicação em rede', blocks: [
            { p: 'O aplicativo se comunica apenas com o servidor de conteúdo que você configurou e com o servidor GPTV, para validar o acesso e o pagamento. Quando o servidor oferecer conexão segura (HTTPS), ela é utilizada; muitos servidores de listas operam com conexão não criptografada (HTTP), e nesse caso a proteção do tráfego depende do servidor escolhido — avalie a confiança na fonte que você utiliza.' }
          ] },
          { h: '4. Superfície mínima', blocks: [
            { p: 'O GPTV não coleta telemetria e não incorpora SDKs de analytics, publicidade ou rastreamento. Quanto menos dados circulam, menor a superfície de ataque.' }
          ] },
          { h: '5. Atualizações', blocks: [
            { p: 'Mantenha o aplicativo sempre atualizado pela loja de aplicativos da Samsung: as atualizações podem incluir correções de segurança.' }
          ] },
          { h: '6. Comunicação de vulnerabilidades', blocks: [
            { p: 'Encontrou uma falha de segurança? Reporte de forma responsável pelo Telegram em https://t.me/gpsuporte. Estamos comprometidos em analisar e corrigir rapidamente.' }
          ] }
        ]
      },
      {
        id: 'listas', updated: '10 de dezembro de 2026', version: '1.0',
        sections: [
          { h: '1. O que o GPTV é', blocks: [
            { p: 'O GPTV é um aplicativo de reprodução e gerenciamento de conteúdo fornecido pelo próprio usuário. O aplicativo não fornece listas de reprodução, canais, filmes ou séries. O usuário é responsável por utilizar apenas fontes e conteúdos para os quais possua autorização ou direitos de acesso.' }
          ] },
          { h: '2. O que o GPTV não fornece', blocks: [
            { b: [
              'O GPTV não fornece listas de reprodução.',
              'O GPTV não fornece canais, filmes ou séries.',
              'O GPTV não fornece credenciais de terceiros.',
              'O GPTV não hospeda, não armazena e não distribui conteúdo audiovisual.',
              'O GPTV não comercializa conteúdo audiovisual de terceiros.',
              'O GPTV não recomenda, indica ou disponibiliza fontes de conteúdo.'
            ] }
          ] },
          { h: '3. O que você precisa para usar', blocks: [
            { p: 'Você precisa ter uma fonte de conteúdo compatível à qual já tenha direito de acesso (por exemplo, contratada por você junto a um provedor). Os dados dessa fonte são digitados por você na tela de conexão do aplicativo e ficam armazenados apenas no seu aparelho.' }
          ] },
          { h: '4. Sua responsabilidade', blocks: [
            { p: 'Utilize o GPTV somente com fontes legítimas e autorizadas. Não utilize o aplicativo para acessar, distribuir ou compartilhar conteúdo sem autorização dos detentores de direitos.' }
          ] },
          { h: '5. Suporte', blocks: [
            { p: 'Dúvidas sobre o funcionamento do aplicativo: suporte via Telegram em https://t.me/gpsuporte.' }
          ] }
        ]
      }
    ],
    'en': [
      {
        id: 'privacidade', updated: 'December 10, 2026', version: '1.0',
        sections: [
          { h: '1. Introduction', blocks: [
            { p: 'GPTV is an app for playing and managing content provided by the user: you connect your own compatible content source (for example, an Xtream Codes server you already have access to) and the app plays and organizes that content on your TV.' },
            { p: 'This policy truthfully explains which data the app handles, where it is stored, and how you can delete it.' }
          ] },
          { h: '2. Data the app handles', blocks: [
            { b: [
              'Connection details you type in: server address, username and password for your own content source.',
              'Local usage records: favorites, history of watched channels and playback progress (to resume where you left off).',
              'App preferences: preferred quality, buffer size, subtitles and the other options in Settings.',
              'Local cache: catalog, programme guide (EPG) and media fragments already played, for faster use.'
            ] }
          ] },
          { h: '3. Data we do NOT collect', blocks: [
            { b: [
              'We do not collect analytics, usage statistics or telemetry.',
              'We do not show advertising and we do not use trackers.',
              'We do not collect automated crash reports.',
              'We do not access your location, contacts, photos or personal files.'
            ] }
          ] },
          { h: '4. How data is used', blocks: [
            { p: 'Connection details are used exclusively for the app to communicate with the server you indicated and to show its catalog. Favorites, history and progress exist to improve your experience on the device itself. To validate access, the app also talks to the GPTV server (api.gptv.online), which records the activation and controls the free trial and the subscription. Your Xtream panel password is never sent to that server.' }
          ] },
          { h: '5. Storage and security', blocks: [
            { b: [
              'Everything is stored only in your TV’s internal storage, in the app’s private area.',
              'Your connection password stays on the device only and is never sent to the GPTV backend — only to the Xtream panel you indicated.',
              'No password, token or key is embedded in the app’s code.',
              'Communication happens directly between the app and the server you indicated — as needed to authenticate and load the catalog.'
            ] }
          ] },
          { h: '6. Sharing with third parties', blocks: [
            { p: 'We do not share any data. The app’s network traffic is direct communication with the content server you configured yourself and with the GPTV server, only to validate access and payment. Choosing the content server is up to you, and the security of that service is the responsibility of whoever operates it.' }
          ] },
          { h: '7. Retention', blocks: [
            { p: 'Data stays on the device while the app is installed and the saved connections exist. The developers keep no cloud copy of your data. The GPTV server keeps only what is needed to control the free trial and the subscription.' }
          ] },
          { h: '8. Deletion', blocks: [
            { p: 'You can erase all local data at any time in Legal & Security › Erase all my data. Uninstalling the app also removes all stored data.' }
          ] },
          { h: '9. User rights', blocks: [
            { p: 'As all data stays on your device, you have full control: you can view it using the app itself, remove items individually (favorites, history) or remove everything (full erase or uninstall).' }
          ] },
          { h: '10. Contact', blocks: [
            { p: 'Questions about this policy: support via Telegram at https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'termos', updated: 'December 10, 2026', version: '1.0',
        sections: [
          { h: '1. Acceptance', blocks: [
            { p: 'By installing and using GPTV, you agree to these Terms of Use. If you do not agree, do not use the app.' }
          ] },
          { h: '2. Purpose of the app', blocks: [
            { p: 'GPTV is an app for playing and managing content provided by the user. The app does not provide playlists, channels, movies or series. The user is responsible for using only sources and content for which they hold authorization or access rights.' }
          ] },
          { h: '3. What GPTV does not provide', blocks: [
            { b: [
              'GPTV does not provide playlists.',
              'GPTV does not provide channels, movies or series.',
              'GPTV does not provide third-party credentials.',
              'GPTV does not host, store or distribute audiovisual content.',
              'GPTV does not sell third-party audiovisual content.',
              'GPTV does not recommend, suggest or make content sources available.'
            ] }
          ] },
          { h: '4. User responsibility', blocks: [
            { b: [
              'Use only legitimate content sources to which you have right of access.',
              'Keep your relationship with your content source provider up to date.',
              'Do not use GPTV to infringe copyright or any applicable law.',
              'Do not use the app to distribute, resell or share unauthorized content.'
            ] }
          ] },
          { h: '5. Third-party content', blocks: [
            { p: 'All content shown by GPTV comes from the server you configured. GPTV does not host, control, verify or take responsibility for that content, its availability or its legality.' }
          ] },
          { h: '6. Intellectual property', blocks: [
            { p: 'The GPTV app, its brand and its design belong to its developers. Brands, logos and content shown through user-configured sources belong to their respective owners. GPTV must not be used to circumvent protection measures or to access content without authorization.' }
          ] },
          { h: '7. Prohibited conduct', blocks: [
            { b: [
              'Using the app with illegal or unauthorized sources.',
              'Reselling, sublicensing or redistributing the app without permission.',
              'Attempting to reverse-engineer the app to extract third-party credentials.',
              'Using the app for unlawful purposes.'
            ] }
          ] },
          { h: '8. Monthly subscription', blocks: [
            { p: 'After the 15-day free period (Xtream mode), the monthly subscription keeps your access active. Payment is made inside the app, via Pix (Paggone), and access is released automatically after confirmation. Anyone who signs in with a valid GPTV code has full access and is not charged. Details in: Legal & Security › Payments Policy.' },
            { p: 'Licence and trial period: users who connect their own list (Xtream) get a 15-day free trial, counted by the GPTV server from the first valid activation on the device. The app licence is independent of content: the subscription covers the app and access, not the supply of lists, channels, movies, series or credentials.' }
          ] },
          { h: '9. Suspension and termination', blocks: [
            { p: 'You can stop using the app at any time by uninstalling it and erasing your local data. We may update, limit or discontinue app features, communicating as best we can inside the product.' }
          ] },
          { h: '10. Limitation of liability', blocks: [
            { p: 'GPTV is provided "as is", without warranties of uninterrupted or error-free operation. To the maximum extent permitted by law, the developers are not liable for damages arising from use of the app or of the sources configured by the user.' }
          ] },
          { h: '11. Updates and contact', blocks: [
            { p: 'These terms may be updated; the current version is always available on this screen. Questions: support via Telegram at https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'pagamentos', updated: 'December 10, 2026', version: '1.0',
        sections: [
          { h: '1. Overview', blocks: [
            { p: 'All GPTV charges are made inside the app, via Pix, through Paggone. The app does not collect card details and has no payment page of its own. The free trial period (15 days, for those who connect their own Xtream list) is counted by the server; anyone who signs in with a valid GPTV code has full access at no charge.' }
          ] },
          { h: '2. What you pay for', blocks: [
            { b: [
              'Monthly subscription: full access to live channels, movies and series while the subscription is valid.',
              'Payment is made by Pix, generated on the subscription screen, with a QR Code and a copy-and-paste code.',
              'There is no automatic debit: each month is paid with a new Pix generated in the app.'
            ] }
          ] },
          { h: '3. Who charges and when', blocks: [
            { p: 'Charges are made by Paggone, at the moment you generate the Pix on the subscription screen. The amount shown on screen comes from the GPTV server and may vary with the current plan. Access is released automatically as soon as the payment is confirmed.' }
          ] },
          { h: '4. Renewal and cancellation', blocks: [
            { p: 'The subscription is valid for the paid period. When it ends, access is paused until a new payment — just generate a new Pix on the subscription screen. As there is no automatic debit, there is nothing to cancel: if you do not pay the next month, no new charge happens.' }
          ] },
          { h: '5. Refunds', blocks: [
            { p: 'Refunds follow the rules of Pix and Paggone. If you paid and access was not released, contact support via Telegram at https://t.me/gpsuporte, with proof of payment.' }
          ] },
          { h: '6. Free period', blocks: [
            { p: 'Anyone who connects their own list (Xtream) gets 15 days free, counted by the server from the first valid activation on the device. When the period ends, the app opens the payment screen. Anyone who signs in with a valid GPTV code skips the free period: they have full access at no charge.' }
          ] },
          { h: '7. Taxes', blocks: [
            { p: 'Applicable taxes, when they exist, are already included in the amount shown on the subscription screen.' }
          ] },
          { h: '8. Support', blocks: [
            { p: 'Questions about payments: support via Telegram at https://t.me/gpsuporte. Charges and confirmations are processed by Paggone.' }
          ] }
        ]
      },
      {
        id: 'seguranca', updated: 'December 10, 2026', version: '1.0',
        sections: [
          { h: '1. Credential protection', blocks: [
            { b: [
              'Your content source password is stored only on your device, in the app’s private area.',
              'No password, token or key is embedded in the app’s code.',
              'Credentials are not written to logs or open files.'
            ] }
          ] },
          { h: '2. Storage', blocks: [
            { p: 'All data stays in the app’s private internal storage, accessible only by the operating system itself on behalf of GPTV. Nothing is saved to shared storage or the cloud.' }
          ] },
          { h: '3. Network communication', blocks: [
            { p: 'The app communicates only with the content server you configured and with the GPTV server, to validate access and payment. When the server offers a secure connection (HTTPS), it is used; many list servers operate over unencrypted connections (HTTP), and in that case traffic protection depends on the server chosen — consider how much you trust the source you use.' }
          ] },
          { h: '4. Minimal surface', blocks: [
            { p: 'GPTV does not collect telemetry and does not include analytics, advertising or tracking SDKs. The less data circulates, the smaller the attack surface.' }
          ] },
          { h: '5. Updates', blocks: [
            { p: 'Always keep the app updated through the Samsung app store: updates may include security fixes.' }
          ] },
          { h: '6. Reporting vulnerabilities', blocks: [
            { p: 'Found a security flaw? Report it responsibly via Telegram at https://t.me/gpsuporte. We are committed to reviewing and fixing it quickly.' }
          ] }
        ]
      },
      {
        id: 'listas', updated: 'December 10, 2026', version: '1.0',
        sections: [
          { h: '1. What GPTV is', blocks: [
            { p: 'GPTV is an app for playing and managing content provided by the user. The app does not provide playlists, channels, movies or series. The user is responsible for using only sources and content for which they hold authorization or access rights.' }
          ] },
          { h: '2. What GPTV does not provide', blocks: [
            { b: [
              'GPTV does not provide playlists.',
              'GPTV does not provide channels, movies or series.',
              'GPTV does not provide third-party credentials.',
              'GPTV does not host, store or distribute audiovisual content.',
              'GPTV does not sell third-party audiovisual content.',
              'GPTV does not recommend, suggest or make content sources available.'
            ] }
          ] },
          { h: '3. What you need to use it', blocks: [
            { p: 'You need a compatible content source to which you already have right of access (for example, one you contracted from a provider). That source’s details are typed by you on the app’s connection screen and are stored only on your device.' }
          ] },
          { h: '4. Your responsibility', blocks: [
            { p: 'Use GPTV only with legitimate, authorized sources. Do not use the app to access, distribute or share content without authorization from the rights holders.' }
          ] },
          { h: '5. Support', blocks: [
            { p: 'Questions about how the app works: support via Telegram at https://t.me/gpsuporte.' }
          ] }
        ]
      }
    ],
    'es': [
      {
        id: 'privacidade', updated: '10 de diciembre de 2026', version: '1.0',
        sections: [
          { h: '1. Introducción', blocks: [
            { p: 'GPTV es una aplicación para reproducir y gestionar contenido proporcionado por el propio usuario: conectas tu propia fuente de contenido compatible (por ejemplo, un servidor Xtream Codes al que ya tienes acceso) y la aplicación reproduce y organiza ese contenido en tu televisor.' },
            { p: 'Esta política explica, con veracidad, qué datos maneja la aplicación, dónde se almacenan y cómo puedes eliminarlos.' }
          ] },
          { h: '2. Datos que maneja la aplicación', blocks: [
            { b: [
              'Datos de conexión que escribes: dirección del servidor, nombre de usuario y contraseña de tu propia fuente de contenido.',
              'Registros locales de uso: favoritos, historial de canales vistos y progreso de reproducción (para retomar donde lo dejaste).',
              'Preferencias de la aplicación: calidad preferida, tamaño del búfer, subtítulos y demás opciones de Configuración.',
              'Caché local: catálogo, guía de programación (EPG) y fragmentos de medios ya reproducidos, para un uso más rápido.'
            ] }
          ] },
          { h: '3. Datos que NO recopilamos', blocks: [
            { b: [
              'No recopilamos datos de analítica, estadísticas de uso ni telemetría.',
              'No mostramos publicidad ni usamos rastreadores.',
              'No recopilamos informes automáticos de fallos.',
              'No accedemos a tu ubicación, contactos, fotos ni archivos personales.'
            ] }
          ] },
          { h: '4. Cómo se usan los datos', blocks: [
            { p: 'Los datos de conexión se usan exclusivamente para que la aplicación se comunique con el servidor que indicaste y muestre su catálogo. Los favoritos, el historial y el progreso existen para mejorar tu experiencia dentro del propio dispositivo. Para validar el acceso, la aplicación también se comunica con el servidor de GPTV (api.gptv.online), que registra la activación y controla el período gratuito y la suscripción. Tu contraseña del panel Xtream nunca se envía a ese servidor.' }
          ] },
          { h: '5. Almacenamiento y seguridad', blocks: [
            { b: [
              'Todo queda almacenado únicamente en el almacenamiento interno de tu televisor, en el área privada de la aplicación.',
              'Tu contraseña de conexión queda guardada solo en el dispositivo y nunca se envía al backend de GPTV, solo al panel Xtream que indicaste.',
              'Ninguna contraseña, token o clave está incrustada en el código de la aplicación.',
              'La comunicación ocurre directamente entre la aplicación y el servidor que indicaste, lo necesario para autenticar y cargar el catálogo.'
            ] }
          ] },
          { h: '6. Compartir con terceros', blocks: [
            { p: 'No compartimos ningún dato. El tráfico de red de la aplicación es la comunicación directa con el servidor de contenido que tú mismo configuraste y con el servidor de GPTV, solo para validar el acceso y el pago. La elección del servidor de contenido es tuya, y la seguridad de ese servicio es responsabilidad de quien lo opera.' }
          ] },
          { h: '7. Retención', blocks: [
            { p: 'Los datos permanecen en el dispositivo mientras la aplicación esté instalada y existan las conexiones guardadas. Los desarrolladores no hacen ninguna copia en la nube de tus datos. El servidor de GPTV guarda solo lo necesario para controlar el período gratuito y la suscripción.' }
          ] },
          { h: '8. Eliminación', blocks: [
            { p: 'Puedes borrar todos los datos locales en cualquier momento en Legal y Seguridad › Borrar todos mis datos. Desinstalar la aplicación también elimina todos los datos almacenados.' }
          ] },
          { h: '9. Derechos del usuario', blocks: [
            { p: 'Como todos los datos quedan en tu dispositivo, tienes el control total: puedes consultarlos usando la propia aplicación, eliminarlos individualmente (favoritos, historial) o por completo (borrado total o desinstalación).' }
          ] },
          { h: '10. Contacto', blocks: [
            { p: 'Dudas sobre esta política: soporte por Telegram en https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'termos', updated: '10 de diciembre de 2026', version: '1.0',
        sections: [
          { h: '1. Aceptación', blocks: [
            { p: 'Al instalar y utilizar GPTV, aceptas estos Términos de Uso. Si no estás de acuerdo, no utilices la aplicación.' }
          ] },
          { h: '2. Finalidad de la aplicación', blocks: [
            { p: 'GPTV es una aplicación para reproducir y gestionar contenido proporcionado por el propio usuario. La aplicación no proporciona listas de reproducción, canales, películas ni series. El usuario es responsable de utilizar solo fuentes y contenidos para los que tenga autorización o derechos de acceso.' }
          ] },
          { h: '3. Lo que GPTV no proporciona', blocks: [
            { b: [
              'GPTV no proporciona listas de reproducción.',
              'GPTV no proporciona canales, películas ni series.',
              'GPTV no proporciona credenciales de terceros.',
              'GPTV no aloja, almacena ni distribuye contenido audiovisual.',
              'GPTV no comercializa contenido audiovisual de terceros.',
              'GPTV no recomienda, indica ni pone a disposición fuentes de contenido.'
            ] }
          ] },
          { h: '4. Responsabilidad del usuario', blocks: [
            { b: [
              'Utilizar solo fuentes de contenido legítimas, a las que tenga derecho de acceso.',
              'Mantener al día su relación con el proveedor de su fuente de contenido.',
              'No utilizar GPTV para violar derechos de autor ni ninguna legislación aplicable.',
              'No utilizar la aplicación para distribuir, revender o compartir contenido no autorizado.'
            ] }
          ] },
          { h: '5. Contenido de terceros', blocks: [
            { p: 'Todo el contenido que muestra GPTV proviene del servidor que configuraste. GPTV no aloja, controla, verifica ni se responsabiliza de ese contenido, de su disponibilidad ni de su legalidad.' }
          ] },
          { h: '6. Propiedad intelectual', blocks: [
            { p: 'La aplicación GPTV, su marca y su diseño pertenecen a sus desarrolladores. Las marcas, logotipos y contenidos mostrados a través de las fuentes configuradas por el usuario pertenecen a sus respectivos titulares. GPTV no debe utilizarse para eludir medidas de protección ni para acceder a contenido sin autorización.' }
          ] },
          { h: '7. Conducta prohibida', blocks: [
            { b: [
              'Usar la aplicación con fuentes ilegales o no autorizadas.',
              'Revender, sublicenciar o redistribuir la aplicación sin permiso.',
              'Intentar hacer ingeniería inversa para extraer credenciales de terceros.',
              'Utilizar la aplicación con fines ilícitos.'
            ] }
          ] },
          { h: '8. Suscripción mensual', blocks: [
            { p: 'Tras el período gratuito de 15 días (modo Xtream), la suscripción mensual mantiene tu acceso activo. El pago se realiza dentro de la aplicación, vía Pix (Paggone), y el acceso se libera automáticamente tras la confirmación. Quien entra con un código GPTV válido tiene acceso completo y no paga nada. Detalles en: Legal y Seguridad › Política de Pagos.' },
            { p: 'Licencia y período de prueba: los usuarios que conectan su propia lista (Xtream) tienen un período de prueba gratuito de 15 días, contado por el servidor de GPTV desde la primera activación válida en el dispositivo. La licencia de la aplicación es independiente del contenido: la suscripción se refiere a la aplicación y al acceso, y no al suministro de listas, canales, películas, series o credenciales.' }
          ] },
          { h: '9. Suspensión y finalización', blocks: [
            { p: 'Puedes dejar de usar la aplicación en cualquier momento desinstalándola y borrando tus datos locales. Podemos actualizar, limitar o discontinuar funciones de la aplicación, comunicándolo de la mejor forma posible dentro del producto.' }
          ] },
          { h: '10. Limitación de responsabilidad', blocks: [
            { p: 'GPTV se proporciona "tal cual", sin garantías de funcionamiento ininterrumpido o libre de errores. En la máxima medida permitida por la ley, los desarrolladores no responden por daños derivados del uso de la aplicación o de las fuentes configuradas por el usuario.' }
          ] },
          { h: '11. Actualizaciones y contacto', blocks: [
            { p: 'Estos términos pueden actualizarse; la versión vigente queda siempre disponible en esta pantalla. Dudas: soporte por Telegram en https://t.me/gpsuporte.' }
          ] }
        ]
      },
      {
        id: 'pagamentos', updated: '10 de diciembre de 2026', version: '1.0',
        sections: [
          { h: '1. Visión general', blocks: [
            { p: 'Todos los cobros de GPTV se realizan dentro de la aplicación, vía Pix, a través de Paggone. La aplicación no recopila datos de tarjetas y no tiene página de pago propia. El período de prueba gratuito (15 días, para quien conecta su propia lista Xtream) lo cuenta el servidor; quien entra con un código GPTV válido tiene acceso completo sin pagar.' }
          ] },
          { h: '2. Qué pagas', blocks: [
            { b: [
              'Suscripción mensual: acceso completo a canales en vivo, películas y series mientras la suscripción esté vigente.',
              'El pago se hace por Pix, generado en la pantalla de suscripción, con código QR y código de copia y pega.',
              'No hay débito automático: cada mes se paga con un nuevo Pix generado en la aplicación.'
            ] }
          ] },
          { h: '3. Quién cobra y cuándo', blocks: [
            { p: 'El cobro lo realiza Paggone, en el momento en que generas el Pix en la pantalla de suscripción. El importe mostrado en pantalla proviene del servidor de GPTV y puede variar según el plan vigente. El acceso se libera automáticamente en cuanto se confirma el pago.' }
          ] },
          { h: '4. Renovación y cancelación', blocks: [
            { p: 'La suscripción vale por el período pagado. Al terminar, el acceso queda en pausa hasta un nuevo pago; basta generar un nuevo Pix en la pantalla de suscripción. Como no hay débito automático, no hace falta cancelar nada: si no pagas el mes siguiente, no se produce ningún cobro nuevo.' }
          ] },
          { h: '5. Reembolsos', blocks: [
            { p: 'Los reembolsos siguen las reglas de Pix y de Paggone. Si pagaste y el acceso no se liberó, habla con soporte por Telegram en https://t.me/gpsuporte, con el comprobante del pago.' }
          ] },
          { h: '6. Período gratuito', blocks: [
            { p: 'Quien conecta su propia lista (Xtream) tiene 15 días gratis, contados por el servidor desde la primera activación válida en el dispositivo. Al final del período, la aplicación abre la pantalla de pago. Quien entra con un código GPTV válido no pasa por el período gratuito: tiene acceso completo sin pagar.' }
          ] },
          { h: '7. Impuestos', blocks: [
            { p: 'Los impuestos aplicables, cuando existan, ya están incluidos en el importe mostrado en la pantalla de suscripción.' }
          ] },
          { h: '8. Soporte', blocks: [
            { p: 'Dudas sobre pagos: soporte por Telegram en https://t.me/gpsuporte. Los cobros y las confirmaciones los procesa Paggone.' }
          ] }
        ]
      },
      {
        id: 'seguranca', updated: '10 de diciembre de 2026', version: '1.0',
        sections: [
          { h: '1. Protección de credenciales', blocks: [
            { b: [
              'La contraseña de tu fuente de contenido queda almacenada solo en tu dispositivo, en el área privada de la aplicación.',
              'Ninguna contraseña, token o clave está incrustada en el código de la aplicación.',
              'Las credenciales no se guardan en registros ni en archivos abiertos.'
            ] }
          ] },
          { h: '2. Almacenamiento', blocks: [
            { p: 'Todos los datos quedan en el almacenamiento interno privado de la aplicación, accesible solo por el propio sistema en nombre de GPTV. Nada se guarda en almacenamiento compartido ni en la nube.' }
          ] },
          { h: '3. Comunicación en red', blocks: [
            { p: 'La aplicación se comunica solo con el servidor de contenido que configuraste y con el servidor de GPTV, para validar el acceso y el pago. Cuando el servidor ofrece conexión segura (HTTPS), se utiliza; muchos servidores de listas operan con conexión sin cifrar (HTTP), y en ese caso la protección del tráfico depende del servidor elegido: valora la confianza en la fuente que utilizas.' }
          ] },
          { h: '4. Superficie mínima', blocks: [
            { p: 'GPTV no recopila telemetría ni incorpora SDK de analítica, publicidad o rastreo. Cuantos menos datos circulan, menor es la superficie de ataque.' }
          ] },
          { h: '5. Actualizaciones', blocks: [
            { p: 'Mantén la aplicación siempre actualizada desde la tienda de aplicaciones de Samsung: las actualizaciones pueden incluir correcciones de seguridad.' }
          ] },
          { h: '6. Comunicación de vulnerabilidades', blocks: [
            { p: '¿Encontraste una falla de seguridad? Repórtala de forma responsable por Telegram en https://t.me/gpsuporte. Estamos comprometidos a analizarla y corregirla rápidamente.' }
          ] }
        ]
      },
      {
        id: 'listas', updated: '10 de diciembre de 2026', version: '1.0',
        sections: [
          { h: '1. Qué es GPTV', blocks: [
            { p: 'GPTV es una aplicación para reproducir y gestionar contenido proporcionado por el propio usuario. La aplicación no proporciona listas de reproducción, canales, películas ni series. El usuario es responsable de utilizar solo fuentes y contenidos para los que tenga autorización o derechos de acceso.' }
          ] },
          { h: '2. Lo que GPTV no proporciona', blocks: [
            { b: [
              'GPTV no proporciona listas de reproducción.',
              'GPTV no proporciona canales, películas ni series.',
              'GPTV no proporciona credenciales de terceros.',
              'GPTV no aloja, almacena ni distribuye contenido audiovisual.',
              'GPTV no comercializa contenido audiovisual de terceros.',
              'GPTV no recomienda, indica ni pone a disposición fuentes de contenido.'
            ] }
          ] },
          { h: '3. Qué necesitas para usarla', blocks: [
            { p: 'Necesitas una fuente de contenido compatible a la que ya tengas derecho de acceso (por ejemplo, contratada por ti con un proveedor). Los datos de esa fuente los escribes tú en la pantalla de conexión de la aplicación y quedan almacenados solo en tu dispositivo.' }
          ] },
          { h: '4. Tu responsabilidad', blocks: [
            { p: 'Utiliza GPTV solo con fuentes legítimas y autorizadas. No utilices la aplicación para acceder, distribuir o compartir contenido sin autorización de los titulares de los derechos.' }
          ] },
          { h: '5. Soporte', blocks: [
            { p: 'Dudas sobre el funcionamiento de la aplicación: soporte por Telegram en https://t.me/gpsuporte.' }
          ] }
        ]
      }
    ]
  };

  global.Screens = global.Screens || {};
  global.Screens.legal = renderLegal;
  global.Screens.policy = renderPolicy;
})(typeof window !== 'undefined' ? window : this);
