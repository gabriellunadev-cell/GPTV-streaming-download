/* GPTV Streaming for Samsung Tizen — v0.1.0
 *
 * Screens — payment & settings (construtor C)
 * ============================================================
 * GLOBAIS USADOS (definidos por outros módulos; assumidos aqui):
 *   I18n        — js/i18n.js: t(key, vars), setLanguage(lang), language
 *   Store       — js/store.js: get(key), set(key, value), clear()
 *   Focus       — js/focus.js: navegação por controle remoto (opcional;
 *                 se ausente, os botões continuam clicáveis/focáveis)
 *   App         — js/app.js: show(screenId), goBack()
 *   LicenseGate — js/license.js: check(), status
 *   Payment     — js/payment.js (neste pacote): createPix, startPolling,
 *                 stopPolling, cancel, copyCode, displayPrice, onChange
 *   GPTV_CONFIG — config.js: monthlyPrice (null = preço vem do backend),
 *                 partnerUrl ("https://parceiro.gptv.online"),
 *                 support: { telegramUrl?, whatsappUrl? }
 *
 * Cada tela renderiza dentro da sua <section> (ids "screen-payment"
 * e "screen-settings", criadas pelo index.html do construtor A).
 * Se a section não existir, ela é criada dentro de #app.
 * Nenhum preço é inventado: sem valor do backend/config, a tela de
 * pagamento exibe "Consulte o valor no app" (payment.priceUnknown).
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
    return '<button id="' + id + '" class="btn focusable ' + (cls || '') + '">' + esc(label) + '</button>';
  }

  function on(id, event, fn) {
    var node = el(id);
    if (node) node.addEventListener(event, fn);
  }

  function refreshFocus() {
    if (global.Focus && typeof global.Focus.refresh === 'function') global.Focus.refresh();
  }

  function toast(message) {
    if (global.App && typeof global.App.toast === 'function') { global.App.toast(message); return; }
    var node = el('toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('visible');
    setTimeout(function () { node.classList.remove('visible'); }, 3000);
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

  /* ============================================================
   * Screens.payment — assinatura mensal via Paggone/Pix
   * ============================================================ */
  var PaymentScreen = {
    _unsubscribe: null,
    _renderedOrderId: null,

    show: function () {
      this.render();
      show('screen-payment');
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
            button('payment-create', t('payment.createPix'), 'btn-primary') +
          '</div>' +
          '<div id="payment-status" class="payment-status" role="status"></div>' +
          '<div class="screen-actions">' +
            button('payment-cancel', t('buttons.cancel'), 'btn-ghost') +
          '</div>' +
        '</div>';

      on('payment-create', 'click', function () { PaymentScreen._create(); });
      on('payment-cancel', 'click', function () { PaymentScreen._cancel(); });
      refreshFocus();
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
            button('payment-retry', t('payment.retry'), 'btn-primary');
          on('payment-retry', 'click', function () { self._create(); });
          refreshFocus();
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
        button('payment-copy', t('payment.copyCode'), 'btn-secondary');
      var status = el('payment-status');
      if (status) status.textContent = t('payment.waiting');
      this._renderedOrderId = order.orderId;

      on('payment-copy', 'click', function () {
        global.Payment.copyCode().then(function (ok) {
          toast(ok ? t('payment.copied') : t('errors.generic'));
        });
      });
      refreshFocus();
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
            button('payment-continue', t('buttons.continue'), 'btn-primary') +
          '</div>';
        on('payment-continue', 'click', function () { goBack(); });
        refreshFocus();
      }
    },

    _renderExpired: function () {
      var body = el('payment-body');
      if (!body) return;
      body.innerHTML =
        '<p class="payment-error">' + esc(t('payment.expired')) + '</p>' +
        button('payment-retry', t('payment.createPix'), 'btn-primary');
      var self = this;
      on('payment-retry', 'click', function () { self._create(); });
      refreshFocus();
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
   * ============================================================ */
  var LANGUAGES = [
    { code: 'pt-BR', label: 'Português (Brasil)' },
    { code: 'en', label: 'English' },
    { code: 'es', label: 'Español' }
  ];

  var OPTION_LISTS = {
    videoQuality: [
      { value: 'auto', labelKey: 'settings.qualityAuto' },
      { value: 'high', labelKey: 'settings.qualityHigh' },
      { value: 'medium', labelKey: 'settings.qualityMedium' },
      { value: 'low', labelKey: 'settings.qualityLow' }
    ],
    bufferProfile: [
      { value: 'fast', labelKey: 'settings.bufferFast' },
      { value: 'balanced', labelKey: 'settings.bufferBalanced' },
      { value: 'stable', labelKey: 'settings.bufferStable' }
    ],
    aspect: [
      { value: 'auto', labelKey: 'settings.aspectAuto' },
      { value: 'fit', labelKey: 'settings.aspectFit' },
      { value: 'fill', labelKey: 'settings.aspectFill' }
    ]
  };

  var AUDIO_LANGS = [
    { value: 'pt-BR', label: 'Português' },
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' },
    { value: 'original', label: 'Original' }
  ];

  var SettingsScreen = {
    show: function () {
      this.render();
      show('screen-settings');
    },

    render: function () {
      var root = section('screen-settings');
      var store = global.Store;
      var get = function (key, fallback) {
        try { var v = store ? store.get(key) : null; return v == null ? fallback : v; } catch (e) { return fallback; }
      };
      var currentLang = (global.I18n && global.I18n.language) || 'pt-BR';
      var partnerUrl = cfg().partnerUrl || PARTNER_URL;
      var support = cfg().support || {};

      function optionsRow(id, labelKey, options, current, labels) {
        var html = '<div class="setting-row"><span class="setting-label">' + esc(t(labelKey)) + '</span><div class="setting-options" role="group">';
        options.forEach(function (opt) {
          var value = opt.value || opt.code;
          var label = opt.labelKey ? t(opt.labelKey) : (labels ? labels[value] : opt.label);
          var active = String(value) === String(current) ? ' active' : '';
          html += '<button class="chip focusable' + active + '" data-setting="' + esc(id) + '" data-value="' + esc(value) + '">' + esc(label) + '</button>';
        });
        return html + '</div></div>';
      }

      var supportHtml = '<div class="setting-row"><span class="setting-label">' + esc(t('settings.support')) + '</span><div class="setting-options">';
      if (support.telegramUrl) supportHtml += button('support-telegram', t('settings.supportTelegram'), 'btn-secondary');
      if (support.whatsappUrl) supportHtml += button('support-whatsapp', t('settings.supportWhatsapp'), 'btn-secondary');
      if (!support.telegramUrl && !support.whatsappUrl) {
        supportHtml += '<span class="setting-note">' + esc(partnerUrl) + '</span>';
      }
      supportHtml += '</div></div>';

      root.innerHTML =
        '<div class="screen-inner settings-screen">' +
          '<h1 class="screen-title">' + esc(t('settings.title')) + '</h1>' +
          optionsRow('language', 'settings.language', LANGUAGES, currentLang) +
          '<p class="setting-desc">' + esc(t('settings.languageDesc')) + '</p>' +
          optionsRow('videoQuality', 'settings.videoQuality', OPTION_LISTS.videoQuality, get('videoQuality', 'auto')) +
          optionsRow('bufferProfile', 'settings.bufferProfile', OPTION_LISTS.bufferProfile, get('bufferProfile', 'balanced')) +
          optionsRow('aspect', 'settings.aspect', OPTION_LISTS.aspect, get('aspect', 'auto')) +
          optionsRow('audioLang', 'settings.audioLang', AUDIO_LANGS, get('audioLang', 'pt-BR')) +
          optionsRow('subtitleLang', 'settings.subtitleLang', AUDIO_LANGS, get('subtitleLang', 'pt-BR')) +
          '<div class="setting-row"><span class="setting-label">' + esc(t('settings.parental')) + '</span><div class="setting-options">' +
            button('settings-change-pin', t('settings.changePin'), 'btn-secondary') +
          '</div></div>' +
          '<div id="pin-form" class="pin-form" hidden></div>' +
          '<div class="setting-row"><span class="setting-label">' + esc(t('settings.partner')) + '</span><div class="setting-options">' +
            '<span class="setting-note">' + esc(partnerUrl) + '</span>' +
            button('settings-partner-open', t('settings.partnerOpen'), 'btn-secondary') +
          '</div></div>' +
          '<p class="setting-desc">' + esc(t('settings.partnerDesc')) + '</p>' +
          supportHtml +
          '<div class="setting-row about-row"><span class="setting-label">' + esc(t('settings.about')) + '</span>' +
            '<div class="setting-about"><p>' + esc(t('settings.aboutVersion')) + '</p>' +
            '<p class="setting-slogan">' + esc(t('settings.aboutDesc')) + '</p></div></div>' +
          '<div class="screen-actions">' +
            button('settings-signout', t('settings.signOut'), 'btn-danger') +
            button('settings-back', t('buttons.back'), 'btn-ghost') +
          '</div>' +
        '</div>';

      var self = this;
      Array.prototype.forEach.call(root.querySelectorAll('[data-setting]'), function (chip) {
        chip.addEventListener('click', function () { self._applySetting(chip); });
      });
      on('settings-change-pin', 'click', function () { self._renderPinForm(); });
      on('settings-partner-open', 'click', function () { openExternal(partnerUrl); });
      on('support-telegram', 'click', function () { openExternal(support.telegramUrl); });
      on('support-whatsapp', 'click', function () { openExternal(support.whatsappUrl); });
      on('settings-signout', 'click', function () { self._signOut(); });
      on('settings-back', 'click', function () { goBack(); });
      refreshFocus();
    },

    _applySetting: function (chip) {
      var key = chip.getAttribute('data-setting');
      var value = chip.getAttribute('data-value');
      if (!key || value == null) return;

      // Idioma: aplicação imediata, sem reiniciar o app.
      if (key === 'language') {
        if (global.I18n && typeof global.I18n.setLanguage === 'function') {
          global.I18n.setLanguage(value);
        }
        try { if (global.Store) global.Store.set('language', value); } catch (e) {}
        this.render(); // re-renderiza a tela já no novo idioma
        toast(t('settings.saved'));
        return;
      }

      try { if (global.Store) global.Store.set(key, value); } catch (e) {}
      var group = chip.parentNode;
      if (group) {
        Array.prototype.forEach.call(group.querySelectorAll('.chip'), function (c) {
          c.classList.toggle('active', c === chip);
        });
      }
      toast(t('settings.saved'));
    },

    _renderPinForm: function () {
      var form = el('pin-form');
      if (!form) return;
      var hasPin = false;
      try { hasPin = !!(global.Store && global.Store.get('parentalPin')); } catch (e) {}
      form.hidden = false;
      form.innerHTML =
        (hasPin ? '<label class="pin-label">' + esc(t('settings.pinCurrent')) + '<input id="pin-current" class="input focusable" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></label>' : '') +
        '<label class="pin-label">' + esc(t('settings.pinNew')) + '<input id="pin-new" class="input focusable" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></label>' +
        '<label class="pin-label">' + esc(t('settings.pinConfirm')) + '<input id="pin-confirm" class="input focusable" type="password" inputmode="numeric" maxlength="6" autocomplete="off"></label>' +
        '<p id="pin-error" class="pin-error" role="alert"></p>' +
        button('pin-save', t('buttons.save'), 'btn-primary') +
        button('pin-cancel', t('buttons.cancel'), 'btn-ghost');
      var self = this;
      on('pin-save', 'click', function () { self._savePin(hasPin); });
      on('pin-cancel', 'click', function () { form.hidden = true; form.innerHTML = ''; refreshFocus(); });
      refreshFocus();
    },

    _savePin: function (hasPin) {
      var current = el('pin-current');
      var next = el('pin-new');
      var confirm = el('pin-confirm');
      var error = el('pin-error');
      var fail = function (msg) { if (error) error.textContent = msg; };
      if (!next || !confirm || next.value.length < 4 || confirm.value.length < 4) {
        fail(t('settings.pinMismatch'));
        return;
      }
      if (next.value !== confirm.value) { fail(t('settings.pinMismatch')); return; }
      if (hasPin) {
        var stored = null;
        try { stored = global.Store ? global.Store.get('parentalPin') : null; } catch (e) {}
        if (!current || current.value !== stored) { fail(t('settings.pinWrong')); return; }
      }
      try { if (global.Store) global.Store.set('parentalPin', next.value); } catch (e) {}
      var form = el('pin-form');
      if (form) { form.hidden = true; form.innerHTML = ''; }
      toast(t('settings.pinChanged'));
      refreshFocus();
    },

    _signOut: function () {
      var confirmed = true;
      // Confirmação simples via App.confirm quando disponível; sem ela,
      // o botão age direto (a confirmação textual está em settings.signOutConfirm).
      if (global.App && typeof global.App.confirm === 'function') {
        global.App.confirm(t('settings.signOutConfirm'), function (ok) { if (ok) SettingsScreen._doSignOut(); });
        return;
      }
      if (confirmed) this._doSignOut();
    },

    _doSignOut: function () {
      try {
        if (global.Store && typeof global.Store.clear === 'function') global.Store.clear();
      } catch (e) {}
      if (global.Payment) global.Payment.cancel();
      show('screen-connect');
    }
  };

  global.Screens = global.Screens || {};
  global.Screens.payment = PaymentScreen;
  global.Screens.settings = SettingsScreen;
})(window);
