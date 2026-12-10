/**
 * samsung-tizen/js/channels.js — Channels + Epg
 * ============================================================
 * Catálogo de canais/VOD/séries a partir do painel Xtream do
 * usuário (js/api/xtream.js). Não há catálogo próprio.
 *
 * - Cache por perfil (baseUrl + username) com TTL de 12 h.
 * - Categorias normalizadas e deduplicadas (ignora acentos e caixa).
 * - Categorias adultas marcadas e ocultáveis por configuração
 *   (Store 'settings.hideAdult', padrão: ocultar).
 * - Epg: getShortEpg cacheado (até 250 canais, TTL 6 h) e
 *   nowNext(channel) com progresso do programa atual.
 * - Favoritos, histórico e "continuar assistindo" persistidos via
 *   Store (construtor A).
 * - Esportes: categorias cujo nome indica esporte (esporte/sport/
 *   futebol), como no modelo Android (TvChannelsScreen sportsOnly).
 * - Canais recentes: canais ao vivo do histórico, mais recentes antes.
 * - Progresso: fração assistida/minutos restantes de um item de
 *   "continuar assistindo" a partir da duração do catálogo.
 *
 * Dependências: XtreamApi, Store, ParentalControl (opcional, para
 * filtrar conteúdo adulto bloqueado).
 *
 */

(function (global) {
  'use strict';

  var CATALOG_TTL_MS = 12 * 60 * 60 * 1000; // 12 h
  var EPG_TTL_MS = 6 * 60 * 60 * 1000;      // 6 h
  var EPG_MAX_CHANNELS = 250;
  var HISTORY_MAX = 50;
  var CONTINUE_MAX = 20;

  var ADULT_HINTS = ['adult', 'adulto', 'adultos', 'xxx', 'porn', 'erotic', 'erótico', '+18', '18+'];

  // Categorias de esporte, como no Android (TvChannelsScreen): nome
  // normalizado contendo "esport", "sport" ou "futebol".
  var SPORTS_HINTS = ['esport', 'sport', 'futebol'];

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  /** Normaliza para comparação: sem acentos, minúsculo, sem espaços extras. */
  function normKey(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ').trim();
  }

  /** Duração em segundos a partir do campo do painel ("H:MM[:SS]" ou
   *  minutos). Mesma leitura de fmtDuration em screens-guide.js. */
  function parseDurationSeconds(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'string' && value.indexOf(':') >= 0) {
      var parts = value.split(':').map(function (x) { return parseInt(x, 10) || 0; });
      if (parts.length >= 3) return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
      return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60;
    }
    return (parseInt(value, 10) || 0) * 60;
  }

  function isAdultCategoryName(name) {
    var k = normKey(name);
    return ADULT_HINTS.some(function (hint) { return k.indexOf(hint) !== -1; });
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

  function profileKey(creds) {
    return (creds.baseUrl || '') + '|' + (creds.username || '');
  }

  // ------------------------------------------------------------------
  // Channels
  // ------------------------------------------------------------------
  var Channels = {

    CATALOG_TTL_MS: CATALOG_TTL_MS,
    EPG_TTL_MS: EPG_TTL_MS,

    /** Catálogo em memória do perfil atual. */
    catalog: null,
    catalogProfile: null,
    catalogLoadedAt: 0,

    /** EPG em memória: streamId -> { listings, loadedAt }. */
    epgCache: {},

    // ---- Configuração ----------------------------------------------
    hideAdult: function () {
      return storeGet('settings.hideAdult', true) !== false;
    },

    setHideAdult: function (hide) {
      storeSet('settings.hideAdult', !!hide);
    },

    // ---- Catálogo ---------------------------------------------------
    /**
     * Carrega (ou devolve do cache) o catálogo completo do perfil.
     * @param {Object} creds { baseUrl, username, password }
     * @param {boolean} [force] ignora o cache
     * @returns {Promise<{liveCategories, liveStreams, vodCategories, vodStreams, seriesCategories, series}>}
     */
    loadCatalog: function (creds, force) {
      var self = this;
      var key = profileKey(creds);
      var fresh = this.catalog && this.catalogProfile === key &&
        (Date.now() - this.catalogLoadedAt) < CATALOG_TTL_MS;
      if (fresh && !force) return Promise.resolve(this.catalog);

      var X = global.XtreamApi;
      var b = creds.baseUrl, u = creds.username, p = creds.password;
      return Promise.all([
        X.getLiveCategories(b, u, p).catch(function () { return []; }),
        X.getLiveStreams(b, u, p).catch(function () { return []; }),
        X.getVodCategories(b, u, p).catch(function () { return []; }),
        X.getVodStreams(b, u, p).catch(function () { return []; }),
        X.getSeriesCategories(b, u, p).catch(function () { return []; }),
        X.getSeries(b, u, p).catch(function () { return []; })
      ]).then(function (r) {
        var catalog = {
          liveCategories: self._dedupCategories(r[0]),
          liveStreams: r[1],
          vodCategories: self._dedupCategories(r[2]),
          vodStreams: r[3],
          seriesCategories: self._dedupCategories(r[4]),
          series: r[5]
        };
        self.catalog = catalog;
        self.catalogProfile = key;
        self.catalogLoadedAt = Date.now();
        return catalog;
      });
    },

    invalidateCatalog: function () {
      this.catalog = null;
      this.catalogProfile = null;
      this.catalogLoadedAt = 0;
    },

    /** Deduplica categorias por nome normalizado; marca adultas. */
    _dedupCategories: function (list) {
      var seen = {};
      var out = [];
      (list || []).forEach(function (c) {
        var key = normKey(c.name) || ('id:' + c.id);
        if (seen[key]) return;
        seen[key] = true;
        out.push({
          id: c.id,
          name: c.name || '',
          parentId: c.parentId || 0,
          isAdult: isAdultCategoryName(c.name)
        });
      });
      return out;
    },

    /** Categorias ao vivo visíveis (adultas ocultas conforme config). */
    liveCategories: function () {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      return this.catalog.liveCategories.filter(function (c) {
        return !(hide && c.isAdult);
      });
    },

    vodCategories: function () {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      return this.catalog.vodCategories.filter(function (c) {
        return !(hide && c.isAdult);
      });
    },

    seriesCategories: function () {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      return this.catalog.seriesCategories.filter(function (c) {
        return !(hide && c.isAdult);
      });
    },

    /** Canais ao vivo de uma categoria ('' = todas), sem adultos ocultos. */
    liveByCategory: function (categoryId) {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      var adultCatIds = {};
      this.catalog.liveCategories.forEach(function (c) {
        if (c.isAdult) adultCatIds[c.id] = true;
      });
      return this.catalog.liveStreams.filter(function (ch) {
        if (categoryId && String(ch.categoryId) !== String(categoryId)) return false;
        if (hide && (ch.isAdult || adultCatIds[ch.categoryId])) return false;
        return true;
      });
    },

    /** Nome de categoria indica esporte (ignora acentos e caixa). */
    isSportsCategoryName: function (name) {
      var k = normKey(name);
      return SPORTS_HINTS.some(function (hint) { return k.indexOf(hint) !== -1; });
    },

    /** Categorias ao vivo de esporte visíveis (adultas ocultas conforme config). */
    sportsCategories: function () {
      var self = this;
      return this.liveCategories().filter(function (c) {
        return self.isSportsCategoryName(c.name);
      });
    },

    /** Canais ao vivo das categorias de esporte. */
    liveSports: function () {
      var ids = {};
      this.sportsCategories().forEach(function (c) { ids[c.id] = true; });
      return this.liveByCategory('').filter(function (ch) { return !!ids[ch.categoryId]; });
    },

    /** Canais assistidos recentemente (histórico ao vivo, sem repetidos). */
    recentChannels: function (limit) {
      var seen = {};
      var out = [];
      this.history().forEach(function (h) {
        if (h.kind !== 'live' || seen[h.id]) return;
        seen[h.id] = true;
        out.push(h);
      });
      return out.slice(0, limit || 12);
    },

    /** Remove um item do histórico (ex.: de "Continuar assistindo"). */
    removeFromHistory: function (kind, id) {
      var list = this.history().filter(function (h) {
        return !(h.kind === kind && h.id === id);
      });
      storeSet('history', list);
    },

    /**
     * Progresso de um item de "continuar assistindo": fração assistida
     * e minutos restantes, a partir da duração do catálogo (filme:
     * duração do VOD; série: duração do episódio). Sem duração
     * conhecida, fraction é null — nenhum número é inventado.
     * @returns {{fraction: number|null, remainingMin: number|null}}
     */
    continueProgress: function (entry) {
      var out = { fraction: null, remainingMin: null };
      if (!this.catalog || !entry) return out;
      var durSec = 0;
      var pos = entry.positionSeconds || 0;
      if (entry.kind === 'vod') {
        for (var i = 0; i < this.catalog.vodStreams.length; i++) {
          if (this.catalog.vodStreams[i].id === entry.id) {
            durSec = parseDurationSeconds(this.catalog.vodStreams[i].duration);
            break;
          }
        }
      } else if (entry.kind === 'series') {
        for (var j = 0; j < this.catalog.series.length; j++) {
          if (this.catalog.series[j].id === entry.id) {
            durSec = parseDurationSeconds(this.catalog.series[j].episodeRunTime);
            break;
          }
        }
      }
      if (durSec > 0 && pos > 0 && pos < durSec) {
        out.fraction = Math.min(1, Math.max(0, pos / durSec));
        out.remainingMin = Math.max(0, Math.round((durSec - pos) / 60));
      }
      return out;
    },

    vodByCategory: function (categoryId) {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      var adultCatIds = {};
      this.catalog.vodCategories.forEach(function (c) {
        if (c.isAdult) adultCatIds[c.id] = true;
      });
      return this.catalog.vodStreams.filter(function (v) {
        if (categoryId && String(v.categoryId) !== String(categoryId)) return false;
        if (hide && (v.isAdult || adultCatIds[v.categoryId])) return false;
        return true;
      });
    },

    seriesByCategory: function (categoryId) {
      if (!this.catalog) return [];
      var hide = this.hideAdult();
      var adultCatIds = {};
      this.catalog.seriesCategories.forEach(function (c) {
        if (c.isAdult) adultCatIds[c.id] = true;
      });
      return this.catalog.series.filter(function (s) {
        if (categoryId && String(s.categoryId) !== String(categoryId)) return false;
        if (hide && adultCatIds[s.categoryId]) return false;
        return true;
      });
    },

    channelById: function (id) {
      if (!this.catalog) return null;
      for (var i = 0; i < this.catalog.liveStreams.length; i++) {
        if (this.catalog.liveStreams[i].id === id) return this.catalog.liveStreams[i];
      }
      return null;
    },

    channelByNum: function (num) {
      if (!this.catalog) return null;
      for (var i = 0; i < this.catalog.liveStreams.length; i++) {
        if (this.catalog.liveStreams[i].num === num) return this.catalog.liveStreams[i];
      }
      return null;
    },

    /** Busca por nome em canais, filmes e séries (ignora acentos/caixa). */
    search: function (query) {
      var q = normKey(query);
      if (!this.catalog || !q) return { channels: [], movies: [], series: [] };
      function match(name) { return normKey(name).indexOf(q) !== -1; }
      var hide = this.hideAdult();
      function visibleAdult(item, adultCatIds) {
        return !(hide && (item.isAdult || adultCatIds[item.categoryId]));
      }
      var liveAdult = {}, vodAdult = {}, serAdult = {};
      this.catalog.liveCategories.forEach(function (c) { if (c.isAdult) liveAdult[c.id] = true; });
      this.catalog.vodCategories.forEach(function (c) { if (c.isAdult) vodAdult[c.id] = true; });
      this.catalog.seriesCategories.forEach(function (c) { if (c.isAdult) serAdult[c.id] = true; });
      return {
        channels: this.catalog.liveStreams.filter(function (c) {
          return match(c.name) && visibleAdult(c, liveAdult);
        }),
        movies: this.catalog.vodStreams.filter(function (v) {
          return match(v.name) && visibleAdult(v, vodAdult);
        }),
        series: this.catalog.series.filter(function (s) {
          return match(s.name) && visibleAdult(s, serAdult);
        })
      };
    },

    // ---- Favoritos ---------------------------------------------------
    favorites: function () {
      return storeGet('favorites', []);
    },

    isFavorite: function (kind, id) {
      return this.favorites().some(function (f) {
        return f.kind === kind && f.id === id;
      });
    },

    toggleFavorite: function (kind, item) {
      var list = this.favorites();
      var idx = -1;
      for (var i = 0; i < list.length; i++) {
        if (list[i].kind === kind && list[i].id === item.id) { idx = i; break; }
      }
      if (idx >= 0) {
        list.splice(idx, 1);
      } else {
        list.unshift({
          kind: kind, id: item.id, name: item.name || '',
          icon: item.icon || item.cover || '', addedAt: Date.now()
        });
      }
      storeSet('favorites', list);
      return idx < 0; // true = agora é favorito
    },

    // ---- Histórico ---------------------------------------------------
    history: function () {
      return storeGet('history', []);
    },

    addToHistory: function (kind, item, positionSeconds) {
      var list = this.history();
      list = list.filter(function (h) { return !(h.kind === kind && h.id === item.id); });
      list.unshift({
        kind: kind, id: item.id, name: item.name || '',
        icon: item.icon || item.cover || '',
        positionSeconds: positionSeconds || 0,
        watchedAt: Date.now()
      });
      storeSet('history', list.slice(0, HISTORY_MAX));
    },

    clearHistory: function () { storeSet('history', []); },

    // ---- Continuar assistindo ---------------------------------------
    continueWatching: function () {
      // Só VOD/séries com posição salva; ao vivo não entra aqui.
      return this.history().filter(function (h) {
        return (h.kind === 'vod' || h.kind === 'series') && (h.positionSeconds || 0) > 0;
      }).slice(0, CONTINUE_MAX);
    }
  };

  // ------------------------------------------------------------------
  // Epg
  // ------------------------------------------------------------------
  var Epg = {

    /**
     * EPG curto de um canal, cacheado (TTL 6 h).
     * @returns {Promise<Array<{id,title,description,start,end,startTs,stopTs}>>}
     */
    getShortEpg: function (creds, streamId, limit) {
      var self = this;
      var key = String(streamId);
      var cached = Channels.epgCache[key];
      if (cached && (Date.now() - cached.loadedAt) < EPG_TTL_MS) {
        return Promise.resolve(cached.listings);
      }
      return global.XtreamApi.getShortEpg(
        creds.baseUrl, creds.username, creds.password, streamId, limit || 12
      ).then(function (listings) {
        // Limite de canais no cache: descarta o mais antigo.
        var keys = Object.keys(Channels.epgCache);
        if (keys.length >= EPG_MAX_CHANNELS && !Channels.epgCache[key]) {
          var oldest = null, oldestAt = Infinity;
          keys.forEach(function (k) {
            if (Channels.epgCache[k].loadedAt < oldestAt) {
              oldestAt = Channels.epgCache[k].loadedAt; oldest = k;
            }
          });
          if (oldest) delete Channels.epgCache[oldest];
        }
        Channels.epgCache[key] = { listings: listings || [], loadedAt: Date.now() };
        return Channels.epgCache[key].listings;
      }).catch(function () {
        return cached ? cached.listings : [];
      });
    },

    /**
     * Programa atual + próximo de um canal, com progresso.
     * @returns {Promise<{now:{title,description,startTs,stopTs,progress}|null,next:{...}|null}>}
     */
    nowNext: function (creds, channel) {
      var streamId = channel && (channel.id || channel.stream_id);
      if (!streamId) return Promise.resolve({ now: null, next: null });
      return this.getShortEpg(creds, streamId, 12).then(function (listings) {
        var nowMs = Date.now();
        var nowP = null, nextP = null;
        for (var i = 0; i < listings.length; i++) {
          var p = listings[i];
          if (!p.startTs || !p.stopTs) continue;
          if (nowMs >= p.startTs && nowMs < p.stopTs) {
            nowP = {
              title: p.title, description: p.description,
              startTs: p.startTs, stopTs: p.stopTs,
              progress: Math.min(1, Math.max(0, (nowMs - p.startTs) / (p.stopTs - p.startTs)))
            };
          } else if (nowMs < p.startTs && !nextP) {
            nextP = { title: p.title, description: p.description, startTs: p.startTs, stopTs: p.stopTs };
          }
          if (nowP && nextP) break;
        }
        return { now: nowP, next: nextP };
      });
    },

    /** Formata "HH:MM" a partir de timestamp. */
    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(ts);
      function pad(n) { return (n < 10 ? '0' : '') + n; }
      return pad(d.getHours()) + ':' + pad(d.getMinutes());
    },

    clearCache: function () { Channels.epgCache = {}; }
  };

  global.Channels = Channels;
  global.Epg = Epg;
})(typeof window !== 'undefined' ? window : this);
