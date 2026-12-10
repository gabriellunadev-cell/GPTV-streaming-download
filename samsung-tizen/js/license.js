/**
 * samsung-tizen/js/license.js — LicenseGate
 * ============================================================
 * Portão de licença do GPTV Streaming (Samsung Tizen v0.1).
 *
 * O trial de 15 dias é controlado pelo SERVIDOR (trial_ledger);
 * este módulo apenas espelha o que /license/status devolve.
 *
 * Estados:
 *   CODE_ACCESS    — acesso por código, sem expiração
 *   TRIAL_ACTIVE   — trial de 15 dias em andamento
 *   TRIAL_EXPIRED  — trial acabou: direciona ao pagamento (construtor C)
 *   ANNUAL_ACTIVE  — assinatura anual ativa
 *   LIFETIME       — acesso vitalício
 *   GRACE_PERIOD   — offline: última licença válida ainda dentro de 72 h
 *   PENDING        — aguardando confirmação do servidor
 *   EXPIRED        — licença expirada (não-trial)
 *   REVOKED        — revogada pelo servidor (tem prioridade sobre o cache)
 *   UNVERIFIED     — nunca verificado / sem dados
 *
 * Regras:
 *   - Cache da última licença VÁLIDA com graça offline de 72 h.
 *   - Revogação confirmada tem prioridade sobre o cache.
 *   - CODE_ACCESS nunca é bloqueado por falha de rede.
 *   - Sem retry em laço: uma tentativa por check() (a UI decide
 *     quando re-tentar).
 *
 * Dependências: ControlApi (js/api/control.js), Store (construtor A).
 *
 * Chaves i18n usadas neste arquivo:
 *   license.trialExpired, license.expired, license.revoked,
 *   license.offlineGrace, license.unverified, license.paymentRequired
 */

(function (global) {
  'use strict';

  var GRACE_MS = 72 * 60 * 60 * 1000; // 72 h de graça offline
  var CACHE_KEY = 'licenseCache';

  var STATES = {
    CODE_ACCESS: 'CODE_ACCESS',
    TRIAL_ACTIVE: 'TRIAL_ACTIVE',
    TRIAL_EXPIRED: 'TRIAL_EXPIRED',
    ANNUAL_ACTIVE: 'ANNUAL_ACTIVE',
    LIFETIME: 'LIFETIME',
    GRACE_PERIOD: 'GRACE_PERIOD',
    PENDING: 'PENDING',
    EXPIRED: 'EXPIRED',
    REVOKED: 'REVOKED',
    UNVERIFIED: 'UNVERIFIED'
  };

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  function now() { return Date.now(); }

  function loadCache() {
    try {
      if (global.Store && typeof global.Store.get === 'function') {
        return global.Store.get(CACHE_KEY, null);
      }
    } catch (e) {}
    return null;
  }

  function saveCache(entry) {
    try {
      if (global.Store && typeof global.Store.set === 'function') {
        global.Store.set(CACHE_KEY, entry);
      }
    } catch (e) {}
  }

  function clearCache() {
    try {
      if (global.Store && typeof global.Store.remove === 'function') {
        global.Store.remove(CACHE_KEY);
      }
    } catch (e) {}
  }

  /**
   * Mapeia a resposta de /license/status para um estado interno.
   * O backend é a fonte da verdade; aqui só normalizamos.
   */
  function mapStatusToState(status) {
    if (!status) return STATES.UNVERIFIED;
    var ls = String(status.licenseStatus || '').toUpperCase();
    var method = String(status.accessMethod || '').toUpperCase();

    if (ls === 'REVOKED') return STATES.REVOKED;
    if (method === 'CODE' || ls === 'CODE_ACCESS') return STATES.CODE_ACCESS;
    if (ls === 'LIFETIME') return STATES.LIFETIME;
    if (ls === 'ANNUAL_ACTIVE') return STATES.ANNUAL_ACTIVE;
    if (ls === 'TRIAL_ACTIVE') return STATES.TRIAL_ACTIVE;
    if (ls === 'TRIAL_EXPIRED') return STATES.TRIAL_EXPIRED;
    if (ls === 'EXPIRED') return STATES.EXPIRED;
    if (ls === 'PENDING') return STATES.PENDING;
    if (ls === 'GRACE_PERIOD') return STATES.GRACE_PERIOD;
    return STATES.UNVERIFIED;
  }

  function isAccessState(state) {
    return state === STATES.CODE_ACCESS ||
      state === STATES.TRIAL_ACTIVE ||
      state === STATES.ANNUAL_ACTIVE ||
      state === STATES.LIFETIME ||
      state === STATES.GRACE_PERIOD;
  }

  // Estados que podem ser cacheados como "última licença válida".
  function isCacheableState(state) {
    return state === STATES.CODE_ACCESS ||
      state === STATES.TRIAL_ACTIVE ||
      state === STATES.ANNUAL_ACTIVE ||
      state === STATES.LIFETIME;
  }

  var LicenseGate = {

    STATES: STATES,
    GRACE_MS: GRACE_MS,

    /** Último resultado de check() (ou do cache), ou null. */
    current: null,

    /**
     * Verifica a licença no servidor e atualiza o estado.
     * @returns {Promise<{state:string, accessAllowed:boolean, billingRequired:boolean, trialRemainingSeconds:number, message:string, offline:boolean}>}
     * Nunca rejeita: falha de rede cai para o cache/graça offline.
     */
    check: function () {
      var self = this;
      if (!global.ControlApi || typeof global.ControlApi.licenseStatus !== 'function') {
        return Promise.resolve(self._fromCache('ControlApi indisponível'));
      }
      return global.ControlApi.licenseStatus().then(function (status) {
        var state = mapStatusToState(status);
        var result = {
          state: state,
          accessAllowed: status.accessAllowed === true || isAccessState(state),
          billingRequired: status.billingRequired === true || state === STATES.TRIAL_EXPIRED,
          trialRemainingSeconds: (status.trial && status.trial.remainingSeconds) || 0,
          trialExpiresAt: (status.trial && status.trial.expiresAt) || null,
          licenseType: (status.license && status.license.type) || null,
          licenseExpiresAt: (status.license && status.license.expiresAt) || null,
          message: '',
          offline: false,
          checkedAt: now()
        };

        if (state === STATES.REVOKED) {
          // Revogação confirmada: invalida o cache imediatamente.
          clearCache();
          result.accessAllowed = false;
          result.message = t('license.revoked', 'Acesso revogado. Fale com o suporte.');
        } else if (state === STATES.TRIAL_EXPIRED) {
          result.accessAllowed = false;
          result.billingRequired = true;
          result.message = t('license.trialExpired', 'Seu período grátis de 15 dias terminou. Assine para continuar assistindo.');
        } else if (state === STATES.EXPIRED) {
          result.accessAllowed = false;
          result.billingRequired = true;
          result.message = t('license.expired', 'Sua assinatura expirou. Renove para continuar assistindo.');
        } else if (isCacheableState(state)) {
          // Última licença válida: cacheia com carimbo de verificação.
          saveCache({
            state: state,
            accessAllowed: true,
            trialRemainingSeconds: result.trialRemainingSeconds,
            trialExpiresAt: result.trialExpiresAt,
            licenseType: result.licenseType,
            licenseExpiresAt: result.licenseExpiresAt,
            verifiedAt: now()
          });
        }

        result.ok = result.accessAllowed === true;
        result.reason = state === STATES.TRIAL_EXPIRED ? 'trial_ended'
          : state === STATES.EXPIRED ? 'expired'
          : state === STATES.REVOKED ? 'revoked' : null;
        self.current = result;
        return result;
      }).catch(function () {
        // Falha de rede/servidor: tenta o cache com graça offline.
        return self._fromCache('Falha ao verificar licença');
      });
    },

    /**
     * Resolve o estado a partir do cache (graça offline de 72 h).
     * CODE_ACCESS nunca é bloqueado por falha de rede.
     */
    _fromCache: function (reason) {
      var cached = loadCache();
      var result = {
        state: STATES.UNVERIFIED,
        accessAllowed: false,
        billingRequired: false,
        trialRemainingSeconds: 0,
        trialExpiresAt: null,
        licenseType: null,
        licenseExpiresAt: null,
        message: t('license.unverified', 'Não foi possível verificar sua licença. Verifique a internet da TV.'),
        offline: true,
        checkedAt: now()
      };

      if (cached && cached.state) {
        var ageMs = now() - (cached.verifiedAt || 0);
        var withinGrace = ageMs >= 0 && ageMs <= GRACE_MS;
        var trialStillValid = true;
        if (cached.state === STATES.TRIAL_ACTIVE && cached.trialExpiresAt) {
          trialStillValid = new Date(cached.trialExpiresAt).getTime() > now();
        }
        if (withinGrace && trialStillValid) {
          result.state = STATES.GRACE_PERIOD;
          result.accessAllowed = true;
          result.trialRemainingSeconds = cached.trialRemainingSeconds || 0;
          result.trialExpiresAt = cached.trialExpiresAt || null;
          result.licenseType = cached.licenseType || null;
          result.licenseExpiresAt = cached.licenseExpiresAt || null;
          result.message = t('license.offlineGrace', 'Sem conexão. Usando sua última licença verificada.');
          // CODE_ACCESS em cache: mesmo sem graça, não bloqueia por rede.
          if (cached.state === STATES.CODE_ACCESS) result.state = STATES.CODE_ACCESS;
        } else if (cached.state === STATES.CODE_ACCESS) {
          // CODE nunca é bloqueado por falha de rede.
          result.state = STATES.CODE_ACCESS;
          result.accessAllowed = true;
          result.message = t('license.offlineGrace', 'Sem conexão. Usando sua última licença verificada.');
        }
      }

      this.current = result;
      result.ok = result.accessAllowed === true;
      result.reason = result.state === STATES.TRIAL_EXPIRED ? 'trial_ended'
        : result.state === STATES.EXPIRED ? 'expired'
        : result.state === STATES.REVOKED ? 'revoked' : null;
      return result;
    },

    /** Segundos restantes do trial (0 quando não há trial ativo). */
    trialRemainingSeconds: function () {
      if (this.current && this.current.trialRemainingSeconds) {
        return Math.max(0, Math.floor(this.current.trialRemainingSeconds));
      }
      var cached = loadCache();
      if (cached && cached.trialExpiresAt) {
        var ms = new Date(cached.trialExpiresAt).getTime() - now();
        return Math.max(0, Math.floor(ms / 1000));
      }
      return 0;
    },

    /** Dias restantes do trial (arredondado para cima). */
    trialRemainingDays: function () {
      return Math.ceil(this.trialRemainingSeconds() / 86400);
    },

    /** true quando o estado atual permite assistir. */
    allowsAccess: function () {
      return !!(this.current && this.current.accessAllowed);
    },

    /** true quando o usuário deve ir para a tela de pagamento. */
    needsPayment: function () {
      return !!(this.current && this.current.billingRequired);
    },

    /**
     * Direciona conforme o estado: pagamento quando TRIAL_EXPIRED/
     * EXPIRED, senão devolve o estado para a UI decidir.
     * @returns {'payment'|'ok'} — 'payment' pede App.show('payment').
     */
    routeForState: function () {
      if (!this.current) return 'ok';
      if (this.current.state === STATES.TRIAL_EXPIRED ||
          this.current.state === STATES.EXPIRED) {
        return 'payment';
      }
      return 'ok';
    },

    /** Invalida o cache local (ex.: logout). */
    invalidate: function () {
      clearCache();
      this.current = null;
    }
  };

  global.LicenseGate = LicenseGate;
  global.License = LicenseGate; // alias usado por app.js (License.check())
})(typeof window !== 'undefined' ? window : this);
