/**
 * samsung-tizen/js/api/xtream.js — XtreamApi
 * ============================================================
 * Cliente do painel Xtream Codes do usuário (player_api.php).
 * Canais, EPG, VOD e séries vêm SEMPRE daqui — não há M3U nem
 * catálogo próprio no app.
 *
 * Segurança:
 *   - A senha Xtream só é enviada ao painel do usuário, nunca ao
 *     backend GPTV CONTROL e nunca aparece em logs (mascarada em
 *     mensagens de erro).
 *   - `login()` não usa `action=` — lê user_info/server_info.
 *
 * Robustez (painéis divergem nos tipos):
 *   - Todos os parsers são defensivos: aceitam string/number,
 *     campos ausentes e respostas vazias sem quebrar.
 *   - Concorrência limitada a 3 requisições simultâneas.
 *
 * Chaves i18n usadas neste arquivo:
 *   error.network, error.server, error.timeout, error.xtreamAuth,
 *   error.xtreamExpired, error.xtreamInvalid
 */

(function (global) {
  'use strict';

  var TIMEOUT_MS = 30000;
  var MAX_CONCURRENT = 3;

  // ------------------------------------------------------------------
  // Fila de concorrência (máx. 3 requisições simultâneas)
  // ------------------------------------------------------------------
  var running = 0;
  var queue = [];

  function pump() {
    while (running < MAX_CONCURRENT && queue.length > 0) {
      var job = queue.shift();
      running++;
      job();
    }
  }

  function enqueue(fn) {
    return new Promise(function (resolve, reject) {
      queue.push(function () {
        fn().then(function (v) {
          running--; pump(); resolve(v);
        }, function (e) {
          running--; pump(); reject(e);
        });
      });
      pump();
    });
  }

  // ------------------------------------------------------------------
  // Erros e helpers
  // ------------------------------------------------------------------
  function XtreamError(code, message) {
    var err = new Error(message || code);
    err.name = 'XtreamError';
    err.code = code;
    return err;
  }

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  function maskSecret(value) {
    if (value === null || value === undefined) return '—';
    var s = String(value);
    if (s.length <= 2) return '****';
    return s.slice(0, 1) + '****' + s.slice(-1);
  }

  function asInt(v, fallback) {
    var n = parseInt(v, 10);
    return isNaN(n) ? (fallback === undefined ? 0 : fallback) : n;
  }

  function asStr(v, fallback) {
    if (v === null || v === undefined) return fallback === undefined ? '' : fallback;
    return String(v);
  }

  function asBool(v) {
    return v === true || v === 1 || v === '1' || v === 'true' || v === 'yes';
  }

  // ------------------------------------------------------------------
  // URL base
  // ------------------------------------------------------------------
  /**
   * Normaliza a URL base do painel. Aceita:
   *   "painel.exemplo.com:8080", "http://painel.exemplo.com",
   *   "https://painel.exemplo.com:8080/", "http://.../player_api.php"
   * Devolve a base sem barra final e sem o caminho player_api.php,
   * sempre com esquema (http por padrão, https se informado).
   */
  function normalizeBaseUrl(input) {
    var raw = asStr(input, '').trim();
    if (!raw) return '';
    // Remove player_api.php colado no fim (com ou sem query).
    raw = raw.replace(/\/?player_api\.php(\?.*)?$/i, '');
    // Remove barras finais.
    raw = raw.replace(/\/+$/, '');
    // Esquema: preserva https/http informado; sem esquema assume http.
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
      raw = 'http://' + raw;
    }
    return raw;
  }

  function buildApiUrl(baseUrl, params) {
    var base = normalizeBaseUrl(baseUrl);
    var qs = [];
    for (var k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k)) {
        var v = params[k];
        if (v === null || v === undefined || v === '') continue;
        qs.push(encodeURIComponent(k) + '=' + encodeURIComponent(String(v)));
      }
    }
    return base + '/player_api.php' + (qs.length ? '?' + qs.join('&') : '');
  }

  function fetchJson(url) {
    return enqueue(function () {
      var controller = null;
      var timer = null;
      var opts = { method: 'GET', headers: { 'Accept': 'application/json' } };
      if (typeof AbortController !== 'undefined') {
        controller = new AbortController();
        opts.signal = controller.signal;
        timer = setTimeout(function () { controller.abort(); }, TIMEOUT_MS);
      }
      return fetch(url, opts).then(function (res) {
        if (timer) clearTimeout(timer);
        if (!res.ok) {
          throw XtreamError('server',
            t('error.server', 'Erro no servidor. Tente novamente mais tarde.'));
        }
        return res.text();
      }).then(function (text) {
        if (!text || !text.trim()) return null;
        try {
          return JSON.parse(text);
        } catch (e) {
          // Alguns painéis devolvem texto/HTML em erro.
          throw XtreamError('invalid',
            t('error.xtreamInvalid', 'Resposta inválida do painel Xtream.'));
        }
      }).catch(function (err) {
        if (timer) clearTimeout(timer);
        if (err && err.name === 'AbortError') {
          throw XtreamError('timeout',
            t('error.timeout', 'Tempo esgotado. Verifique sua conexão e tente novamente.'));
        }
        if (err && err.name === 'XtreamError') throw err;
        throw XtreamError('network',
          t('error.network', 'Sem conexão com o servidor. Verifique a internet da TV.'));
      });
    });
  }

  // ------------------------------------------------------------------
  // Normalização de entidades
  // ------------------------------------------------------------------
  function normCategory(raw) {
    raw = raw || {};
    return {
      id: asStr(raw.category_id, ''),
      name: asStr(raw.category_name, ''),
      parentId: asInt(raw.parent_id, 0)
    };
  }

  function normLiveStream(raw) {
    raw = raw || {};
    return {
      id: asInt(raw.stream_id, 0),
      num: asInt(raw.num, 0),
      name: asStr(raw.name, ''),
      icon: asStr(raw.stream_icon, ''),
      categoryId: asStr(raw.category_id, ''),
      epgChannelId: asStr(raw.epg_channel_id, ''),
      added: asStr(raw.added, ''),
      isAdult: asInt(raw.is_adult, 0) === 1,
      tvArchive: asInt(raw.tv_archive, 0) === 1,
      tvArchiveDuration: asInt(raw.tv_archive_duration, 0),
      directSource: asStr(raw.direct_source, '')
    };
  }

  function normVodStream(raw) {
    raw = raw || {};
    return {
      id: asInt(raw.stream_id, 0),
      num: asInt(raw.num, 0),
      name: asStr(raw.name, ''),
      icon: asStr(raw.stream_icon, ''),
      cover: asStr(raw.cover, ''),
      categoryId: asStr(raw.category_id, ''),
      rating: asStr(raw.rating, ''),
      rating5: asStr(raw.rating_5based, ''),
      added: asStr(raw.added, ''),
      isAdult: asInt(raw.is_adult, 0) === 1,
      containerExtension: asStr(raw.container_extension, 'mp4'),
      plot: asStr(raw.plot, ''),
      cast: asStr(raw.cast, ''),
      director: asStr(raw.director, ''),
      genre: asStr(raw.genre, ''),
      releaseDate: asStr(raw.releaseDate, ''),
      duration: asStr(raw.duration, ''),
      youtubeTrailer: asStr(raw.youtube_trailer, ''),
      tmdbId: asInt(raw.tmdb_id, 0)
    };
  }

  function normSeries(raw) {
    raw = raw || {};
    return {
      id: asInt(raw.series_id, 0),
      name: asStr(raw.name, ''),
      cover: asStr(raw.cover, ''),
      categoryId: asStr(raw.category_id, ''),
      rating: asStr(raw.rating, ''),
      rating5: asStr(raw.rating_5based, ''),
      plot: asStr(raw.plot, ''),
      cast: asStr(raw.cast, ''),
      director: asStr(raw.director, ''),
      genre: asStr(raw.genre, ''),
      releaseDate: asStr(raw.releaseDate, ''),
      lastModified: asStr(raw.last_modified, ''),
      youtubeTrailer: asStr(raw.youtube_trailer, ''),
      tmdbId: asInt(raw.tmdb_id, 0),
      episodeRunTime: asStr(raw.episode_run_time, '')
    };
  }

  // Decodificacao segura de base64 (o Xtream devolve titulo/descricao do
  // EPG em base64). So decodifica quando a string parece base64, decodifica
  // para UTF-8 valido e recodifica igual ao original — texto comum nunca e
  // alterado.
  function decodeB64(s) {
    if (!s || typeof s !== 'string') return s;
    var t = s.replace(/\s+/g, '');
    if (t.length < 8 || t.length % 4 !== 0) return s;
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return s;
    try {
      var bin = atob(t);
      var utf8;
      try {
        utf8 = decodeURIComponent(escape(bin));
      } catch (e) {
        if (typeof TextDecoder !== 'undefined') {
          var bytes = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          utf8 = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        } else return s;
      }
      var re;
      try { re = btoa(unescape(encodeURIComponent(utf8))); } catch (e) { return s; }
      if (re !== t) return s;
      return utf8;
    } catch (e) {
      return s;
    }
  }

  function normEpgEntry(raw) {
    raw = raw || {};
    var start = asStr(raw.start, '');
    var end = asStr(raw.stop, '');
    // Painéis devolvem "YYYY-MM-DD HH:MM:SS" (hora local do painel).
    function toTs(s) {
      if (!s) return 0;
      var m = s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
      if (!m) { var d = new Date(s); return isNaN(d.getTime()) ? 0 : d.getTime(); }
      return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
    }
    return {
      id: asStr(raw.id, ''),
      title: decodeB64(asStr(raw.title, '')),
      description: decodeB64(asStr(raw.description, '')),
      start: start,
      end: end,
      startTs: toTs(start),
      stopTs: toTs(end)
    };
  }

  // ------------------------------------------------------------------
  // API pública
  // ------------------------------------------------------------------
  var XtreamApi = {

    timeoutMs: TIMEOUT_MS,
    maxConcurrent: MAX_CONCURRENT,
    normalizeBaseUrl: normalizeBaseUrl,

    /**
     * Login no painel (sem action). Lê user_info/server_info.
     * @returns {Promise<{auth:boolean,status:string,expDate:number,maxConnections:number,isTrial:boolean,username:string,server:{timezone:string,timestampNow:number},raw:Object}>}
     * @throws XtreamError('auth'|'expired'|'network'|'timeout'|'server'|'invalid')
     */
    login: function (baseUrl, username, password) {
      var url = buildApiUrl(baseUrl, { username: username, password: password });
      return fetchJson(url).then(function (data) {
        if (!data || typeof data !== 'object') {
          throw XtreamError('invalid',
            t('error.xtreamInvalid', 'Resposta inválida do painel Xtream.'));
        }
        var user = data.user_info || {};
        var server = data.server_info || {};
        var auth = asBool(user.auth);
        var status = asStr(user.status, '').toLowerCase();
        var expDate = asInt(user.exp_date, 0); // epoch em segundos

        if (!auth) {
          throw XtreamError('auth',
            t('error.xtreamAuth', 'Usuário ou senha do painel incorretos.'));
        }
        if (status && status !== 'active') {
          throw XtreamError('auth',
            t('error.xtreamAuth', 'Usuário ou senha do painel incorretos.'));
        }
        if (expDate > 0 && expDate * 1000 <= Date.now()) {
          throw XtreamError('expired',
            t('error.xtreamExpired', 'Sua assinatura Xtream expirou.'));
        }
        return {
          auth: true,
          status: status || 'active',
          expDate: expDate,
          maxConnections: asInt(user.max_connections, 1),
          isTrial: asBool(user.is_trial),
          username: asStr(user.username, username),
          server: {
            timezone: asStr(server.timezone, ''),
            timestampNow: asInt(server.timestamp_now, 0)
          },
          raw: data
        };
      }).catch(function (err) {
        // Nunca vazar a senha em logs/erros: a URL nunca é incluída.
        if (err && err.name === 'XtreamError') throw err;
        throw XtreamError('network',
          t('error.network', 'Sem conexão com o servidor. Verifique a internet da TV.'));
      });
    },

    // ---- Categorias -------------------------------------------------
    getLiveCategories: function (baseUrl, username, password) {
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_live_categories'
      })).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normCategory);
      });
    },

    getVodCategories: function (baseUrl, username, password) {
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_vod_categories'
      })).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normCategory);
      });
    },

    getSeriesCategories: function (baseUrl, username, password) {
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_series_categories'
      })).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normCategory);
      });
    },

    // ---- Listas -----------------------------------------------------
    getLiveStreams: function (baseUrl, username, password, categoryId) {
      var params = { username: username, password: password, action: 'get_live_streams' };
      if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
        params.category_id = categoryId;
      }
      return fetchJson(buildApiUrl(baseUrl, params)).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normLiveStream);
      });
    },

    getVodStreams: function (baseUrl, username, password, categoryId) {
      var params = { username: username, password: password, action: 'get_vod_streams' };
      if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
        params.category_id = categoryId;
      }
      return fetchJson(buildApiUrl(baseUrl, params)).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normVodStream);
      });
    },

    getSeries: function (baseUrl, username, password, categoryId) {
      var params = { username: username, password: password, action: 'get_series' };
      if (categoryId !== undefined && categoryId !== null && categoryId !== '') {
        params.category_id = categoryId;
      }
      return fetchJson(buildApiUrl(baseUrl, params)).then(function (data) {
        return (Array.isArray(data) ? data : []).map(normSeries);
      });
    },

    // ---- Detalhes ---------------------------------------------------
    getSeriesInfo: function (baseUrl, username, password, seriesId) {
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_series_info', series_id: seriesId
      })).then(function (data) {
        data = data || {};
        var info = data.info || {};
        var seasons = [];
        var episodes = data.episodes || {};
        // episodes: { "1": [ {id, episode_num, title, container_extension, info:{...}, ...} ] }
        Object.keys(episodes).forEach(function (seasonNum) {
          var list = Array.isArray(episodes[seasonNum]) ? episodes[seasonNum] : [];
          seasons.push({
            season: asInt(seasonNum, 0),
            episodes: list.map(function (ep) {
              ep = ep || {};
              var epInfo = ep.info || {};
              return {
                id: asInt(ep.id, 0),
                episodeNum: asInt(ep.episode_num, 0),
                title: asStr(ep.title, ''),
                containerExtension: asStr(ep.container_extension, 'mp4'),
                duration: asStr(epInfo.duration, ''),
                plot: asStr(epInfo.plot, ''),
                releaseDate: asStr(epInfo.releasedate || epInfo.releaseDate, ''),
                rating: asStr(epInfo.rating, ''),
                cover: asStr(ep.cover || epInfo.movie_image, '')
              };
            }).sort(function (a, b) { return a.episodeNum - b.episodeNum; })
          });
        });
        seasons.sort(function (a, b) { return a.season - b.season; });
        return {
          info: {
            name: asStr(info.name, ''),
            cover: asStr(info.cover, ''),
            plot: asStr(info.plot, ''),
            cast: asStr(info.cast, ''),
            director: asStr(info.director, ''),
            genre: asStr(info.genre, ''),
            releaseDate: asStr(info.releaseDate, ''),
            rating: asStr(info.rating, ''),
            rating5: asStr(info.rating_5based, ''),
            youtubeTrailer: asStr(info.youtube_trailer, ''),
            tmdbId: asInt(info.tmdb_id, 0),
            episodeRunTime: asStr(info.episode_run_time, '')
          },
          seasons: seasons
        };
      });
    },

    getVodInfo: function (baseUrl, username, password, vodId) {
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_vod_info', vod_id: vodId
      })).then(function (data) {
        data = data || {};
        var info = data.info || {};
        var movie = data.movie_data || {};
        return {
          info: {
            name: asStr(info.name || movie.name, ''),
            cover: asStr(info.cover || movie.stream_icon, ''),
            plot: asStr(info.plot || movie.plot, ''),
            cast: asStr(info.cast || movie.cast, ''),
            director: asStr(info.director || movie.director, ''),
            genre: asStr(info.genre || movie.genre, ''),
            releaseDate: asStr(info.releaseDate || movie.releaseDate, ''),
            rating: asStr(info.rating || movie.rating, ''),
            rating5: asStr(info.rating_5based || movie.rating_5based, ''),
            youtubeTrailer: asStr(info.youtube_trailer || movie.youtube_trailer, ''),
            tmdbId: asInt(info.tmdb_id || movie.tmdb_id, 0),
            duration: asStr(info.duration || movie.duration, ''),
            containerExtension: asStr(info.container_extension || movie.container_extension, 'mp4')
          }
        };
      });
    },

    // ---- EPG --------------------------------------------------------
    getShortEpg: function (baseUrl, username, password, streamId, limit) {
      limit = limit || 12;
      return fetchJson(buildApiUrl(baseUrl, {
        username: username, password: password, action: 'get_short_epg',
        stream_id: streamId, limit: limit
      })).then(function (data) {
        var list = (data && Array.isArray(data.epg_listings)) ? data.epg_listings : [];
        return list.map(normEpgEntry);
      });
    },

    // ---- URLs de mídia ----------------------------------------------
    liveUrl: function (baseUrl, username, password, streamId, ext) {
      var base = normalizeBaseUrl(baseUrl);
      ext = ext || 'm3u8';
      return base + '/live/' + encodeURIComponent(username) + '/' +
        encodeURIComponent(password) + '/' + streamId + '.' + ext;
    },

    movieUrl: function (baseUrl, username, password, vodId, ext) {
      var base = normalizeBaseUrl(baseUrl);
      ext = ext || 'mp4';
      return base + '/movie/' + encodeURIComponent(username) + '/' +
        encodeURIComponent(password) + '/' + vodId + '.' + ext;
    },

    episodeUrl: function (baseUrl, username, password, episodeId, ext) {
      var base = normalizeBaseUrl(baseUrl);
      ext = ext || 'mp4';
      return base + '/series/' + encodeURIComponent(username) + '/' +
        encodeURIComponent(password) + '/' + episodeId + '.' + ext;
    }
  };

  global.XtreamApi = XtreamApi;
})(typeof window !== 'undefined' ? window : this);
