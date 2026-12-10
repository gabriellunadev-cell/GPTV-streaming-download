/* GPTV Streaming — Samsung Tizen v0.1.0
 * Screens (core): splash, connect, code, xtream.
 * Cada função renderiza dentro da <section> correspondente (`.screen-body`).
 *
 * =====================================================================
 * FUNÇÕES QUE ESTE ARQUIVO ASSUME QUE EXISTEM (construtor B):
 *   ControlApi.authCode(code)            -> Promise<{ dnsList: [{url, priority}], ... }>
 *       POST /auth/code — resolve o código de 8 dígitos no backend.
 *   ControlApi.authCodeLink(payload)     -> Promise (best-effort, sem throw fatal)
 *       POST /auth/code/link — vincula installId ao código usado.
 *   ControlApi.authXtream(payload)       -> Promise<{ trial?: { justStarted, daysLeft }, ... }>
 *       POST /auth/xtream — registra o login Xtream e controla o trial.
 *   XtreamApi.normalizeBaseUrl(raw)      -> string
 *       Aceita host:porta, com/sem http(s), ou URL player_api.php colada.
 *   XtreamApi.login(baseUrl, username, password)
 *       -> Promise<{ auth, status, expDate, maxConnections, isTrial,
 *          username, server }> — autentica no painel Xtream.
 *       Rejeita com Error({ code: 'AUTH' | 'TRANSPORT' }) para distinguir
 *       falha de autenticação (para imediatamente) de falha de transporte
 *       (tenta o próximo DNS).
 *   License.check()                      -> Promise<{ ok, reason? }> (construtor B)
 *   Player.stop()                        -> void (construtor B)
 * =====================================================================
 * Chaves i18n usadas aqui: ver js/i18n.js (lista no cabeçalho).
 */
(function () {
  'use strict';

  function t(key, params) { return I18n.t(key, params); }
  function body(id) { return document.querySelector('#screen-' + id + ' .screen-body'); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function btn(label, cls, onClick, autofocus) {
    var b = el('button', 'btn ' + (cls || ''), label);
    b.setAttribute('data-focusable', '');
    if (autofocus) b.setAttribute('data-autofocus', '');
    b.addEventListener('click', onClick);
    return b;
  }
  function errorBox(msg) { var d = el('div', 'error-box', msg); d.setAttribute('role', 'alert'); return d; }
  function openExternal(url) {
    // Na TV não há navegador externo confiável: abre via tizen ApplicationControl
    // quando disponível; senão, mostra a URL para o usuário digitar no celular.
    try {
      if (window.tizen && tizen.application) {
        var req = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/view', url);
        tizen.application.launchAppControl(req, null, function () {}, function () {
          App.modal({ title: t('connect.help'), body: url });
        });
        return;
      }
    } catch (e) {}
    App.modal({ title: t('connect.help'), body: url });
  }

  /* ------------------------------------------------------------------ */
  /* Teclado virtual (dígitos + texto) por controle remoto              */
  /* ------------------------------------------------------------------ */

  /** Teclado numérico 0–9 + apagar, para o código de 8 dígitos. */
  function buildKeypad(onDigit, onBackspace) {
    var pad = el('div', 'keypad');
    ['1','2','3','4','5','6','7','8','9'].forEach(function (d) {
      var k = el('button', 'key', d);
      k.setAttribute('data-focusable', '');
      k.addEventListener('click', function () { onDigit(d); });
      pad.appendChild(k);
    });
    var del = el('button', 'key wide', '⌫');
    del.setAttribute('data-focusable', '');
    del.setAttribute('aria-label', t('common.delete'));
    del.addEventListener('click', onBackspace);
    pad.appendChild(del);
    var zero = el('button', 'key', '0');
    zero.setAttribute('data-focusable', '');
    zero.addEventListener('click', function () { onDigit('0'); });
    pad.appendChild(zero);
    var ok = el('button', 'key wide', 'OK');
    ok.setAttribute('data-focusable', '');
    ok.addEventListener('click', function () { onDigit('OK'); });
    pad.appendChild(ok);
    return pad;
  }

  /** Teclado alfabético simples para campos de texto (URL, usuário). */
  function buildKeyboard(inputEl, onDone) {
    var wrap = el('div', 'keyboard');
    var rows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
    rows.forEach(function (row) {
      var r = el('div', 'kb-row');
      row.split('').forEach(function (ch) {
        var k = el('button', 'kb-key', ch);
        k.setAttribute('data-focusable', '');
        k.addEventListener('click', function () { inputEl.value += ch; inputEl.focus(); });
        r.appendChild(k);
      });
      wrap.appendChild(r);
    });
    var actions = el('div', 'kb-row');
    var space = el('button', 'kb-key space', 'Espaço');
    space.setAttribute('data-focusable', '');
    space.addEventListener('click', function () { inputEl.value += ' '; });
    var del = el('button', 'kb-key action', '⌫');
    del.setAttribute('data-focusable', '');
    del.addEventListener('click', function () { inputEl.value = inputEl.value.slice(0, -1); });
    var done = el('button', 'kb-key action', '✓ ' + t('common.confirm'));
    done.setAttribute('data-focusable', '');
    done.addEventListener('click', function () { if (onDone) onDone(); });
    actions.appendChild(space); actions.appendChild(del); actions.appendChild(done);
    wrap.appendChild(actions);
    return wrap;
  }

  /* ------------------------------------------------------------------ */
  /* Splash                                                              */
  /* ------------------------------------------------------------------ */

  function splash() {
    // O progresso real é marcado por App.init/App.boot (js/splash.js);
    // aqui só fica o estado inicial, caso a splash seja reexibida.
    if (window.Splash) Splash.step('start', 'splash.stepStart');
    else {
      var status = document.getElementById('splash-status');
      if (status) status.textContent = t('app.preparing');
    }
  }

  /* ------------------------------------------------------------------ */
  /* Connect — dois modos + perfis salvos + ajuda                        */
  /* ------------------------------------------------------------------ */

  function connect() {
    var root = body('connect');
    root.innerHTML = '';

    var header = el('div', 'screen-header');
    var logo = el('div', 'logo');
    logo.innerHTML = '<div class="wordmark">GPTV <span>STREAMING</span></div>';
    var tag = el('div', 'tagline', t('app.slogan'));
    logo.appendChild(tag);
    header.appendChild(logo);
    root.appendChild(header);

    var titles = el('div', 'center');
    var col = el('div', 'col');
    col.style.alignItems = 'center';
    col.appendChild(el('h1', null, t('connect.title')));
    col.appendChild(el('p', 'lead', t('connect.subtitle')));
    titles.appendChild(col);
    root.appendChild(titles);

    var cards = el('div', 'connect-cards');
    var codeCard = el('div', 'card clickable accent-card');
    codeCard.setAttribute('data-focusable', '');
    codeCard.setAttribute('data-autofocus', '');
    codeCard.innerHTML = '<div class="card-icon">🔑</div><h3>' + t('connect.codeCardTitle') +
      '</h3><p>' + t('connect.codeCardDesc') + '</p>';
    codeCard.addEventListener('click', function () { App.show('code'); });
    var xtreamCard = el('div', 'card clickable');
    xtreamCard.setAttribute('data-focusable', '');
    xtreamCard.innerHTML = '<div class="card-icon">📺</div><h3>' + t('connect.xtreamCardTitle') +
      '</h3><p>' + t('connect.xtreamCardDesc') + '</p>';
    xtreamCard.addEventListener('click', function () { App.show('xtream'); });
    cards.appendChild(codeCard); cards.appendChild(xtreamCard);
    root.appendChild(cards);

    // Perfis salvos (troca rápida / excluir).
    var profiles = Store.getProfiles();
    if (profiles.length) {
      root.appendChild(el('h3', null, t('connect.savedProfiles')));
      var list = el('div', 'list');
      profiles.forEach(function (p) {
        var item = el('div', 'list-item');
        item.setAttribute('data-focusable', '');
        var av = el('div', 'avatar', (p.label || p.username || '?').charAt(0).toUpperCase());
        var meta = el('div', 'meta');
        meta.appendChild(el('div', 'name', p.label || p.username));
        meta.appendChild(el('div', 'sub', p.mode === 'code' ? t('connect.codeCardTitle') : t('connect.xtreamCardTitle')));
        var use = el('button', 'action', t('connect.switchProfile'));
        use.setAttribute('data-focusable', '');
        use.addEventListener('click', function (ev) {
          ev.stopPropagation();
          Store.setProfile(p.profile); Store.setSession(p.session);
          App.show('home', null, true);
        });
        var del = el('button', 'action', t('common.delete'));
        del.setAttribute('data-focusable', '');
        del.addEventListener('click', function (ev) {
          ev.stopPropagation();
          Store.setProfiles(Store.getProfiles().filter(function (x) { return x.id !== p.id; }));
          App.show('connect', null, true);
        });
        item.appendChild(av); item.appendChild(meta); item.appendChild(use); item.appendChild(del);
        item.addEventListener('click', function () { use.click(); });
        list.appendChild(item);
      });
      root.appendChild(list);
    }

    var help = el('div', 'help-links');
    help.appendChild(btn('Telegram', 'ghost', function () { openExternal(GPTV_CONFIG.support.telegramUrl); }));
    help.appendChild(btn('WhatsApp', 'ghost', function () { openExternal(GPTV_CONFIG.support.whatsappUrl); }));
    help.appendChild(btn(t('connect.partner'), 'ghost', function () { openExternal(GPTV_CONFIG.partnerUrl); }));
    root.appendChild(help);

    // Aviso legal — igual ao modelo Android (ConnectScreen): a GPTV não
    // fornece lista de reprodução; ela é responsabilidade do usuário.
    root.appendChild(el('p', 'small muted', t('connect.disclaimer')));

    // Teclas coloridas (iguais às do Android TV — TvShell.kt):
    // vermelho = voltar, verde = reproduzir, amarelo = buscar,
    // azul = histórico.
    root.appendChild(el('div', 'key-hints', ''));
    var hints = root.querySelector('.key-hints');
    hints.innerHTML = '<span><b>↑ ↓ ← →</b> navegar</span><span><b>OK</b> selecionar</span>' +
      '<span><span class="key-dot red"></span> ' + t('common.back') + '</span>' +
      '<span><span class="key-dot green"></span> ' + t('player.play') + '</span>' +
      '<span><span class="key-dot yellow"></span> ' + t('common.search') + '</span>' +
      '<span><span class="key-dot blue"></span> ' + t('history.title') + '</span>';
  }

  function saveProfileEntry(profile, session) {
    var list = Store.getProfiles();
    var label = profile.mode === 'code'
      ? (profile.code ? 'Código ' + profile.code : 'Código')
      : (profile.username + ' @ ' + (profile.baseUrl || '').replace(/^https?:\/\//, ''));
    var entry = {
      id: profile.mode + ':' + (profile.username || profile.code || Date.now()),
      label: label, mode: profile.mode,
      username: profile.username, profile: profile, session: session
    };
    var idx = list.findIndex(function (x) { return x.id === entry.id; });
    if (idx >= 0) list[idx] = entry; else list.unshift(entry);
    Store.setProfiles(list.slice(0, 5));
  }

  /* ------------------------------------------------------------------ */
  /* Code — código de 8 dígitos → DNS por prioridade → usuário/senha    */
  /* ------------------------------------------------------------------ */

  function code() {
    var root = body('code');
    root.innerHTML = '';
    var digits = '';
    var dnsList = [];
    var step = 'code'; // 'code' | 'credentials'

    var header = el('div', 'screen-header');
    header.appendChild(el('h2', null, t('code.title')));
    header.appendChild(btn('← ' + t('common.back'), 'ghost', function () { App.goBack(); }));
    root.appendChild(header);
    root.appendChild(el('p', 'lead', t('code.subtitle')));

    var statusBox = el('div');
    root.appendChild(statusBox);

    // Etapa 1 — código de 8 dígitos.
    var codeWrap = el('div', 'col');
    codeWrap.style.alignItems = 'center';
    var display = el('div', 'code-display');
    function paintDigits() {
      display.innerHTML = '';
      for (var i = 0; i < 8; i++) {
        var d = el('div', 'digit' + (digits[i] ? ' filled' : '') + (i === digits.length ? ' current' : ''), digits[i] || '');
        display.appendChild(d);
      }
    }
    paintDigits();
    codeWrap.appendChild(display);
    codeWrap.appendChild(buildKeypad(function (d) {
      if (d === 'OK') { submitCode(); return; }
      if (digits.length < 8) { digits += d; paintDigits(); if (digits.length === 8) submitCode(); }
    }, function () { digits = digits.slice(0, -1); paintDigits(); }));
    root.appendChild(codeWrap);

    // Etapa 2 — usuário/senha Xtream (após o código resolver os DNS).
    var credWrap = el('div', 'form');
    credWrap.style.display = 'none';
    var userField = el('div', 'field');
    userField.innerHTML = '<label>' + t('code.username') + '</label>';
    var userInput = el('input'); userInput.type = 'text';
    userInput.setAttribute('placeholder', t('code.usernamePlaceholder'));
    userInput.setAttribute('data-focusable', '');
    userField.appendChild(userInput);
    var passField = el('div', 'field');
    passField.innerHTML = '<label>' + t('code.password') + '</label>';
    var passInput = el('input'); passInput.type = 'password';
    passInput.setAttribute('placeholder', t('code.passwordPlaceholder'));
    passInput.setAttribute('data-focusable', '');
    passField.appendChild(passInput);
    var connectBtn = btn(t('code.linkAccount'), 'primary', submitCredentials, true);
    credWrap.appendChild(userField); credWrap.appendChild(passField); credWrap.appendChild(connectBtn);
    root.appendChild(credWrap);

    function setBusy(busy, msg) {
      statusBox.innerHTML = '';
      if (busy) {
        var b = el('div', 'buffering');
        b.innerHTML = '<div class="spinner"></div><p>' + (msg || t('common.loading')) + '</p>';
        statusBox.appendChild(b);
      }
    }
    function showError(msg) { statusBox.innerHTML = ''; statusBox.appendChild(errorBox(msg)); }

    function submitCode() {
      if (digits.length !== 8) { showError(t('code.invalidCode')); return; }
      setBusy(true, t('code.checking'));
      ControlApi.authCode(digits).then(function (res) {
        dnsList = (res && res.dnsList) || [];
        if (!dnsList.length) { showError(t('code.notFound')); return; }
        // Ordena por prioridade (menor primeiro) e vai para usuário/senha.
        dnsList.sort(function (a, b) { return (a.priority || 99) - (b.priority || 99); });
        step = 'credentials';
        setBusy(false);
        codeWrap.style.display = 'none';
        credWrap.style.display = 'flex';
        Focus.set(credWrap, userInput);
      }).catch(function (err) {
        showError(err && err.message ? err.message : t('code.notFound'));
        digits = ''; paintDigits();
      });
    }

    function submitCredentials() {
      var username = userInput.value.trim();
      var password = passInput.value;
      if (!username || !password) { showError(t('code.authFailed')); return; }
      setBusy(true, t('code.connecting'));
      // Failover: falha de transporte tenta o próximo DNS; falha de
      // autenticação para imediatamente. O DNS que conecta vira o ativo.
      var tried = [];
      function tryDns(i) {
        if (i >= dnsList.length) {
          showError(t('code.serverUnreachable'));
          return;
        }
        var base = XtreamApi.normalizeBaseUrl(dnsList[i].url);
        setBusy(true, t('code.tryingNextServer', { n: i + 1, total: dnsList.length }));
        XtreamApi.login(base, username, password).then(function (login) {
          if (!login || !login.auth) { showError(t('code.authFailed')); return; }
          var profile = {
            mode: 'code', code: digits, username: username, password: password,
            baseUrl: base,
            account: { status: login.status, expDate: login.expDate, maxConnections: login.maxConnections, isTrial: login.isTrial }
          };
          Store.setProfile(profile);
          Store.setSession({ mode: 'code', installId: Store.installId(), createdAt: Date.now() });
          saveProfileEntry(profile, Store.getSession());
          // Vinculação best-effort: não bloqueia a entrada se falhar.
          try {
            ControlApi.authCodeLink({ code: digits, installId: Store.installId() })
              .catch(function () {});
          } catch (e) {}
          App.startLicenseTimer(); // modo código: timer não agenda nada
          App.show('home', null, true);
        }).catch(function (err) {
          tried.push(base);
          if (err && (err.code === 'auth' || err.code === 'expired')) { showError(t('code.authFailed')); return; }
          tryDns(i + 1); // transporte: próximo DNS
        });
      }
      tryDns(0);
    }

    // Dígitos do controle remoto (48–57) alimentam o código diretamente.
    App.keyIntercept = function (keyCode) {
      if (step !== 'code') return false;
      if (keyCode >= 48 && keyCode <= 57) {
        if (digits.length < 8) { digits += String(keyCode - 48); paintDigits(); if (digits.length === 8) submitCode(); }
        return true;
      }
      return false;
    };
  }

  /* ------------------------------------------------------------------ */
  /* Xtream — URL + usuário + senha, trial de 15 dias                    */
  /* ------------------------------------------------------------------ */

  function xtream() {
    var root = body('xtream');
    root.innerHTML = '';

    var header = el('div', 'screen-header');
    header.appendChild(el('h2', null, t('xtream.title')));
    header.appendChild(btn('← ' + t('common.back'), 'ghost', function () { App.goBack(); }));
    root.appendChild(header);
    root.appendChild(el('p', 'lead', t('xtream.subtitle')));

    var statusBox = el('div');
    root.appendChild(statusBox);

    var form = el('div', 'form');
    function field(label, placeholder, type) {
      var f = el('div', 'field');
      f.innerHTML = '<label>' + label + '</label>';
      var input = el('input'); input.type = type || 'text';
      input.setAttribute('placeholder', placeholder);
      input.setAttribute('data-focusable', '');
      f.appendChild(input);
      form.appendChild(f);
      return input;
    }
    var urlInput = field(t('xtream.url'), t('xtream.urlPlaceholder'), 'text');
    urlInput.setAttribute('data-autofocus', '');
    var userInput = field(t('xtream.username'), '', 'text');
    var passInput = field(t('xtream.password'), '', 'password');
    form.appendChild(el('p', 'hint', t('xtream.urlPlaceholder')));
    var connectBtn = btn(t('xtream.connect'), 'primary', submit, false);
    form.appendChild(connectBtn);
    // "Testar conexão" (Android: ConnectScreen): valida URL+usuário+senha
    // no painel sem salvar perfil/sessão nem registrar o trial.
    var testBtn = btn(t('xtream.testConnection'), 'ghost', testConnection, false);
    form.appendChild(testBtn);
    form.appendChild(buildKeyboard(urlInput));
    root.appendChild(form);

    function setBusy(busy) {
      statusBox.innerHTML = '';
      if (busy) {
        var b = el('div', 'buffering');
        b.innerHTML = '<div class="spinner small"></div><p>' + t('xtream.connecting') + '</p>';
        statusBox.appendChild(b);
      }
    }
    function showError(msg) { statusBox.innerHTML = ''; statusBox.appendChild(errorBox(msg)); }

    var testing = false;

    function testOkText(login) {
      var text = t('xtream.testOk');
      var status = String(login.status || 'active').toLowerCase();
      text += ' \u00b7 ' + (status === 'active' ? t('xtream.testActive') : status);
      if (login.expDate > 0) {
        var when = new Date(login.expDate * 1000);
        var lang = 'pt-BR';
        try { lang = (global.I18n && (global.I18n.current || global.I18n.language)) || 'pt-BR'; } catch (e) {}
        text += t('xtream.testExpires', { date: when.toLocaleDateString(lang) });
      }
      if (login.maxConnections) {
        text += t('xtream.testConnections', { n: login.maxConnections });
      }
      return text;
    }

    function testConnection() {
      if (testing) return;
      var rawUrl = urlInput.value.trim();
      var username = userInput.value.trim();
      var password = passInput.value;
      if (!rawUrl || !username || !password) { showError(t('xtream.invalidUrl')); return; }
      var base;
      try { base = XtreamApi.normalizeBaseUrl(rawUrl); }
      catch (e) { showError(t('xtream.invalidUrl')); return; }
      testing = true;
      statusBox.innerHTML = '';
      var busy = el('div', 'buffering');
      busy.innerHTML = '<div class="spinner small"></div><p>' + t('xtream.testing') + '</p>';
      statusBox.appendChild(busy);
      XtreamApi.login(base, username, password).then(function (login) {
        testing = false;
        statusBox.innerHTML = '';
        var ok = el('div', 'success-box', testOkText(login));
        ok.setAttribute('role', 'status');
        statusBox.appendChild(ok);
      }).catch(function (err) {
        testing = false;
        if (err && (err.code === 'auth' || err.code === 'expired')) showError(t('xtream.authFailed'));
        else if (err && err.message) showError(err.message);
        else showError(t('common.networkError'));
      });
    }

    function submit() {
      var rawUrl = urlInput.value.trim();
      var username = userInput.value.trim();
      var password = passInput.value;
      if (!rawUrl || !username || !password) { showError(t('xtream.invalidUrl')); return; }
      var base;
      try { base = XtreamApi.normalizeBaseUrl(rawUrl); }
      catch (e) { showError(t('xtream.invalidUrl')); return; }
      setBusy(true);
      XtreamApi.login(base, username, password).then(function (login) {
        if (!login || !login.auth) { showError(t('xtream.authFailed')); return; }
        return ControlApi.authXtream({
          installId: Store.installId(), baseUrl: base, username: username
        }).then(function (auth) {
          var profile = {
            mode: 'xtream', baseUrl: base, username: username, password: password,
            account: { status: login.status, expDate: login.expDate, maxConnections: login.maxConnections, isTrial: login.isTrial },
            trial: auth && auth.trial ? auth.trial : null
          };
          Store.setProfile(profile);
          Store.setSession({
            mode: 'xtream', installId: Store.installId(),
            token: auth && auth.token, createdAt: Date.now()
          });
          saveProfileEntry(profile, Store.getSession());
          App.startLicenseTimer();
          App.show('home', null, true);
          // Boas-vindas do trial: uma única vez, só quando o trial começou agora.
          var trial = auth && auth.trial;
          if (trial && trial.justStarted && !Store.get('welcomeShown', false)) {
            Store.set('welcomeShown', true);
            setTimeout(function () {
              App.modal({
                title: t('xtream.welcomeTitle'),
                body: t('xtream.welcomeBody', { days: trial.daysLeft || GPTV_CONFIG.trialDays }),
                actions: [{ label: t('common.confirm'), primary: true }]
              });
            }, 400);
          }
        });
      }).catch(function (err) {
        if (err && (err.code === 'auth' || err.code === 'expired')) showError(t('xtream.authFailed'));
        else if (err && err.message) showError(err.message);
        else showError(t('common.networkError'));
      }).finally(function () { setBusy(false); });
    }
  }

  window.Screens = window.Screens || {};
  window.Screens.splash = splash;
  window.Screens.connect = connect;
  window.Screens.code = code;
  window.Screens.xtream = xtream;
})();
