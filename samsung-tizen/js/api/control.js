/**
 * samsung-tizen/js/api/control.js — ControlApi
 * ============================================================
 * Cliente HTTP do backend GPTV CONTROL (https://api.gptv.online/api/v1).
 *
 * Endpoints usados:
 *   POST /auth/code          — autenticação por código de acesso
 *   POST /auth/code/link     — vínculo best-effort (username mascarado + DNS)
 *   POST /auth/xtream        — autenticação Xtream via backend
 *   GET  /license/status     — status da licença / trial / cobrança
 *   POST /auth/refresh       — renovação do access token
 *
 * Regras de segurança (obrigatórias):
 *   - A senha Xtream NUNCA é enviada ao backend; só vai ao painel
 *     Xtream do usuário (ver js/api/xtream.js).
 *   - Nenhum log inclui tokens, senhas ou códigos completos.
 *   - Sem retry em laço: 401/403/429 são devolvidos ao chamador com
 *     `retryAfter` (quando o servidor informa) para decisão da UI.
 *
 * Dependências: fetch nativo (Tizen 6.0+), Store (construtor A) para
 * persistir tokens, I18n para mensagens de erro amigáveis.
 *
 * Chaves i18n usadas neste arquivo:
 *   error.network, error.server, error.timeout, error.unauthorized,
 *   error.forbidden, error.tooManyRequests, error.invalidCode,
 *   error.codeExpired, error.unknown
 */

(function (global) {
  'use strict';

  var BASE_URL = 'https://api.gptv.online/api/v1';
  var TIMEOUT_MS = 30000;

  var APP_VERSION = '0.1.0';
  var CLIENT = 'SAMSUNG_TIZEN';
  var PLATFORM = 'TIZEN';

  // ------------------------------------------------------------------
  // Erro padronizado
  // ------------------------------------------------------------------
  /**
   * Erro de API com forma estável para a UI:
   *   { code, status, message, retryAfter }
   * `code` é uma chave curta (ex.: 'unauthorized', 'timeout');
   * `message` já vem traduzida via I18n.t quando disponível.
   */
  function ApiError(code, status, message, retryAfter) {
    var err = new Error(message || code);
    err.name = 'ControlApiError';
    err.code = code;
    err.status = status || 0;
    err.retryAfter = retryAfter || 0;
    return err;
  }

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) { /* I18n indisponível: usa fallback */ }
    return fallback;
  }

  function maskToken(token) {
    if (!token || typeof token !== 'string') return '—';
    if (token.length <= 8) return '****';
    return token.slice(0, 4) + '…' + token.slice(-4);
  }

  // ------------------------------------------------------------------
  // HTTP
  // ------------------------------------------------------------------
  function buildHeaders(extra) {
    var headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'X-GPTV-Client': CLIENT,
      'X-GPTV-Platform': PLATFORM,
      'X-GPTV-App-Version': APP_VERSION
    };
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) headers[k] = extra[k];
      }
    }
    return headers;
  }

  function getAccessToken() {
    try {
      if (global.Store && typeof global.Store.get === 'function') {
        var session = global.Store.get('session', null);
        if (session && session.accessToken) return session.accessToken;
      }
    } catch (e) { /* Store indisponível */ }
    return null;
  }

  function saveSession(session) {
    if (!session) return;
    try {
      if (global.Store && typeof global.Store.set === 'function') {
        var current = global.Store.get('session', {}) || {};
        global.Store.set('session', {
          accessToken: session.accessToken || current.accessToken || null,
          refreshToken: session.refreshToken || current.refreshToken || null,
          updatedAt: Date.now()
        });
      }
    } catch (e) { /* persistência best-effort */ }
  }

  function clearSession() {
    try {
      if (global.Store && typeof global.Store.remove === 'function') {
        global.Store.remove('session');
      }
    } catch (e) { /* ignora */ }
  }

  /**
   * fetch com timeout de 30 s (AbortController). Tizen 6.0+ tem
   * AbortController; se não houver, o fetch segue sem timeout.
   */
  function fetchWithTimeout(url, options) {
    var controller = null;
    var timer = null;
    if (typeof AbortController !== 'undefined') {
      controller = new AbortController();
      options.signal = controller.signal;
      timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
    }
    return fetch(url, options).then(function (res) {
      if (timer) clearTimeout(timer);
      return res;
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.name === 'AbortError') {
        throw ApiError('timeout', 0, t('error.timeout', 'Tempo esgotado. Verifique sua conexão e tente novamente.'));
      }
      throw ApiError('network', 0, t('error.network', 'Sem conexão com o servidor. Verifique a internet da TV.'));
    });
  }

  function parseRetryAfter(res) {
    var v = null;
    try {
      v = res.headers && res.headers.get ? res.headers.get('Retry-After') : null;
    } catch (e) { v = null; }
    var n = parseInt(v, 10);
    return isNaN(n) ? 0 : Math.max(0, n);
  }

  /**
   * Núcleo de requisição. Devolve o JSON decodificado em sucesso.
   * Em erro HTTP, lança ApiError com {code, status, message, retryAfter}.
   * Nunca faz retry automático: a decisão é do chamador/UI.
   */
  function request(method, path, body, opts) {
    opts = opts || {};
    var headers = buildHeaders(opts.headers);
    var token = opts.auth === false ? null : getAccessToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;

    var fetchOpts = { method: method, headers: headers };
    if (body !== undefined && body !== null) {
      fetchOpts.body = JSON.stringify(body);
    }

    return fetchWithTimeout(BASE_URL + path, fetchOpts).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        if (text) {
          try { data = JSON.parse(text); } catch (e) { data = null; }
        }
        if (res.ok) return data || {};

        // Erro padronizado do backend: { error: { message } } ou { message }
        var serverMessage = null;
        if (data && data.error && data.error.message) serverMessage = data.error.message;
        else if (data && data.message) serverMessage = data.message;

        var retryAfter = parseRetryAfter(res);
        if (res.status === 401) {
          clearSession();
          throw ApiError('unauthorized', 401,
            serverMessage || t('error.unauthorized', 'Sessão expirada. Faça login novamente.'));
        }
        if (res.status === 403) {
          throw ApiError('forbidden', 403,
            serverMessage || t('error.forbidden', 'Acesso negado pelo servidor.'));
        }
        if (res.status === 429) {
          throw ApiError('tooManyRequests', 429,
            serverMessage || t('error.tooManyRequests', 'Muitas tentativas. Aguarde um momento e tente novamente.'),
            retryAfter);
        }
        if (res.status === 400) {
          throw ApiError('badRequest', 400,
            serverMessage || t('error.invalidCode', 'Dados inválidos. Verifique e tente novamente.'));
        }
        throw ApiError('server', res.status,
          serverMessage || t('error.server', 'Erro no servidor. Tente novamente mais tarde.'));
      });
    });
  }

  // ------------------------------------------------------------------
  // API pública
  // ------------------------------------------------------------------
  var ControlApi = {

    baseUrl: BASE_URL,
    timeoutMs: TIMEOUT_MS,

    /**
     * Autenticação por código de acesso (CODE_ACCESS).
     * @param {Object} p
     * @param {string} p.code        código de acesso digitado pelo usuário
     * @param {string} p.installId   UUID persistido da instalação
     * @param {string} [p.platform]  ex.: 'TIZEN'
     * @param {string} [p.appVersion]
     * @param {string} [p.modelLabel] ex.: 'Samsung QLED 55"'
     * @returns {Promise<{connection:{serverName:string,dns:Array<{url:string,priority:number}>},session:{accessToken:string,refreshToken:string}}>}
     */
    authCode: function (p) {
      p = p || {};
      if (!p.code || !String(p.code).trim()) {
        return Promise.reject(ApiError('badRequest', 400,
          t('error.invalidCode', 'Digite o código de acesso.')));
      }
      return request('POST', '/auth/code', {
        code: String(p.code).trim(),
        installId: p.installId || null,
        platform: p.platform || PLATFORM,
        appVersion: p.appVersion || APP_VERSION,
        modelLabel: p.modelLabel || null
      }, { auth: false }).then(function (data) {
        var out = {
          connection: {
            serverName: (data.connection && data.connection.serverName) || '',
            dns: Array.isArray(data.connection && data.connection.dns)
              ? data.connection.dns.map(function (d) {
                  return { url: String(d.url || ''), priority: Number(d.priority) || 0 };
                })
              : []
          },
          session: {
            accessToken: (data.session && data.session.accessToken) || '',
            refreshToken: (data.session && data.session.refreshToken) || ''
          }
        };
        if (out.session.accessToken) saveSession(out.session);
        return out;
      });
    },

    /**
     * Vínculo best-effort do código com o usuário Xtream (username
     * mascarado + DNS). Falhas aqui NÃO bloqueiam o login: o método
     * resolve com {linked:false} em vez de lançar.
     */
    authCodeLink: function (p) {
      p = p || {};
      var body = {
        usernameMascarado: p.usernameMascarado || null,
        dnsUrl: p.dnsUrl || null
      };
      return request('POST', '/auth/code/link', body).then(function (data) {
        return { linked: !!(data && (data.linked === true || data.ok === true)), raw: data || {} };
      }).catch(function (err) {
        // Best-effort: registra e devolve falha suave, sem propagar.
        try { console.warn('[ControlApi] authCodeLink falhou (best-effort):', err && err.code); } catch (e) {}
        return { linked: false, error: err && err.code ? err.code : 'unknown' };
      });
    },

    /**
     * Autenticação Xtream via backend (o backend valida o painel e
     * inicia/retoma o trial de 15 dias no servidor).
     * ATENÇÃO: a senha Xtream NÃO é enviada aqui — o backend usa apenas
     * installId/plataforma; a credencial Xtream só vai ao painel
     * (js/api/xtream.js).
     * @returns {Promise<{session:{accessToken,refreshToken},trial:{justStarted:boolean}}>}
     */
    authXtream: function (p) {
      p = p || {};
      return request('POST', '/auth/xtream', {
        installId: p.installId || null,
        platform: p.platform || PLATFORM,
        appVersion: p.appVersion || APP_VERSION,
        modelLabel: p.modelLabel || null
      }, { auth: false }).then(function (data) {
        var out = {
          session: {
            accessToken: (data.session && data.session.accessToken) || '',
            refreshToken: (data.session && data.session.refreshToken) || ''
          },
          trial: { justStarted: !!(data.trial && data.trial.justStarted) }
        };
        if (out.session.accessToken) saveSession(out.session);
        return out;
      });
    },

    /**
     * Status da licença/trial/cobrança (espelhado por LicenseGate).
     * @returns {Promise<{accessMethod:string,licenseStatus:string,accessAllowed:boolean,billingRequired:boolean,trial:{startedAt,expiresAt,remainingSeconds},license:{type,expiresAt}}>}
     */
    licenseStatus: function () {
      return request('GET', '/license/status', null).then(function (data) {
        var trial = data.trial || {};
        var license = data.license || {};
        return {
          accessMethod: data.accessMethod || 'UNKNOWN',
          licenseStatus: data.licenseStatus || 'UNVERIFIED',
          accessAllowed: data.accessAllowed === true,
          billingRequired: data.billingRequired === true,
          trial: {
            startedAt: trial.startedAt || null,
            expiresAt: trial.expiresAt || null,
            remainingSeconds: Number(trial.remainingSeconds) || 0
          },
          license: {
            type: license.type || null,
            expiresAt: license.expiresAt || null
          }
        };
      });
    },

    /**
     * Renova o access token com o refresh token salvo.
     * Em 401 o refresh é inválido: limpa a sessão e lança 'unauthorized'.
     */
    refresh: function () {
      var session = null;
      try {
        session = global.Store && global.Store.get ? global.Store.get('session', null) : null;
      } catch (e) { session = null; }
      var refreshToken = session && session.refreshToken;
      if (!refreshToken) {
        return Promise.reject(ApiError('unauthorized', 401,
          t('error.unauthorized', 'Sessão expirada. Faça login novamente.')));
      }
      return request('POST', '/auth/refresh', { refreshToken: refreshToken }, { auth: false })
        .then(function (data) {
          var next = {
            accessToken: (data.session && data.session.accessToken) || '',
            refreshToken: (data.session && data.session.refreshToken) || refreshToken
          };
          if (!next.accessToken) {
            throw ApiError('server', 0, t('error.server', 'Erro no servidor. Tente novamente mais tarde.'));
          }
          saveSession(next);
          return next;
        });
    },

    /** Limpa a sessão local (logout). */
    logout: function () { clearSession(); },

    /** Utilitário de diagnóstico (nunca loga o token completo). */
    debugSession: function () {
      var token = getAccessToken();
      return { hasToken: !!token, tokenPreview: maskToken(token) };
    }
  };

  global.ControlApi = ControlApi;
})(typeof window !== 'undefined' ? window : this);
