/* GPTV Streaming — Samsung Tizen v0.1.0
 * NavBar: barra de navegação persistente (modelo Android TvShell).
 *
 * Itens: Início, Canais, Filmes, Séries, Minha Lista — a barra do
 * Android tem um item a mais, que o Samsung não oferece.
 * À direita, os atalhos Buscar e Configurações, como na top bar da TV
 * Android. Visível só nas telas principais; o item da tela atual fica
 * marcado (classe .active) e o anel de foco do controle remoto vale
 * para os itens como para qualquer outro elemento focável.
 *
 * Como a barra participa da navegação por setas:
 *   - Ela vive DENTRO da <section> da tela principal ativa, como
 *     primeiro filho, com itens `focusable` + `data-focusable`, para
 *     entrar na navegação espacial do Focus (construtor A) e do Nav
 *     do guia. Seta para cima a partir do conteúdo chega até ela.
 *   - As telas do guia reescrevem o innerHTML da section ao carregar
 *     o catálogo; um MutationObserver reinsere a barra sempre que ela
 *     some da tela ativa. A reinserção é assíncrona (microtask), por
 *     isso não rouba o foco inicial que o guia coloca no conteúdo.
 *   - Enter sobre um item da barra é tratado aqui, em captura e
 *     antes do Nav do guia: o onOk de cada tela do guia só conhece
 *     as suas próprias ações, então o Enter da barra precisa deste
 *     atalho. O clique de mouse continua funcionando normalmente.
 */
(function (global) {
  'use strict';

  var MAIN_SCREENS = ['home', 'channels', 'movies', 'series', 'mylist'];

  // Ordem igual à do Android (TvShell/MobileShell), sem o item extra.
  var ITEMS = [
    { route: 'home', labelKey: 'nav.home' },
    { route: 'channels', labelKey: 'nav.channels' },
    { route: 'movies', labelKey: 'nav.movies' },
    { route: 'series', labelKey: 'nav.series' },
    { route: 'mylist', labelKey: 'nav.mylist' }
  ];

  var ACTIONS = [
    { route: 'search', labelKey: 'nav.search' },
    { route: 'settings', labelKey: 'nav.settings' }
  ];

  var node = null;      // <nav> único, movido entre as sections principais
  var activeRoute = null;
  var observing = false;

  function t(key) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') return global.I18n.t(key);
    } catch (e) {}
    return key;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function build() {
    var nav = document.createElement('nav');
    nav.className = 'main-nav';
    nav.setAttribute('aria-label', t('nav.label'));

    var brand = document.createElement('div');
    brand.className = 'main-nav-brand';
    brand.innerHTML = 'GPTV <span>STREAMING</span>';
    nav.appendChild(brand);

    var items = document.createElement('div');
    items.className = 'main-nav-items';
    ITEMS.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'main-nav-item focusable';
      b.setAttribute('data-focusable', '');
      b.setAttribute('data-nav-target', item.route);
      b.setAttribute('data-action', 'goto');
      b.setAttribute('data-target', item.route);
      b.textContent = t(item.labelKey);
      items.appendChild(b);
    });
    nav.appendChild(items);

    var actions = document.createElement('div');
    actions.className = 'main-nav-actions';
    ACTIONS.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'main-nav-item focusable';
      b.setAttribute('data-focusable', '');
      b.setAttribute('data-nav-target', item.route);
      b.textContent = t(item.labelKey);
      actions.appendChild(b);
    });
    nav.appendChild(actions);

    // Clique (mouse): navega direto; o Enter do controle remoto passa
    // pelo atalho de captura registrado abaixo.
    nav.addEventListener('click', function (e) {
      var el = e.target && e.target.closest
        ? e.target.closest('[data-nav-target]') : null;
      if (!el) return;
      go(el.getAttribute('data-nav-target'));
    });
    return nav;
  }

  function go(route) {
    if (!route) return;
    if (global.App && App.current === route) return; // já está na tela
    if (global.App && typeof App.show === 'function') App.show(route);
  }

  function isMain(screenId) {
    return MAIN_SCREENS.indexOf(screenId) >= 0;
  }

  function section(id) {
    return document.getElementById('screen-' + id);
  }

  function markActive() {
    if (!node) return;
    var btns = node.querySelectorAll('[data-nav-target]');
    Array.prototype.forEach.call(btns, function (b) {
      var on = b.getAttribute('data-nav-target') === activeRoute;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }

  /** Garante a barra na tela indicada (ou fora do DOM, se não for principal). */
  function sync(screenId) {
    activeRoute = screenId;
    if (!isMain(screenId)) {
      if (node && node.parentNode) node.parentNode.removeChild(node);
      return;
    }
    if (!node) node = build();
    var sec = section(screenId);
    if (!sec) return;
    if (node.parentNode !== sec) {
      if (node.parentNode) node.parentNode.removeChild(node);
      sec.insertBefore(node, sec.firstChild);
    }
    sec.classList.add('has-nav');
    markActive();
  }

  /** Reinsere a barra quando uma tela principal reescreve seu conteúdo. */
  function observe() {
    if (observing || typeof MutationObserver === 'undefined') return;
    observing = true;
    var observer = new MutationObserver(function () {
      if (!activeRoute || !isMain(activeRoute)) return;
      var sec = section(activeRoute);
      if (!sec || !sec.classList.contains('active')) return;
      if (node && node.parentNode === sec) return;
      sync(activeRoute);
    });
    MAIN_SCREENS.forEach(function (id) {
      var sec = section(id);
      if (sec) observer.observe(sec, { childList: true });
    });
  }

  // Enter sobre um item da barra: navega antes do Nav do guia (que só
  // conhece as ações da própria tela). Registrado em captura e antes
  // dos handlers do guia porque este script carrega antes dele.
  document.addEventListener('keydown', function (e) {
    var key = e.keyCode || e.which;
    if (key !== 13) return;
    var el = (e.target && e.target.getAttribute) ? e.target : document.activeElement;
    if (!el || !el.hasAttribute || !el.hasAttribute('data-nav-target')) return;
    go(el.getAttribute('data-nav-target'));
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  observe();

  global.NavBar = {
    MAIN_SCREENS: MAIN_SCREENS.slice(),
    isMain: isMain,
    sync: sync
  };
})(window);
