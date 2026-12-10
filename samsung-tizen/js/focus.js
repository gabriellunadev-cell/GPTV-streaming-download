/* GPTV Streaming — Samsung Tizen v0.1.0
 * Focus: navegação espacial por controle remoto (sem biblioteca).
 * Setas movem para o elemento focável mais próximo na direção, usando
 * getBoundingClientRect + pontuação por distância e alinhamento.
 * O anel de foco é a classe CSS `.focused` (não dependa só de :focus).
 *
 * Teclas Tizen: 37/38/39/40 setas, 13 Enter, 10009 Voltar,
 * 403 vermelho, 404 verde, 405 amarelo, 406 azul, 48–57 dígitos.
 *
 * Teclas coloridas (iguais às do Android TV — TvShell.kt):
 *   vermelho (403) = voltar (o mesmo que a tecla Voltar/10009)
 *   verde (404)    = reproduzir o canal em foco (ou o primeiro ao vivo)
 *   amarelo (405)  = buscar
 *   azul (406)     = histórico
 * O mapeamento vive em App.render (js/app.js): cada tela pode
 * sobrescrevê-lo via Screens.colorActions[tela] + setColorActions.
 * Telas do guia tratam amarelo/azul no próprio Nav e deixam
 * vermelho/verde caírem até aqui. Dentro do player, vermelho/verde
 * pausam e retomam (comportamento local do PlayerScreen).
 */
(function () {
  'use strict';

  var KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40,
    ENTER: 13, BACK: 10009,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406
  };

  var container = document.body;
  var current = null;
  // Ações das teclas coloridas por tela: { red, green, yellow, blue } = fn | null
  var colorActions = {};

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    var s = getComputedStyle(el);
    return s.display !== 'none' && s.visibility !== 'hidden';
  }

  function focusables() {
    var els = container.querySelectorAll(
      '[data-focusable], button, input, select, [tabindex], a[href]'
    );
    var out = [];
    Array.prototype.forEach.call(els, function (el) {
      if (el.disabled) return;
      if (el.getAttribute('tabindex') === '-1') return;
      if (!isVisible(el)) return;
      // Só elementos dentro da tela ativa.
      var screen = el.closest('.screen');
      if (screen && !screen.classList.contains('active')) return;
      out.push(el);
    });
    return out;
  }

  function center(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

  /** Pontuação: menor = melhor. Penaliza desvio do eixo e distância. */
  function score(from, to, dir) {
    var a = center(from), b = center(to);
    var dx = b.x - a.x, dy = b.y - a.y;
    var primary, secondary;
    if (dir === 'left') { if (dx >= -4) return Infinity; primary = -dx; secondary = Math.abs(dy); }
    if (dir === 'right') { if (dx <= 4) return Infinity; primary = dx; secondary = Math.abs(dy); }
    if (dir === 'up') { if (dy >= -4) return Infinity; primary = -dy; secondary = Math.abs(dx); }
    if (dir === 'down') { if (dy <= 4) return Infinity; primary = dy; secondary = Math.abs(dx); }
    // Desvio lateral pesa mais que distância em linha reta.
    return primary + secondary * 2.2;
  }

  function applyFocus(el) {
    if (current) current.classList.remove('focused');
    current = el;
    if (el) {
      el.classList.add('focused');
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (_) {} }
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  window.Focus = {
    KEY: KEY,
    get current() { return current; },

    /** Define o container de busca e o foco inicial (primeiro focável). */
    set: function (root, preferred) {
      container = root || document.body;
      var target = null;
      if (preferred) {
        target = typeof preferred === 'string' ? container.querySelector(preferred) : preferred;
        if (target && !isVisible(target)) target = null;
      }
      if (!target) {
        var list = focusables();
        target = list[0] || null;
      }
      applyFocus(target);
      return target;
    },

    setColorActions: function (actions) { colorActions = actions || {}; },

    move: function (dir) {
      var list = focusables();
      if (!list.length) return false;
      if (!current || !document.contains(current)) { applyFocus(list[0]); return true; }
      var from = current.getBoundingClientRect();
      var best = null, bestScore = Infinity;
      list.forEach(function (el) {
        if (el === current) return;
        var s = score(from, el.getBoundingClientRect(), dir);
        if (s < bestScore) { bestScore = s; best = el; }
      });
      if (best) { applyFocus(best); return true; }
      return false;
    },

    activate: function () {
      if (!current) return false;
      current.click();
      return true;
    },

    /** Despacha uma tecla bruta do controle remoto. Retorna true se tratada. */
    handleKey: function (keyCode) {
      switch (keyCode) {
        case KEY.LEFT: return this.move('left');
        case KEY.RIGHT: return this.move('right');
        case KEY.UP: return this.move('up');
        case KEY.DOWN: return this.move('down');
        case KEY.ENTER: return this.activate();
        case KEY.BACK:
          if (window.App) { App.goBack(); return true; }
          return false;
        case KEY.RED: if (colorActions.red) { colorActions.red(); return true; } return false;
        case KEY.GREEN: if (colorActions.green) { colorActions.green(); return true; } return false;
        case KEY.YELLOW: if (colorActions.yellow) { colorActions.yellow(); return true; } return false;
        case KEY.BLUE: if (colorActions.blue) { colorActions.blue(); return true; } return false;
        default: return false;
      }
    }
  };

  // Teclas de dígitos (48–57) são entregues ao componente ativo (teclado
  // virtual / campo de código) via evento próprio; não são tratadas aqui.
  document.addEventListener('keydown', function (e) {
    if (window.App && App.keyIntercept && App.keyIntercept(e.keyCode, e)) return;
    if (Focus.handleKey(e.keyCode)) { e.preventDefault(); e.stopPropagation(); }
  });
})();
