/* GPTV Streaming for Samsung Tizen — v0.1.0
 *
 * Payment — Paggone / Pix (monthly subscription)
 * ============================================================
 * CONTRATO ESPERADO DO BACKEND (ver docs/PAGGONE.md)
 *
 * Base: GPTV_CONFIG.controlApiBase (config.js). Nenhuma chave,
 * token ou credencial da Paggone vive neste app — tudo fica
 * só no servidor. O app só chama os dois endpoints abaixo,
 * sempre relativos a controlApiBase:
 *
 *   POST {controlApiBase}/paggone/pix
 *     Request  (JSON): { plan: "monthly", accountId?: string,
 *                        deviceId?: string, language?: "pt-BR"|"en"|"es" }
 *     Response (JSON): {
 *       orderId: string,                 // id do pedido no backend
 *       amount: number,                  // valor em reais, definido no backend
 *       currency: "BRL",
 *       pixQrCode: string,               // base64 ("data:image/png;base64,...")
 *                                         // OU URL https do QR Code
 *       pixCopyPaste: string,            // código EMV copia-e-cola do Pix
 *       expiresAt: string                // ISO 8601, ex.: "2026-12-10T12:30:00Z"
 *     }
 *     Erros: HTTP 4xx/5xx com { error: string, message?: string }.
 *
 *   GET {controlApiBase}/paggone/status?orderId=<orderId>
 *     Response (JSON): {
 *       orderId: string,
 *       status: "pending" | "paid" | "expired" | "cancelled" | "failed",
 *       paidAt?: string,                 // ISO 8601, quando status === "paid"
 *       licenseValidUntil?: string       // ISO 8601, nova validade da licença
 *     }
 *
 * FLUXO
 *   createPix() -> exibe QR + copia-e-cola -> startPolling()
 *   (GET /paggone/status a cada 5 s) -> status "paid" ->
 *   LicenseGate.check() revalida a licença via /license/status
 *   e libera o acesso. O backend é quem atualiza a licença
 *   quando a Paggone confirma o pagamento (webhook no servidor);
 *   o app nunca decide sozinho que algo foi pago.
 *
 * GLOBAIS USADOS (definidos por outros módulos):
 *   GPTV_CONFIG — config.js (controlApiBase, monthlyPrice, paggone)
 *   LicenseGate  — js/license.js (construtor B), método check()
 *   I18n         — js/i18n.js (construtor B), método t(key, vars)
 *   Store        — js/store.js (construtor B), get/set persistente
 *
 * DIFERENÇA PARA O ANDROID: o modelo Android usa Google Play
 * Billing (anual `gptv_anual` + vitalício `gptv_premium_vitalicia`).
 * Este app Samsung NÃO usa Play Billing: a cobrança é mensal,
 * via Paggone/Pix, conforme a regra do GPTV Streaming.
 */

(function (global) {
  'use strict';

  var POLL_INTERVAL_MS = 5000;          // polling de confirmação: 5 s
  var POLL_TIMEOUT_MS = 15 * 60 * 1000; // para após 15 min (validade típica do Pix)
  var REQUEST_TIMEOUT_MS = 30000;       // timeout de cada requisição HTTP

  function t(key, vars) {
    if (global.I18n && typeof global.I18n.t === 'function') return global.I18n.t(key, vars);
    return key;
  }

  function config() {
    return global.GPTV_CONFIG || {};
  }

  function paggoneConfig() {
    return config().paggone || {};
  }

  function baseUrl() {
    var base = (config().controlApiBase || '').replace(/\/+$/, '');
    return base;
  }

  function pixEndpoint() {
    return paggoneConfig().pixEndpoint || '/paggone/pix';
  }

  function statusEndpoint() {
    return paggoneConfig().statusEndpoint || '/paggone/status';
  }

  function joinUrl(path) {
    if (!path) return baseUrl();
    if (/^https?:\/\//i.test(path)) return path;
    return baseUrl() + (path.charAt(0) === '/' ? path : '/' + path);
  }

  /** fetch com timeout (AbortController), compatível com o WebView Tizen. */
  function fetchWithTimeout(url, options, timeoutMs) {
    var controller = null;
    var timer = null;
    var fetchOptions = options || {};
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      fetchOptions.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, timeoutMs || REQUEST_TIMEOUT_MS);
    }
    return fetch(url, fetchOptions).then(function (response) {
      if (timer) clearTimeout(timer);
      return response;
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function readErrorMessage(response, fallbackKey) {
    return response.json().then(function (body) {
      if (body && (body.message || body.error)) return body.message || body.error;
      return t(fallbackKey);
    }).catch(function () {
      return t(fallbackKey);
    });
  }

  function formatAmount(amount) {
    if (typeof amount !== 'number' || isNaN(amount)) return null;
    var lang = (global.I18n && global.I18n.language) || 'pt-BR';
    try {
      return new Intl.NumberFormat(lang, { style: 'currency', currency: 'BRL' }).format(amount);
    } catch (e) {
      return 'R$ ' + amount.toFixed(2).replace('.', ',');
    }
  }

  var Payment = {
    /** Pedido Pix ativo (ou null). { orderId, amount, currency, pixQrCode, pixCopyPaste, expiresAt } */
    currentOrder: null,
    /** Estado: 'idle' | 'creating' | 'waiting' | 'paid' | 'expired' | 'error' */
    state: 'idle',
    /** Última mensagem de erro amigável (já traduzida), ou null. */
    lastError: null,

    _pollTimer: null,
    _pollStartedAt: 0,
    _listeners: [],

    /**
     * Assina mudanças de estado. listener(state, order) — devolve
     * uma função para cancelar a assinatura.
     */
    onChange: function (listener) {
      if (typeof listener !== 'function') return function () {};
      this._listeners.push(listener);
      var self = this;
      return function () {
        self._listeners = self._listeners.filter(function (fn) { return fn !== listener; });
      };
    },

    _emit: function () {
      var self = this;
      this._listeners.forEach(function (fn) {
        try { fn(self.state, self.currentOrder); } catch (e) { /* listener não pode quebrar o fluxo */ }
      });
    },

    _setState: function (state, error) {
      this.state = state;
      this.lastError = error || null;
      this._emit();
    },

    /**
     * Cria um Pix mensal no backend (Paggone).
     * @param {Object} [opts] — { plan: 'monthly' } (único plano da v0.1)
     * @returns {Promise<Object>} o pedido: { orderId, amount, currency,
     *   pixQrCode, pixCopyPaste, expiresAt }
     */
    createPix: function (opts) {
      var self = this;
      var plan = (opts && opts.plan) || 'monthly';
      if (self.state === 'creating') return Promise.reject(new Error(t('payment.creatingPix')));
      if (!baseUrl()) {
        var noBase = new Error(t('errors.server'));
        self._setState('error', noBase.message);
        return Promise.reject(noBase);
      }

      self._setState('creating');
      var body = { plan: plan };
      try {
        if (global.Store) {
          var accountId = global.Store.get('accountId');
          var deviceId = global.Store.get('deviceId');
          if (accountId) body.accountId = accountId;
          if (deviceId) body.deviceId = deviceId;
        }
        if (global.I18n && global.I18n.language) body.language = global.I18n.language;
      } catch (e) { /* dados opcionais: nunca bloqueiam a criação do Pix */ }

      return fetchWithTimeout(joinUrl(pixEndpoint()), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (response) {
        if (!response.ok) return readErrorMessage(response, 'payment.errorCreate').then(function (msg) { throw new Error(msg); });
        return response.json();
      }).then(function (data) {
        if (!data || !data.orderId || !data.pixCopyPaste) {
          throw new Error(t('payment.errorCreate'));
        }
        self.currentOrder = {
          orderId: data.orderId,
          amount: typeof data.amount === 'number' ? data.amount : null,
          currency: data.currency || 'BRL',
          pixQrCode: data.pixQrCode || null,
          pixCopyPaste: data.pixCopyPaste,
          expiresAt: data.expiresAt || null
        };
        self._setState('waiting');
        return self.currentOrder;
      }).catch(function (err) {
        var message = (err && err.name === 'AbortError') ? t('errors.timeout') : (err && err.message) || t('payment.errorCreate');
        self._setState('error', message);
        throw new Error(message);
      });
    },

    /**
     * Consulta o status de um pedido no backend.
     * @returns {Promise<Object>} { orderId, status, paidAt?, licenseValidUntil? }
     */
    checkStatus: function (orderId) {
      var id = orderId || (this.currentOrder && this.currentOrder.orderId);
      if (!id) return Promise.reject(new Error(t('payment.errorStatus')));
      var url = joinUrl(statusEndpoint()) + '?orderId=' + encodeURIComponent(id);
      return fetchWithTimeout(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' }
      }).then(function (response) {
        if (!response.ok) return readErrorMessage(response, 'payment.errorStatus').then(function (msg) { throw new Error(msg); });
        return response.json();
      }).then(function (data) {
        if (!data || !data.status) throw new Error(t('payment.errorStatus'));
        return data;
      });
    },

    /**
     * Inicia o polling de confirmação (a cada 5 s) do pedido ativo.
     * Ao confirmar, revalida a licença via LicenseGate.check() e
     * libera o acesso. onPaid é chamado com o status confirmado.
     * Para com stopPolling() ou ao atingir o timeout / expiração.
     */
    startPolling: function (onPaid, onExpired) {
      var self = this;
      self.stopPolling();
      if (!self.currentOrder || !self.currentOrder.orderId) return false;
      self._pollStartedAt = Date.now();

      function tick() {
        if (Date.now() - self._pollStartedAt > POLL_TIMEOUT_MS) {
          self.stopPolling();
          self._setState('expired', t('payment.timeout'));
          if (typeof onExpired === 'function') onExpired(self.currentOrder);
          return;
        }
        self.checkStatus().then(function (status) {
          if (status.status === 'paid') {
            self.stopPolling();
            self._confirmPaid(status, onPaid);
          } else if (status.status === 'expired' || status.status === 'cancelled') {
            self.stopPolling();
            self._setState('expired', t('payment.expired'));
            if (typeof onExpired === 'function') onExpired(self.currentOrder);
          } else if (status.status === 'failed') {
            self.stopPolling();
            self._setState('error', t('payment.errorStatus'));
          }
          // 'pending': continua o polling no próximo ciclo.
        }).catch(function () {
          // Falha transitória de rede: não aborta o polling, tenta de novo.
          // A tela mostra payment.errorStatus apenas como aviso leve.
        });
      }

      self._pollTimer = setInterval(tick, POLL_INTERVAL_MS);
      tick();
      return true;
    },

    /** Para o polling de confirmação (sem cancelar o pedido). */
    stopPolling: function () {
      if (this._pollTimer) {
        clearInterval(this._pollTimer);
        this._pollTimer = null;
      }
    },

    /**
     * Cancela o pedido ativo: para o polling e limpa o estado.
     * Não estorna nada — o Pix simplesmente deixa de ser aguardado;
     * o cancelamento definitivo, se houver, é do backend.
     */
    cancel: function () {
      this.stopPolling();
      this.currentOrder = null;
      this._setState('idle');
    },

    /**
     * Copia o código copia-e-cola para a área de transferência.
     * Tizen não garante clipboard via navigator.clipboard, então
     * tenta a API moderna e cai para o fallback com textarea.
     * @returns {Promise<boolean>} true se copiou.
     */
    copyCode: function () {
      var code = this.currentOrder && this.currentOrder.pixCopyPaste;
      if (!code) return Promise.resolve(false);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(code).then(function () { return true; }).catch(function () {
          return Payment._copyFallback(code);
        });
      }
      return Promise.resolve(this._copyFallback(code));
    },

    _copyFallback: function (code) {
      try {
        var ta = document.createElement('textarea');
        ta.value = code;
        ta.setAttribute('readonly', '');
        ta.style.position = 'absolute';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (e) {
        return false;
      }
    },

    /** Valor formatado do pedido ativo, ou o preço configurado, ou null. */
    displayPrice: function () {
      if (this.currentOrder && typeof this.currentOrder.amount === 'number') {
        return formatAmount(this.currentOrder.amount);
      }
      var configured = config().monthlyPrice;
      if (typeof configured === 'number') return formatAmount(configured);
      return null; // preço vem do backend; sem ele, a tela exibe payment.priceUnknown
    },

    _confirmPaid: function (status, onPaid) {
      var self = this;
      self._setState('paid');
      var gate = global.LicenseGate;
      var done = function () {
        if (typeof onPaid === 'function') onPaid(status);
      };
      // A liberação real é a revalidação da licença no backend:
      // o backend já atualizou a licença quando a Paggone confirmou.
      if (gate && typeof gate.check === 'function') {
        Promise.resolve(gate.check()).then(done, done);
      } else {
        done();
      }
    }
  };

  global.Payment = Payment;
})(window);
