/* GPTV Streaming — Samsung Tizen v0.1.0
 * Store: persistência local (localStorage) com chaves namespaced `gptv.*`.
 *
 * Segurança: a senha Xtream fica APENAS em `gptv.profile`, no aparelho, e
 * nunca é enviada ao backend GPTV CONTROL — só ao painel Xtream do usuário.
 * A licença em cache é apenas JSON com timestamp; não há segredos extras.
 */
(function () {
  'use strict';

  var PREFIX = 'gptv.';

  var KEYS = {
    installId: 'gptv.installId',
    session: 'gptv.session',
    profile: 'gptv.profile',
    settings: 'gptv.settings',
    license: 'gptv.license',
    favorites: 'gptv.favorites',
    history: 'gptv.history',
    continueWatching: 'gptv.continueWatching',
    profiles: 'gptv.profiles',       // perfis salvos (troca rápida na tela Conectar)
    welcomeShown: 'gptv.welcomeShown' // trial: diálogo de boas-vindas exibido uma vez
  };

  var DEFAULT_SETTINGS = {
    language: 'pt-BR',
    quality: 'AUTO',
    bufferProfile: 'AUTO',
    audioLanguage: '',
    subtitleLanguage: 'pt-BR',
    subtitlesEnabled: false,
    aspect: 'FIT' // FIT | FILL | ZOOM
  };

  function uuid() {
    // UUID v4 (crypto quando disponível; fallback Math.random).
    if (window.crypto && crypto.getRandomValues) {
      var b = new Uint8Array(16);
      crypto.getRandomValues(b);
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      var hex = Array.prototype.map.call(b, function (x) {
        return ('0' + x.toString(16)).slice(-2);
      }).join('');
      return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-' + hex.slice(12, 16) +
        '-' + hex.slice(16, 20) + '-' + hex.slice(20);
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) { return fallback; }
  }

  function write(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) { return false; }
  }

  window.Store = {
    KEYS: KEYS,

    get: function (key, fallback) { return read(PREFIX + key.replace(/^gptv\./, ''), fallback); },
    set: function (key, value) { return write(PREFIX + key.replace(/^gptv\./, ''), value); },
    remove: function (key) { try { localStorage.removeItem(PREFIX + key.replace(/^gptv\./, '')); } catch (e) {} },

    /** Identidade do aparelho: UUID gerado na 1ª execução e persistido. */
    installId: function () {
      var id = read(KEYS.installId, null);
      if (!id) { id = uuid(); write(KEYS.installId, id); }
      return id;
    },

    getSession: function () { return read(KEYS.session, null); },
    setSession: function (s) { return write(KEYS.session, s); },
    clearSession: function () { write(KEYS.session, null); },

    getProfile: function () { return read(KEYS.profile, null); },
    setProfile: function (p) { return write(KEYS.profile, p); },
    clearProfile: function () { write(KEYS.profile, null); },

    getSettings: function () {
      var s = read(KEYS.settings, null) || {};
      var out = {};
      Object.keys(DEFAULT_SETTINGS).forEach(function (k) {
        out[k] = s[k] !== undefined ? s[k] : DEFAULT_SETTINGS[k];
      });
      return out;
    },
    setSettings: function (patch) {
      var s = this.getSettings();
      Object.keys(patch || {}).forEach(function (k) { s[k] = patch[k]; });
      write(KEYS.settings, s);
      return s;
    },

    getLicense: function () { return read(KEYS.license, null); },
    setLicense: function (lic) { return write(KEYS.license, lic); },

    getFavorites: function () { return read(KEYS.favorites, []); },
    setFavorites: function (list) { return write(KEYS.favorites, list || []); },

    getHistory: function () { return read(KEYS.history, []); },
    setHistory: function (list) { return write(KEYS.history, list || []); },

    getContinueWatching: function () { return read(KEYS.continueWatching, []); },
    setContinueWatching: function (list) { return write(KEYS.continueWatching, list || []); },

    getProfiles: function () { return read(KEYS.profiles, []); },
    setProfiles: function (list) { return write(KEYS.profiles, list || []); },

    /** Apaga sessão, perfil e licença (sair da conta). Mantém settings. */
    logout: function () {
      this.clearSession();
      this.clearProfile();
      write(KEYS.license, null);
    }
  };
})();
