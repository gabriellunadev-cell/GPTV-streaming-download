/**
 * samsung-tizen/js/parental.js — ParentalControl
 * ============================================================
 * Controle parental básico (v0.1): PIN de 4 dígitos, guardado
 * localmente (Store do construtor A), bloqueio de conteúdo adulto
 * (canais/filmes/séries marcados como adultos).
 *
 * - O PIN é armazenado como hash simples (não reversível) — não é
 *   segurança bancária, apenas bloqueio casual por controle remoto.
 * - A tela de digitação do PIN é renderizada pelo módulo (um overlay
 *   com 4 campos) e navegável por controle remoto (dígitos 0-9,
 *   BACK cancela).
 * - O bloqueio sobrepõe o player: antes de reproduzir conteúdo
 *   adulto, Screens.player pede o PIN.
 *
 * Dependências: Store (construtor A), Focus (construtor A, opcional).
 *
 * Chaves i18n usadas neste arquivo:
 *   parental.title, parental.enterPin, parental.setPin,
 *   parental.changePin, parental.currentPin, parental.newPin,
 *   parental.confirmPin, parental.wrongPin, parental.pinMismatch,
 *   parental.pinSet, parental.pinRemoved, parental.adultBlocked,
 *   parental.pinRequired, parental.cancel
 */

(function (global) {
  'use strict';

  var PIN_KEY = 'parental.pinHash';
  var LOCKED_UNTIL_KEY = 'parental.unlockedUntil';
  var UNLOCK_SESSION_MS = 30 * 60 * 1000; // 30 min desbloqueado por sessão

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  function storeGet(key, fallback) {
    try {
      if (global.Store && typeof global.Store.get === 'function') {
        var v = global.Store.get(key, fallback);
        return v === undefined || v === null ? fallback : v;
      }
    } catch (e) {}
    return fallback;
  }

  function storeSet(key, value) {
    try {
      if (global.Store && typeof global.Store.set === 'function') {
        global.Store.set(key, value);
      }
    } catch (e) {}
  }

  function storeRemove(key) {
    try {
      if (global.Store && typeof global.Store.remove === 'function') {
        global.Store.remove(key);
      }
    } catch (e) {}
  }

  /** Hash simples (FNV-1a + sal fixo local) — bloqueio casual, não criptografia. */
  function hashPin(pin) {
    var salted = 'gptv-parental|' + String(pin);
    var h = 0x811c9dc5;
    for (var i = 0; i < salted.length; i++) {
      h ^= salted.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return 'fnv1a:' + h.toString(16);
  }

  function isValidPin(pin) {
    return /^\d{4}$/.test(String(pin || ''));
  }

  var ParentalControl = {

    /** true quando há um PIN definido. */
    isEnabled: function () {
      return !!storeGet(PIN_KEY, null);
    },

    /** Define o PIN pela primeira vez. Devolve {ok, error?}. */
    setPin: function (pin, confirmPin) {
      if (!isValidPin(pin)) return { ok: false, error: 'invalid' };
      if (String(pin) !== String(confirmPin)) {
        return { ok: false, error: 'mismatch', message: t('parental.pinMismatch', 'Os PINs não conferem. Digite novamente.') };
      }
      storeSet(PIN_KEY, hashPin(pin));
      return { ok: true, message: t('parental.pinSet', 'PIN definido com sucesso.') };
    },

    /** Altera o PIN (exige o atual). Devolve {ok, error?, message?}. */
    changePin: function (currentPin, newPin, confirmPin) {
      if (!this.verify(currentPin)) {
        return { ok: false, error: 'wrong', message: t('parental.wrongPin', 'PIN atual incorreto.') };
      }
      return this.setPin(newPin, confirmPin);
    },

    /** Remove o PIN (exige o atual). */
    removePin: function (currentPin) {
      if (!this.verify(currentPin)) {
        return { ok: false, error: 'wrong', message: t('parental.wrongPin', 'PIN atual incorreto.') };
      }
      storeRemove(PIN_KEY);
      storeRemove(LOCKED_UNTIL_KEY);
      return { ok: true, message: t('parental.pinRemoved', 'Controle parental desativado.') };
    },

    /** Verifica um PIN digitado contra o guardado. */
    verify: function (pin) {
      var stored = storeGet(PIN_KEY, null);
      if (!stored) return false;
      return hashPin(pin) === stored;
    },

    /** true quando o conteúdo é adulto e o bloqueio está ativo. */
    isBlocked: function (item) {
      if (!this.isEnabled()) return false;
      if (!item) return false;
      if (item.isAdult) return true;
      // Categoria adulta: o chamador pode passar categoryIsAdult.
      if (item.categoryIsAdult) return true;
      return false;
    },

    /** true quando a sessão atual já foi desbloqueada (30 min). */
    isUnlocked: function () {
      var until = storeGet(LOCKED_UNTIL_KEY, 0);
      return !!until && Date.now() < until;
    },

    /** Marca a sessão como desbloqueada por 30 minutos. */
    unlockSession: function () {
      storeSet(LOCKED_UNTIL_KEY, Date.now() + UNLOCK_SESSION_MS);
    },

    lockSession: function () {
      storeRemove(LOCKED_UNTIL_KEY);
    },

    /**
     * Garante acesso a um item adulto: se bloqueado e a sessão não
     * está desbloqueada, abre a tela de PIN.
     * @param {Object} item conteúdo a verificar
     * @param {Function} onAllowed chamado quando o acesso é liberado
     * @param {Function} [onDenied] chamado quando o usuário cancela
     * @returns {boolean} true se o acesso já estava liberado
     */
    ensureAccess: function (item, onAllowed, onDenied) {
      if (!this.isBlocked(item) || this.isUnlocked()) {
        if (typeof onAllowed === 'function') onAllowed();
        return true;
      }
      this.showPinScreen(function (ok) {
        if (ok) {
          ParentalControl.unlockSession();
          if (typeof onAllowed === 'function') onAllowed();
        } else if (typeof onDenied === 'function') {
          onDenied();
        }
      });
      return false;
    },

    // ---- Tela de PIN (overlay, controle remoto) ---------------------
    _pinOverlay: null,
    _pinCallback: null,
    _pinDigits: '',

    /**
     * Abre o overlay de digitação do PIN.
     * @param {Function} cb(ok:boolean) — ok=true quando o PIN confere.
     * Teclas: dígitos 0-9 preenchem, BACK/RETURN cancela.
     */
    showPinScreen: function (cb) {
      var self = this;
      this._pinCallback = typeof cb === 'function' ? cb : null;
      this._pinDigits = '';
      this.hidePinScreen();

      var overlay = document.createElement('div');
      overlay.id = 'parental-pin-overlay';
      overlay.className = 'parental-pin-overlay';
      overlay.innerHTML =
        '<div class="parental-pin-card">' +
          '<div class="parental-pin-title">' + esc(t('parental.title', 'Controle parental')) + '</div>' +
          '<div class="parental-pin-text">' + esc(t('parental.pinRequired', 'Digite o PIN de 4 dígitos para continuar.')) + '</div>' +
          '<div class="parental-pin-dots" id="parental-pin-dots">' +
            '<span class="pin-dot"></span><span class="pin-dot"></span>' +
            '<span class="pin-dot"></span><span class="pin-dot"></span>' +
          '</div>' +
          '<div class="parental-pin-error" id="parental-pin-error"></div>' +
          '<div class="parental-pin-hint">' + esc(t('parental.cancel', 'Pressione Voltar para cancelar')) + '</div>' +
        '</div>';
      document.body.appendChild(overlay);
      this._pinOverlay = overlay;

      this._pinKeyHandler = function (e) {
        var key = e.keyCode || e.which;
        // Dígitos 0-9 (teclado e controle remoto Tizen).
        if (key >= 48 && key <= 57) {
          self._pinDigit(String.fromCharCode(key));
          e.preventDefault();
          return;
        }
        // BACK / RETURN (10009 = RETURN no Tizen, 461 = BACK).
        if (key === 10009 || key === 461 || key === 27) {
          self._pinDone(false);
          e.preventDefault();
        }
      };
      document.addEventListener('keydown', this._pinKeyHandler, true);
      this._renderPinDots();
    },

    _pinDigit: function (d) {
      if (this._pinDigits.length >= 4) return;
      this._pinDigits += d;
      this._renderPinDots();
      if (this._pinDigits.length === 4) {
        var ok = this.verify(this._pinDigits);
        if (ok) {
          this._pinDone(true);
        } else {
          var errEl = document.getElementById('parental-pin-error');
          if (errEl) errEl.textContent = t('parental.wrongPin', 'PIN incorreto. Tente novamente.');
          this._pinDigits = '';
          var self = this;
          setTimeout(function () { self._renderPinDots(); }, 150);
        }
      }
    },

    _renderPinDots: function () {
      var dots = document.getElementById('parental-pin-dots');
      if (!dots) return;
      var spans = dots.querySelectorAll('.pin-dot');
      for (var i = 0; i < spans.length; i++) {
        spans[i].classList.toggle('filled', i < this._pinDigits.length);
      }
      var errEl = document.getElementById('parental-pin-error');
      if (errEl && this._pinDigits.length === 0) errEl.textContent = '';
    },

    _pinDone: function (ok) {
      var cb = this._pinCallback;
      this.hidePinScreen();
      if (cb) cb(ok);
    },

    hidePinScreen: function () {
      if (this._pinKeyHandler) {
        document.removeEventListener('keydown', this._pinKeyHandler, true);
        this._pinKeyHandler = null;
      }
      if (this._pinOverlay && this._pinOverlay.parentNode) {
        this._pinOverlay.parentNode.removeChild(this._pinOverlay);
      }
      this._pinOverlay = null;
      this._pinCallback = null;
      this._pinDigits = '';
    }
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  global.ParentalControl = ParentalControl;
})(typeof window !== 'undefined' ? window : this);
