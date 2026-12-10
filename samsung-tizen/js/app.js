/* GPTV Streaming — Samsung Tizen v0.1.0
 * App: boot, pilha de telas, foco, erro global de rede e licença periódica.
 *
 * Fluxo de boot:
 *   splash → settings/i18n → restaura sessão → revalida licença em
 *   background → sem sessão: connect | com sessão: home.
 * A verificação periódica de licença (15 min) só roda no modo Xtream;
 * o modo código (CODE_ACCESS, sem expiração) não precisa dela.
 */
(function () {
  'use strict';

  var SCREENS = ['splash', 'connect', 'code', 'xtream', 'home', 'channels',
    'movies', 'series', 'detail', 'player', 'epg', 'settings', 'payment',
    'mylist', 'search', 'history'];

  // Telas do guia (screens-guide.js): usam o Nav espacial próprio.
  var GUIDE_SCREENS = ['home', 'channels', 'movies', 'series', 'detail',
    'epg', 'player', 'mylist', 'search', 'history'];

  var stack = [];          // pilha de { id, params }
  var current = null;
  var licenseTimer = null;
  var booted = false;

  function el(id) { return document.getElementById('screen-' + id); }

  function render(screenId, params) {
    // Limpa o interceptador de teclas da tela anterior (ex.: dígitos do
    // código); a tela renderizada define o seu próprio, se precisar.
    if (window.App) App.keyIntercept = null;
    var fn = window.Screens && Screens[screenId];
    if (typeof fn === 'function') {
      try { fn(params || {}); } catch (e) { console.error('[GPTV] render ' + screenId, e); }
    }
    var section = el(screenId);
    if (section) {
      // Foco inicial automático ao trocar de tela.
      var preferred = section.querySelector('[data-autofocus]') ||
        section.querySelector('[data-focusable], button, input');
      Focus.set(section, preferred);
    }
    // Teclas coloridas por tela (definidas por cada Screens.* via Focus.setColorActions).
    if (window.Screens && Screens.colorActions && Screens.colorActions[screenId]) {
      Focus.setColorActions(Screens.colorActions[screenId]);
    } else {
      Focus.setColorActions({
        yellow: function () { App.show('search'); },
        blue: function () { App.show('history'); },
        green: function () { App.show('epg'); },
        red: function () { App.show('home'); }
      });
    }
    // Barra de navegação persistente nas telas principais.
    if (window.NavBar) NavBar.sync(screenId);
  }

  function showScreen(screenId) {
    // Ao sair de uma tela do guia para uma tela que não usa o Nav
    // espacial, desliga o handler dele: sem isso ele continuaria
    // engolindo as setas (em captura) nas telas de fora do guia — e
    // no player, que tem o próprio handler de teclas.
    if (current && current !== screenId && window.Screens) {
      if (current === 'player' && Screens.deactivatePlayer) {
        try { Screens.deactivatePlayer(); } catch (e) {}
      }
      if (GUIDE_SCREENS.indexOf(current) >= 0 &&
          (screenId === 'player' || GUIDE_SCREENS.indexOf(screenId) < 0) &&
          Screens.deactivateNav) {
        try { Screens.deactivateNav(); } catch (e) {}
      }
    }
    SCREENS.forEach(function (id) {
      var s = el(id);
      if (s) s.classList.toggle('active', id === screenId);
    });
    document.getElementById('player-surface').classList.toggle('active', screenId === 'player');
    current = screenId;
  }

  /** Modal genérico. actions: [{label, primary, onClick}] */
  function modal(opts) {
    var backdrop = document.getElementById('modal-backdrop');
    var box = document.getElementById('modal-box');
    box.innerHTML = '';
    if (opts.title) { var h = document.createElement('h2'); h.textContent = opts.title; box.appendChild(h); }
    if (opts.body) { var p = document.createElement('p'); p.textContent = opts.body; box.appendChild(p); }
    if (opts.html) { var d = document.createElement('div'); d.innerHTML = opts.html; box.appendChild(d); }
    var actions = document.createElement('div');
    actions.className = 'modal-actions';
    (opts.actions || [{ label: I18n.t('common.close') }]).forEach(function (a) {
      var b = document.createElement('button');
      b.className = 'btn' + (a.primary ? ' primary' : '');
      b.setAttribute('data-focusable', '');
      b.textContent = a.label;
      b.addEventListener('click', function () {
        App.closeModal();
        if (a.onClick) a.onClick();
      });
      actions.appendChild(b);
    });
    box.appendChild(actions);
    backdrop.classList.add('active');
    Focus.set(box);
  }

  window.App = {
    get current() { return current; },
    get stack() { return stack.slice(); },

    init: function () {
      if (booted) return;
      booted = true;
      showScreen('splash');
      var settings = Store.getSettings();
      I18n.load(settings.language || 'pt-BR').then(function () {
        I18n.apply();
        App.boot();
      }).catch(function () { App.boot(); });
    },

    boot: function () {
      var profile = Store.getProfile();
      var session = Store.getSession();
      if (!profile || !session) {
        setTimeout(function () { App.show('connect'); }, 900);
        return;
      }
      // Sessão existente: revalida a licença em background, sem bloquear.
      if (window.License) {
        License.check().then(function (res) {
          if (res && res.ok) { App.show('home'); }
          else { App.handleLicenseDenied(res); }
        }).catch(function () {
          // Sem rede: usa o cache de licença (tolerância offline de 72h).
          App.show('home');
        });
      } else { App.show('home'); }
      this.startLicenseTimer();
    },

    show: function (screenId, params, replace) {
      if (SCREENS.indexOf(screenId) < 0) { console.warn('[GPTV] tela desconhecida:', screenId); return; }
      if (!replace && current && current !== screenId) stack.push({ id: current, params: null });
      showScreen(screenId);
      render(screenId, params);
    },

    goBack: function () {
      var modalOpen = document.getElementById('modal-backdrop').classList.contains('active');
      if (modalOpen) { this.closeModal(); return; }
      if (current === 'player' && window.Player) { Player.stop(); }
      var prev = stack.pop();
      if (prev) { showScreen(prev.id); render(prev.id, prev.params || {}); }
      else if (current !== 'home' && current !== 'connect') { this.show('home', null, true); }
      else if (current === 'home') { this.show('connect', null, true); }
      // Na tela connect sem pilha, Voltar não faz nada (não fecha o app sozinho).
    },

    closeModal: function () {
      document.getElementById('modal-backdrop').classList.remove('active');
      var section = current && el(current);
      if (section) Focus.set(section);
    },

    modal: modal,

    /** Erro global de rede: tela de erro com retry. */
    networkError: function (message, retryFn) {
      modal({
        title: I18n.t('error.offlineTitle'),
        body: message || I18n.t('common.networkError'),
        actions: [
          { label: I18n.t('common.retry'), primary: true, onClick: retryFn || null },
          { label: I18n.t('common.close') }
        ]
      });
    },

    handleLicenseDenied: function (res) {
      var expired = res && (res.reason === 'expired' || res.reason === 'trial_ended');
      modal({
        title: I18n.t(expired ? 'error.licenseExpiredTitle' : 'error.offlineTitle'),
        body: I18n.t(expired ? 'error.licenseExpiredBody' : 'common.networkError'),
        actions: [
          { label: I18n.t('error.goToPayment'), primary: true, onClick: function () { App.show('payment'); } },
          { label: I18n.t('common.close') }
        ]
      });
    },

    /** Verificação periódica: só modo Xtream (código não expira). */
    startLicenseTimer: function () {
      this.stopLicenseTimer();
      var profile = Store.getProfile();
      if (!profile || profile.mode === 'code') return;
      var minutes = (window.GPTV_CONFIG && GPTV_CONFIG.licenseCheckMinutes) || 15;
      licenseTimer = setInterval(function () {
        if (!window.License) return;
        License.check().then(function (res) {
          if (res && !res.ok) App.handleLicenseDenied(res);
        }).catch(function () { /* offline: mantém o uso, tolerância de 72h */ });
      }, minutes * 60 * 1000);
    },

    stopLicenseTimer: function () {
      if (licenseTimer) { clearInterval(licenseTimer); licenseTimer = null; }
    },

    logout: function () {
      this.stopLicenseTimer();
      if (window.Player) Player.stop();
      Store.logout();
      stack = [];
      this.show('connect', null, true);
    },

    /** Interceptação de teclas antes do Focus (teclado virtual / código).
     *  Retorna true se a tecla foi consumida. Definido por Screens.*. */
    keyIntercept: null
  };

  // Erros não tratados viram diálogo, nunca tela branca.
  window.addEventListener('error', function (e) {
    console.error('[GPTV] erro global', e.error || e.message);
  });

  document.addEventListener('DOMContentLoaded', function () { App.init(); });
  // Se o script carregou após o DOMContentLoaded (caso raro em Tizen).
  if (document.readyState !== 'loading') App.init();
})();
