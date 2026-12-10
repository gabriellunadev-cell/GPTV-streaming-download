/* GPTV Streaming — Samsung Tizen v0.1.0
 * Splash: barra de progresso do carregamento inicial real (modelo
 * Android: SplashScreen usa LinearProgressIndicator + texto).
 *
 * O progresso é determinado (0–100) e só avança quando a etapa
 * correspondente termina — nunca é um temporizador falso:
 *   iniciar (8%) → configurações/idioma (30%) → dados salvos (55%)
 *   → verificação da licença (75%) → pronto (100%).
 * As etapas são marcadas por App.init/App.boot; este módulo só
 * desenha a barra e o texto da etapa atual no #screen-splash.
 */
(function (global) {
  'use strict';

  // Porcentagem de cada etapa do boot (chaves de Splash.step()).
  var STEPS = {
    start: 8,      // app iniciado, splash visível
    settings: 30,  // configurações e idioma carregados
    data: 55,      // sessão/perfil salvos lidos
    license: 75,   // licença verificada (ou cache offline)
    ready: 100     // pronto para abrir a próxima tela
  };

  function setProgress(pct, key) {
    pct = Math.max(0, Math.min(100, Math.round(pct || 0)));
    var fill = document.getElementById('splash-progress-fill');
    var bar = document.getElementById('splash-progress');
    var status = document.getElementById('splash-status');
    var pctEl = document.getElementById('splash-percent');
    if (fill) fill.style.width = pct + '%';
    if (bar) bar.setAttribute('aria-valuenow', String(pct));
    if (pctEl) pctEl.textContent = pct + '%';
    if (status && key) {
      // Só troca o texto quando a tradução existe; antes do i18n
      // carregar, I18n.t devolve a própria chave — aí mantém o texto
      // estático do HTML em vez de exibir a chave crua.
      var text = null;
      try {
        if (global.I18n && typeof global.I18n.t === 'function') {
          var v = I18n.t(key);
          if (v !== key) text = v;
        }
      } catch (e) {}
      if (text !== null) status.textContent = text;
    }
  }

  global.Splash = {
    STEPS: STEPS,
    setProgress: setProgress,
    /** Marca uma etapa do boot: step('license', 'splash.stepLicense'). */
    step: function (name, key) {
      setProgress(STEPS[name] !== undefined ? STEPS[name] : 0, key);
    }
  };
})(window);
