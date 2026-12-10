/* GPTV Streaming for Samsung Tizen — v0.1.0
 *
 * Screens — payment & settings (construtor C)
 * ============================================================
 * GLOBAIS USADOS (definidos por outros módulos; assumidos aqui):
 *   I18n        — js/i18n.js: t(key, vars), setLanguage(lang), language
 *   Store       — js/storage.js: get(key), set(key, value),
 *                 getSettings(), setSettings(patch), getProfile(),
 *                 getSettings(), logout()
 *   Focus       — js/focus.js: navegação por controle remoto
 *   App         — js/app.js: show(screenId), goBack(), logout(), modal()
 *   LicenseGate — js/license.js: check(), trialRemainingDays(), current
 *   ParentalControl — js/parental.js: isEnabled(), setPin(),
 *                 changePin(), removePin() (PIN de 4 dígitos, com hash)
 *   Channels    — js/channels.js: catalog, loadCatalog(creds, force),
 *                 invalidateCatalog(), epgCache
 *   Epg         — js/channels.js: clearCache()
 *   Payment     — js/payment.js (neste pacote): createPix, startPolling,
 *                 stopPolling, cancel, copyCode, displayPrice, onChange
 *   GPTV_CONFIG — config.js: monthlyPrice (null = preço vem do backend),
 *                 partnerUrl ("https://parceiro.gptv.online"),
 *                 support: { telegramUrl?, whatsappUrl? },
 *                 qualities: ['AUTO', '1080p', '720p', '480p', '360p']
 *
 * Cada tela renderiza dentro da sua <section> (ids "screen-payment"
 * e "screen-settings", criadas pelo index.html do construtor A).
 * Se a section não existir, ela é criada dentro de #app.
 * Nenhum preço é inventado: sem valor do backend/config, a tela de
 * pagamento exibe "Consulte o valor no app" (payment.priceUnknown).
 *
 * Configurações — seções na mesma ordem do Android (SettingsScreen):
 *   Cache, EPG, Catálogo, Reprodução, Premium, Conta, Legal.
 * (A lista do Android tem uma seção a mais entre Reprodução e Cache,
 * que o Samsung não oferece.)
 */

(function (global) {
  'use strict';

  var PARTNER_URL = 'https://parceiro.gptv.online';

  function t(key, vars) {
    if (global.I18n && typeof global.I18n.t === 'function') return global.I18n.t(key, vars);
    return key;
  }

  function cfg() { return global.GPTV_CONFIG || {}; }

  function el(id) { return document.getElementById(id); }

  function section(id) {
    var node = el(id);
    if (node) return node;
    node = document.createElement('section');
    node.id = id;
    node.className = 'screen';
    var app = el('app') || document.body;
    app.appendChild(node);
    return node;
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function button(id, label, cls) {
    return '<button id="' + id + '" class="btn ' + (cls || '') + '" data-focusable>' + esc(label) + '</button>';
  }

  function on(id, event, fn) {
    var node = el(id);
    if (node) node.addEventListener(event, fn);
  }

  function toast(message) {
    if (global.App && typeof global.App.toast === 'function') { global.App.toast(message); return; }
    var node = el('toast');
    if (!node) {
      node = document.createElement('div');
      node.id = 'toast';
      node.className = 'toast';
      node.setAttribute('role', 'status');
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.classList.add('visible');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { node.classList.remove('visible'); }, 2600);
  }

  function openExternal(url) {
    if (!url) return false;
    try {
      // Navegador da TV, quando disponível (Tizen: tizen.application).
      if (global.tizen && tizen.application && tizen.application.launchApp) {
        tizen.application.launchApp('org.tizen.browser', null, function () {}, function () {
          window.open(url, '_blank');
        });
        return true;
      }
    } catch (e) { /* cai para window.open */ }
    window.open(url, '_blank');
    return true;
  }

  function show(screenId) {
    if (global.App && typeof global.App.show === 'function') global.App.show(screenId);
    else { var s = el(screenId); if (s) s.classList.add('active'); }
  }

  function goBack() {
    if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
  }

  function focusRoot(root) {
    try {
      if (global.Focus && typeof global.Focus.set === 'function') global.Focus.set(root);
    } catch (e) {}
  }

  /* ============================================================
   * Screens.payment — assinatura mensal via Paggone/Pix
   * ============================================================ */
  var PaymentScreen = {
    _unsubscribe: null,
    _renderedOrderId: null,

    show: function () {
      if (global.App && typeof global.App.show === 'function') global.App.show('payment');
      else this.render();
    },

    render: function () {
      var root = section('screen-payment');
      var price = global.Payment ? global.Payment.displayPrice() : null;
      var priceText = price || t('payment.priceUnknown');
      root.innerHTML =
        '<div class="screen-inner payment-screen">' +
          '<h1 class="screen-title">' + esc(t('payment.title')) + '</h1>' +
          '<p class="screen-subtitle">' + esc(t('payment.subtitle')) + '</p>' +
          '<div class="plan-card">' +
            '<div class="plan-name">' + esc(t('payment.planMonthly')) + '</div>' +
            '<div class="plan-desc">' + esc(t('payment.planDesc')) + '</div>' +
            '<div class="plan-price" id="payment-price">' + esc(priceText) + '</div>' +
          '</div>' +
          '<div id="payment-body" class="payment-body">' +
            '<p class="payment-hint">' + esc(t('payment.createPix')) + '</p>' +
            button('payment-create', t('payment.createPix'), 'primary') +
          '</div>' +
          '<div id="payment-status" class="payment-status" role="status"></div>' +
          '<div class="screen-actions">' +
            button('payment-cancel', t('buttons.cancel'), 'ghost') +
          '</div>' +
        '</div>';

      on('payment-create', 'click', function () { PaymentScreen._create(); });
      on('payment-cancel', 'click', function () { PaymentScreen._cancel(); });
      focusRoot(root);
    },

    _create: function () {
      var body = el('payment-body');
      var status = el('payment-status');
      if (body) body.innerHTML = '<p class="payment-hint">' + esc(t('payment.creatingPix')) + '</p>';
      if (status) status.textContent = '';
      var self = this;

      global.Payment.createPix({ plan: 'monthly' }).then(function (order) {
        self._renderPix(order);
        global.Payment.startPolling(
          function () { self._renderPaid(); },
          function () { self._renderExpired(); }
        );
      }).catch(function (err) {
        if (body) {
          body.innerHTML =
            '<p class="payment-error">' + esc((err && err.message) || t('payment.errorCreate')) + '</p>' +
            button('payment-retry', t('payment.retry'), 'primary');
          on('payment-retry', 'click', function () { self._create(); });
          focusRoot(body);
        }
      });
    },

    _renderPix: function (order) {
      var body = el('payment-body');
      if (!body) return;
      var price = global.Payment.displayPrice();
      var qr = order.pixQrCode || '';
      var qrHtml = '';
      if (qr) {
        var src = /^data:image|^https?:\/\//i.test(qr) ? qr : 'data:image/png;base64,' + qr;
        qrHtml = '<img class="pix-qr" src="' + esc(src) + '" alt="' + esc(t('payment.qrTitle')) + '">';
      }
      var expires = '';
      if (order.expiresAt) {
        var when = new Date(order.expiresAt);
        if (!isNaN(when.getTime())) {
          expires = '<p class="pix-expires">' + esc(t('payment.expiresAt', {
            time: when.toLocaleTimeString((global.I18n && global.I18n.language) || 'pt-BR', { hour: '2-digit', minute: '2-digit' })
          })) + '</p>';
        }
      }
      body.innerHTML =
        '<h2 class="pix-title">' + esc(t('payment.qrTitle')) + '</h2>' +
        '<p class="pix-hint">' + esc(t('payment.scanQr')) + '</p>' +
        qrHtml +
        (price ? '<p class="pix-amount">' + esc(t('payment.amountLabel')) + ': <strong>' + esc(price) + '</strong></p>' : '') +
        expires +
        '<h3 class="pix-copy-title">' + esc(t('payment.copyPasteTitle')) + '</h3>' +
        '<p class="pix-copy-hint">' + esc(t('payment.openBankApp')) + '</p>' +
        '<p class="pix-code" id="pix-code">' + esc(order.pixCopyPaste) + '</p>' +
        button('payment-copy', t('payment.copyCode'), 'secondary');
      var status = el('payment-status');
      if (status) status.textContent = t('payment.waiting');
      this._renderedOrderId = order.orderId;

      on('payment-copy', 'click', function () {
        global.Payment.copyCode().then(function (ok) {
          toast(ok ? t('payment.copied') : t('errors.generic'));
        });
      });
      focusRoot(body);
    },

    _renderPaid: function () {
      var body = el('payment-body');
      var status = el('payment-status');
      if (status) status.textContent = '';
      if (body) {
        body.innerHTML =
          '<div class="payment-success">' +
            '<p class="payment-paid-title">' + esc(t('payment.paid')) + '</p>' +
            '<p>' + esc(t('payment.paidDesc')) + '</p>' +
            button('payment-continue', t('buttons.continue'), 'primary') +
          '</div>';
        on('payment-continue', 'click', function () { goBack(); });
        focusRoot(body);
      }
    },

    _renderExpired: function () {
      var body = el('payment-body');
      if (!body) return;
      body.innerHTML =
        '<p class="payment-error">' + esc(t('payment.expired')) + '</p>' +
        button('payment-retry', t('payment.createPix'), 'primary');
      var self = this;
      on('payment-retry', 'click', function () { self._create(); });
      focusRoot(body);
    },

    _cancel: function () {
      if (global.Payment) global.Payment.cancel();
      goBack();
    },

    /** Chamado ao sair da tela: para o polling sem cancelar o Pix. */
    hide: function () {
      if (global.Payment) global.Payment.stopPolling();
    }
  };

  /* ============================================================
   * Screens.settings — configurações
   * Seções na mesma ordem do Android (SettingsScreen.kt):
   *   Cache, EPG, Catálogo, Reprodução, Premium, Conta, Legal.
   * A lista do Android tem uma seção a mais entre Reprodução e Cache,
   * que o Samsung não oferece.
   * ============================================================ */
  var LANGUAGES = [
    { code: 'pt-BR', label: 'Português (Brasil)' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español' }
  ];

  var AUDIO_LANGS = [
    { value: 'pt-BR', label: 'Português' },
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' },
    { value: 'original', label: 'Original' }
  ];

  var SettingsScreen = {
    show: function () {
      if (global.App && typeof global.App.show === 'function') global.App.show('settings');
      else this.render();
    },

    render: function () {
      var root = section('screen-settings');
      var store = global.Store;
      var settings = (store && typeof store.getSettings === 'function')
        ? store.getSettings() : {};
      var profile = (store && typeof store.getProfile === 'function')
        ? store.getProfile() : null;
      var get = function (key, fallback) {
        try { var v = store ? store.get(key) : null; return v == null ? fallback : v; } catch (e) { return fallback; }
      };
      var currentLang = (global.I18n && global.I18n.language) || settings.language || 'pt-BR';
      var partnerUrl = cfg().partnerUrl || PARTNER_URL;
      var support = cfg().support || {};

      function optionsRow(id, labelKey, options, current) {
        var html = '<div class="setting-row"><span class="setting-label">' + esc(t(labelKey)) + '</span><div class="setting-options" role="group">';
        options.forEach(function (opt) {
          var value = opt.value !== undefined ? opt.value : opt.code;
          var label = opt.labelKey ? t(opt.labelKey) : opt.label;
          var active = String(value) === String(current) ? ' active' : '';
          html += '<button class="chip focusable' + active + '" data-focusable data-setting="' + esc(id) + '" data-value="' + esc(value) + '">' + esc(label) + '</button>';
        });
        return html + '</div></div>';
      }

      function infoRow(labelKey, value) {
        return '<div class="setting-row"><span class="setting-label">' + esc(t(labelKey)) + '</span>' +
          '<span class="setting-value">' + esc(value) + '</span></div>';
      }

      function actionRow(labelKey, buttonId, buttonLabel, cls) {
        return '<div class="setting-row"><span class="setting-label">' + esc(t(labelKey)) + '</span><div class="setting-options">' +
          button(buttonId, buttonLabel, cls || 'secondary') + '</div></div>';
      }

      function group(titleKey, inner) {
        return '<section class="setting-group"><h2 class="setting-group-title">' +
          esc(t(titleKey)) + '</h2>' + inner + '</section>';
      }

      // ---- Cache: o que está guardado no aparelho e como limpar. ----
      var cacheHtml = '';
      cacheHtml += infoRow('settings.localData', localDataSize());
      cacheHtml += infoRow('settings.catalogCounts', catalogCounts());
      cacheHtml += infoRow('settings.epgCached', epgCachedCount());
      cacheHtml += actionRow('settings.clearCatalog', 'settings-clear-catalog', t('settings.clear'), 'secondary');
      cacheHtml += actionRow('settings.clearEpg', 'settings-clear-epg', t('settings.clear'), 'secondary');

      // ---- EPG: intervalo de atualização e atualização manual. ----
      var epgHtml = '';
      epgHtml += optionsRow('epgRefreshHours', 'settings.epgRefresh', [
        { value: '1', label: '1h' }, { value: '3', label: '3h' },
        { value: '6', label: '6h' }, { value: '12', label: '12h' }
      ], get('epgRefreshHours', 6));
      epgHtml += infoRow('settings.timezone', timeZone());
      epgHtml += actionRow('settings.epgRefreshNow', 'settings-refresh-epg', t('settings.refreshNow'), 'secondary');

      // ---- Catálogo: sincronização com o painel Xtream. ----
      var catalogHtml = '';
      catalogHtml += optionsRow('catalogRefreshHours', 'settings.catalogSync', [
        { value: '6', label: '6h' }, { value: '12', label: '12h' },
        { value: '24', label: '24h' }, { value: '72', labelKey: 'settings.days3' }
      ], get('catalogRefreshHours', 12));
      catalogHtml += infoRow('settings.catalogUpdated', catalogUpdatedAt());
      catalogHtml += actionRow('settings.catalogSyncNow', 'settings-sync-catalog', t('settings.syncNow'), 'secondary');

      // ---- Reprodução: qualidade, buffer, aspecto, áudio e legenda. ----
      var qualities = cfg().qualities || ['AUTO', '1080p', '720p', '480p', '360p'];
      var qualityOpts = qualities.map(function (q) {
        return q === 'AUTO' ? { value: q, labelKey: 'settings.qualityAuto' } : { value: q, label: q };
      });
      var playbackHtml = '';
      playbackHtml += optionsRow('quality', 'settings.videoQuality', qualityOpts, settings.quality || 'AUTO');
      playbackHtml += optionsRow('bufferProfile', 'settings.bufferProfile', [
        { value: 'AUTO', labelKey: 'settings.bufferAuto' },
        { value: 'FAST', labelKey: 'settings.bufferFast' },
        { value: 'BALANCED', labelKey: 'settings.bufferBalanced' },
        { value: 'STABLE', labelKey: 'settings.bufferStable' }
      ], settings.bufferProfile || 'AUTO');
      playbackHtml += optionsRow('aspect', 'settings.aspect', [
        { value: 'FIT', labelKey: 'settings.aspectFit' },
        { value: 'FILL', labelKey: 'settings.aspectFill' },
        { value: 'ZOOM', labelKey: 'settings.aspectZoom' }
      ], settings.aspect || 'FIT');
      playbackHtml += optionsRow('audioLanguage', 'settings.audioLang', AUDIO_LANGS, settings.audioLanguage || 'original');
      playbackHtml += optionsRow('subtitleLanguage', 'settings.subtitleLang', AUDIO_LANGS, settings.subtitleLanguage || 'pt-BR');
      playbackHtml += optionsRow('subtitlesEnabled', 'settings.subtitles', [
        { value: 'on', labelKey: 'settings.subtitlesOn' },
        { value: 'off', labelKey: 'settings.subtitlesOff' }
      ], settings.subtitlesEnabled ? 'on' : 'off');

      // ---- Premium: licença e assinatura (só Xtream vê o pagamento). ----
      var premiumHtml = '';
      premiumHtml += infoRow('settings.license', licenseLabel(profile));
      if (profile && profile.mode !== 'code') {
        premiumHtml += actionRow('settings.viewSubscription', 'settings-view-subscription', t('settings.viewSubscription'), 'primary');
      } else {
        premiumHtml += '<p class="setting-desc">' + esc(t('settings.licenseCode')) + '</p>';
      }

      // ---- Conta: idioma, conexão, controle parental e saída. ----
      var accountHtml = '';
      accountHtml += optionsRow('language', 'settings.language', LANGUAGES, currentLang);
      accountHtml += '<p class="setting-desc">' + esc(t('settings.languageDesc')) + '</p>';
      accountHtml += infoRow('settings.connection', profile
        ? (profile.mode === 'code' ? t('connect.codeCardTitle') : t('connect.xtreamCardTitle'))
        : '—');
      accountHtml += infoRow('settings.user', profile ? (profile.username || profile.code || '—') : '—');
      accountHtml += actionRow('settings.manageConnections', 'settings-manage-connections', t('settings.manageConnections'), 'secondary');
      accountHtml += parentalRow();
      accountHtml += '<div id="pin-form" class="pin-form" hidden></div>';
      accountHtml += actionRow('settings.signOut', 'settings-signout', t('settings.signOut'), 'danger');

      // ---- Legal: documentos, parceiro, suporte e sobre. ----
      var legalHtml = '';
      legalHtml += actionRow('settings.openLegal', 'settings-open-legal', t('settings.openLegal'), 'secondary');
      legalHtml += '<p class="setting-desc">' + esc(t('settings.legalDesc')) + '</p>';
      legalHtml += '<div class="setting-row"><span class="setting-label">' + esc(t('settings.partner')) + '</span><div class="setting-options">' +
        '<span class="setting-note">' + esc(partnerUrl) + '</span>' +
        button('settings-partner-open', t('settings.partnerOpen'), 'secondary') + '</div></div>';
      legalHtml += '<p class="setting-desc">' + esc(t('settings.partnerDesc')) + '</p>';
      legalHtml += supportRow(support, partnerUrl);
      legalHtml += infoRow('settings.about', t('settings.aboutVersion'));
      legalHtml += '<p class="setting-desc">' + esc(t('settings.aboutDesc')) + '</p>';

      root.innerHTML =
        '<div class="screen-inner settings-screen">' +
          '<h1 class="screen-title">' + esc(t('settings.title')) + '</h1>' +
          '<div class="settings-groups">' +
            group('settings.cache', cacheHtml) +
            group('settings.epg', epgHtml) +
            group('settings.catalog', catalogHtml) +
            group('settings.playback', playbackHtml) +
            group('settings.premium', premiumHtml) +
            group('settings.account', accountHtml) +
            group('settings.legal', legalHtml) +
          '</div>' +
          '<div class="screen-actions">' +
            button('settings-back', t('buttons.back'), 'ghost') +
          '</div>' +
        '</div>';

      var self = this;
      Array.prototype.forEach.call(root.querySelectorAll('[data-setting]'), function (chip) {
        chip.addEventListener('click', function () { self._applySetting(chip); });
      });
      on('settings-clear-catalog', 'click', function () { self._clearCatalog(); });
      on('settings-clear-epg', 'click', function () { self._clearEpg(); });
      on('settings-refresh-epg', 'click', function () { self._refreshEpg(); });
      on('settings-sync-catalog', 'click', function () { self._syncCatalog(); });
      on('settings-view-subscription', 'click', function () { show('payment'); });
      on('settings-manage-connections', 'click', function () { show('connect'); });
      on('settings-change-pin', 'click', function () { self._renderPinForm(); });
      on('settings-remove-pin', 'click', function () { self._renderPinForm(true); });
      on('settings-open-legal', 'click', function () {
        // A tela Legal é criada pela outra frente; enquanto ela não
        // existir, avisa em vez de não fazer nada.
        if (el('screen-legal') || (global.Screens && global.Screens.legal)) show('legal');
        else if (global.App && typeof global.App.modal === 'function') {
          global.App.modal({
            title: t('settings.legal'),
            body: t('settings.legalSoon'),
            actions: [{ label: t('common.close'), primary: true }]
          });
        }
      });
      on('settings-partner-open', 'click', function () { openExternal(partnerUrl); });
      on('support-telegram', 'click', function () { openExternal(support.telegramUrl); });
      on('support-whatsapp', 'click', function () { openExternal(support.whatsappUrl); });
      on('settings-signout', 'click', function () { self._signOut(); });
      on('settings-back', 'click', function () { goBack(); });
      focusRoot(root);
    },

    _applySetting: function (chip) {
      var key = chip.getAttribute('data-setting');
      var value = chip.getAttribute('data-value');
      if (!key || value == null) return;

      // Idioma: aplicação imediata, sem reiniciar o app.
      if (key === 'language') {
        var self = this;
        if (global.I18n && typeof global.I18n.setLanguage === 'function') {
          global.I18n.setLanguage(value).then(function () {
            self.render();
            toast(t('settings.saved'));
          });
        } else {
          try { if (global.Store) global.Store.setSettings({ language: value }); } catch (e) {}
          this.render();
          toast(t('settings.saved'));
        }
        return;
      }

      // Preferências de reprodução: chaves de Store.getSettings().
      var settingsKeys = ['quality', 'bufferProfile', 'aspect', 'audioLanguage', 'subtitleLanguage', 'subtitlesEnabled'];
      if (settingsKeys.indexOf(key) >= 0) {
        var patch = {};
        if (key === 'audioLanguage') patch[key] = (value === 'original') ? '' : value;
        else if (key === 'subtitlesEnabled') patch[key] = (value === 'on');
        else patch[key] = value;
        try { if (global.Store) global.Store.setSettings(patch); } catch (e) {}
      } else {
        // Intervalos (EPG/catálogo): preferências avulsas, em horas.
        var num = parseInt(value, 10);
        try { if (global.Store) global.Store.set(key, isNaN(num) ? value : num); } catch (e) {}
      }
      var groupEl = chip.parentNode;
      if (groupEl) {
        Array.prototype.forEach.call(groupEl.querySelectorAll('.chip'), function (c) {
          c.classList.toggle('active', c === chip);
        });
      }
      toast(t('settings.saved'));
    },

    _clearCatalog: function () {
      try { if (global.Channels) global.Channels.invalidateCatalog(); } catch (e) {}
      try { if (global.Epg) global.Epg.clearCache(); } catch (e) {}
      toast(t('settings.catalogCleared'));
      this.render();
    },

    _clearEpg: function () {
      try { if (global.Epg) global.Epg.clearCache(); } catch (e) {}
      toast(t('settings.epgCleared'));
      this.render();
    },

    _refreshEpg: function () {
      // A EPG é recarregada sob demanda ao abrir o guia; limpar o
      // cache aqui força a próxima abertura a buscar do painel.
      try { if (global.Epg) global.Epg.clearCache(); } catch (e) {}
      toast(t('settings.epgRefreshed'));
      this.render();
    },

    _syncCatalog: function () {
      var self = this;
      var profile = null;
      try { profile = global.Store ? global.Store.getProfile() : null; } catch (e) {}
      if (!profile || !global.Channels || typeof global.Channels.loadCatalog !== 'function') {
        toast(t('settings.catalogSyncFailed'));
        return;
      }
      var btn = el('settings-sync-catalog');
      if (btn) { btn.disabled = true; btn.textContent = t('common.loading'); }
      global.Channels.loadCatalog(profile, true).then(function () {
        toast(t('settings.catalogSynced'));
        self.render();
      }).catch(function () {
        toast(t('settings.catalogSyncFailed'));
        self.render();
      });
    },

    _renderPinForm: function (removeMode) {
      var form = el('pin-form');
      if (!form) return;
      var parental = global.ParentalControl;
      var hasPin = parental && typeof parental.isEnabled === 'function'
        ? parental.isEnabled() : false;
      migrateLegacyPin();
      hasPin = parental && typeof parental.isEnabled === 'function'
        ? parental.isEnabled() : hasPin;
      form.hidden = false;
      form.innerHTML =
        (hasPin ? '<label class="pin-label">' + esc(t('settings.pinCurrent')) + '<input id="pin-current" class="pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="off" data-focusable></label>' : '') +
        (removeMode ? '' :
          '<label class="pin-label">' + esc(t('settings.pinNew')) + '<input id="pin-new" class="pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="off" data-focusable></label>' +
          '<label class="pin-label">' + esc(t('settings.pinConfirm')) + '<input id="pin-confirm" class="pin-input" type="password" inputmode="numeric" maxlength="4" autocomplete="off" data-focusable></label>') +
        '<p id="pin-error" class="pin-error" role="alert"></p>' +
        '<div class="setting-options">' +
        (removeMode
          ? button('pin-remove', t('settings.removePin'), 'danger')
          : button('pin-save', t('buttons.save'), 'primary')) +
        button('pin-cancel', t('buttons.cancel'), 'ghost') +
        '</div>';
      var self = this;
      if (removeMode) on('pin-remove', 'click', function () { self._removePin(); });
      else on('pin-save', 'click', function () { self._savePin(hasPin); });
      on('pin-cancel', 'click', function () { form.hidden = true; form.innerHTML = ''; focusRoot(form); });
      focusRoot(form);
    },

    _savePin: function (hasPin) {
      var parental = global.ParentalControl;
      if (!parental) return;
      var current = el('pin-current');
      var next = el('pin-new');
      var confirm = el('pin-confirm');
      var error = el('pin-error');
      var fail = function (msg) { if (error) error.textContent = msg; };
      var res;
      if (hasPin) {
        if (!current || !next || !confirm) return;
        res = parental.changePin(current.value, next.value, confirm.value);
      } else {
        if (!next || !confirm) return;
        res = parental.setPin(next.value, confirm.value);
      }
      if (!res || !res.ok) {
        fail((res && res.message) || t('settings.pinMismatch'));
        return;
      }
      var form = el('pin-form');
      if (form) { form.hidden = true; form.innerHTML = ''; }
      toast(res.message || t('settings.pinChanged'));
      this.render();
    },

    _removePin: function () {
      var parental = global.ParentalControl;
      if (!parental) return;
      var current = el('pin-current');
      var error = el('pin-error');
      if (!current) return;
      var res = parental.removePin(current.value);
      if (!res || !res.ok) {
        if (error) error.textContent = (res && res.message) || t('settings.pinWrong');
        return;
      }
      var form = el('pin-form');
      if (form) { form.hidden = true; form.innerHTML = ''; }
      toast(res.message || t('parental.pinRemoved'));
      this.render();
    },

    _signOut: function () {
      var self = this;
      if (global.App && typeof global.App.modal === 'function') {
        global.App.modal({
          title: t('settings.signOut'),
          body: t('settings.signOutConfirm'),
          actions: [
            { label: t('settings.signOut'), primary: true, onClick: function () { self._doSignOut(); } },
            { label: t('buttons.cancel') }
          ]
        });
        return;
      }
      this._doSignOut();
    },

    _doSignOut: function () {
      if (global.Payment) global.Payment.cancel();
      if (global.App && typeof global.App.logout === 'function') global.App.logout();
      else {
        try { if (global.Store) global.Store.logout(); } catch (e) {}
        show('connect');
      }
    }
  };

  /* ---- Auxiliares da tela de configurações ---- */

  function localDataSize() {
    try {
      var bytes = 0;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf('gptv.') === 0) {
          bytes += k.length + (localStorage.getItem(k) || '').length;
        }
      }
      if (bytes < 1024) return bytes + ' B';
      return (bytes / 1024).toFixed(0) + ' KB';
    } catch (e) { return '—'; }
  }

  function catalogCounts() {
    try {
      var cat = global.Channels && global.Channels.catalog;
      if (!cat) return '—';
      return (cat.liveStreams.length || 0) + ' / ' +
        (cat.vodStreams.length || 0) + ' / ' + (cat.series.length || 0);
    } catch (e) { return '—'; }
  }

  function epgCachedCount() {
    try {
      var cache = global.Channels && global.Channels.epgCache;
      if (!cache) return '—';
      var n = Object.keys(cache).length;
      return n === 1 ? '1 ' + t('settings.channelSingular') : n + ' ' + t('settings.channelsPlural');
    } catch (e) { return '—'; }
  }

  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '—';
    } catch (e) { return '—'; }
  }

  function catalogUpdatedAt() {
    try {
      var at = global.Channels && global.Channels.catalogLoadedAt;
      if (!at) return t('settings.catalogNever');
      return new Date(at).toLocaleString((global.I18n && global.I18n.language) || 'pt-BR');
    } catch (e) { return '—'; }
  }

  function licenseLabel(profile) {
    if (!profile) return '—';
    if (profile.mode === 'code') return t('settings.licenseCode');
    var days = 0;
    try { if (global.LicenseGate) days = global.LicenseGate.trialRemainingDays(); } catch (e) {}
    if (days > 0) return t('trial.daysLeft', { days: days });
    var st = null;
    try { if (global.LicenseGate && global.LicenseGate.current) st = global.LicenseGate.current.state; } catch (e) {}
    if (st === 'TRIAL_EXPIRED' || st === 'EXPIRED') return t('license.expired');
    return t('settings.licenseActive');
  }

  function parentalRow() {
    var parental = global.ParentalControl;
    migrateLegacyPin();
    var enabled = parental && typeof parental.isEnabled === 'function'
      ? parental.isEnabled() : false;
    var html = '<div class="setting-row"><span class="setting-label">' + esc(t('settings.parental')) + '</span><div class="setting-options">';
    if (!parental) return html + '<span class="setting-note">—</span></div></div>';
    html += button('settings-change-pin', enabled ? t('settings.changePin') : t('settings.enablePin'), 'secondary');
    if (enabled) html += button('settings-remove-pin', t('settings.removePin'), 'ghost');
    return html + '</div></div>';
  }

  function supportRow(support, partnerUrl) {
    var html = '<div class="setting-row"><span class="setting-label">' + esc(t('settings.support')) + '</span><div class="setting-options">';
    if (support.telegramUrl) html += button('support-telegram', t('settings.supportTelegram'), 'secondary');
    if (support.whatsappUrl) html += button('support-whatsapp', t('settings.supportWhatsapp'), 'secondary');
    if (!support.telegramUrl && !support.whatsappUrl) {
      html += '<span class="setting-note">' + esc(partnerUrl) + '</span>';
    }
    return html + '</div></div>';
  }

  /** Migra o PIN antigo (texto puro em `parentalPin`, da tela anterior)
   *  para o formato com hash do ParentalControl, uma única vez. */
  function migrateLegacyPin() {
    try {
      var parental = global.ParentalControl;
      if (!parental || typeof parental.setPin !== 'function') return;
      if (parental.isEnabled()) return;
      var legacy = global.Store ? global.Store.get('parentalPin') : null;
      if (typeof legacy === 'string' && /^\d{4}$/.test(legacy)) {
        parental.setPin(legacy, legacy);
        if (global.Store) global.Store.remove('parentalPin');
      }
    } catch (e) {}
  }

  global.Screens = global.Screens || {};
  global.Screens.payment = PaymentScreen;
  global.Screens.settings = SettingsScreen;
})(window);
