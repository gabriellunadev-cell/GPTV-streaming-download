/* GPTV Streaming — Samsung Tizen v0.1.0
 * I18n: carrega `i18n/<lang>.json` via fetch, com fallback para pt-BR.
 * Os arquivos JSON são criados pelo construtor C; este módulo define o
 * carregador, `t()` e a reaplicação ao vivo dos atributos data-i18n.
 *
 * Chaves usadas por ESTE construtor (casca / telas core) — o construtor C
 * deve garantir que existam em pt-BR, en e es:
 *   app.slogan, app.preparing, app.loading
 *   common.back, common.cancel, common.confirm, common.save, common.delete,
 *   common.retry, common.loading, common.error, common.networkError,
 *   common.close, common.search, common.yes, common.no
 *   connect.title, connect.subtitle, connect.codeCardTitle, connect.codeCardDesc,
 *   connect.xtreamCardTitle, connect.xtreamCardDesc, connect.savedProfiles,
 *   connect.switchProfile, connect.removeProfile, connect.help, connect.partner
 *   code.title, code.subtitle, code.enterCode, code.invalidCode,
 *   code.checking, code.notFound, code.linkAccount, code.username,
 *   code.password, code.usernamePlaceholder, code.passwordPlaceholder,
 *   code.connecting, code.authFailed, code.serverUnreachable, code.tryingNextServer
 *   xtream.title, xtream.subtitle, xtream.url, xtream.urlPlaceholder,
 *   xtream.username, xtream.password, xtream.connect, xtream.connecting,
 *   xtream.invalidUrl, xtream.authFailed, xtream.welcomeTitle, xtream.welcomeBody,
 *   xtream.welcomeTrialDays
 *   settings.* (ver screens-core / settings — chaves listadas no README)
 *   error.offlineTitle, error.offlineBody, error.licenseExpiredTitle,
 *   error.licenseExpiredBody, error.goToPayment
 *   payment.* (ver screens-payment — construtor C)
 */
(function () {
  'use strict';

  var FALLBACK = 'pt-BR';
  var SUPPORTED = ['pt-BR', 'en', 'es'];

  var current = FALLBACK;
  var dict = {};
  var fallbackDict = {};

  function fetchJson(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error('i18n ' + r.status);
      return r.json();
    });
  }

  /* Os JSONs são planos com chaves pontilhadas ("code.title"); tenta a
   * chave plana primeiro e, por compatibilidade, o caminho aninhado. */
  function lookup(d, key) {
    if (!d) return undefined;
    if (typeof d[key] === 'string') return d[key];
    var parts = key.split('.');
    var node = d;
    for (var i = 0; i < parts.length; i++) {
      if (node === null || node === undefined) return undefined;
      node = node[parts[i]];
    }
    return typeof node === 'string' ? node : undefined;
  }

  function interpolate(str, params) {
    if (!params) return str;
    return str.replace(/\{(\w+)\}/g, function (_, k) {
      return params[k] !== undefined ? String(params[k]) : '{' + k + '}';
    });
  }

  /** Reaplica todos os [data-i18n] e [data-i18n-placeholder] sem recarregar. */
  function applyAll(root) {
    var scope = root || document;
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n]'), function (el) {
      el.textContent = window.I18n.t(el.getAttribute('data-i18n'));
    });
    Array.prototype.forEach.call(scope.querySelectorAll('[data-i18n-placeholder]'), function (el) {
      el.setAttribute('placeholder', window.I18n.t(el.getAttribute('data-i18n-placeholder')));
    });
    document.documentElement.lang = current === 'pt-BR' ? 'pt-BR' : current;
  }

  window.I18n = {
    get current() { return current; },
    get supported() { return SUPPORTED.slice(); },

    t: function (key, params) {
      var v = lookup(dict, key);
      if (v === undefined) v = lookup(fallbackDict, key);
      if (v === undefined) return key; // chave visível em vez de texto vazio
      return interpolate(v, params);
    },

    /** Carrega o idioma; cai para pt-BR se o JSON faltar ou falhar. */
    load: function (lang) {
      var target = SUPPORTED.indexOf(lang) >= 0 ? lang : FALLBACK;
      return fetchJson('i18n/' + FALLBACK + '.json').catch(function () { return {}; })
        .then(function (fb) {
          fallbackDict = fb || {};
          if (target === FALLBACK) { dict = fallbackDict; current = FALLBACK; return; }
          return fetchJson('i18n/' + target + '.json').then(function (d) {
            dict = d || {}; current = target;
          }).catch(function () {
            dict = fallbackDict; current = FALLBACK;
          });
        });
    },

    /** Troca o idioma, persiste em settings e reaplica na tela atual. */
    setLanguage: function (lang) {
      var self = this;
      return this.load(lang).then(function () {
        if (window.Store) Store.setSettings({ language: current });
        applyAll();
        return current;
      });
    },

    apply: applyAll
  };
})();
