/**
 * samsung-tizen/js/screens-guide.js — Screens (guia + player)
 * ============================================================
 * Telas renderizadas dentro das <section> do construtor A
 * (ids: screen-home, screen-channels, screen-movies, screen-series,
 * screen-detail, screen-player, screen-epg, screen-mylist,
 * screen-search, screen-history).
 *
 * Fontes de dados: catálogo real do painel Xtream do usuário
 * (Channels / Epg / XtreamApi). Nada de conteúdo fixo.
 *
 * Navegação por controle remoto: cada tela registra um handler de
 * teclas (setas movem o foco por proximidade geométrica, OK ativa,
 * Voltar volta). Quando o `Focus` do construtor A existe, ele é
 * sincronizado (Focus.set(section)); a navegação local funciona
 * mesmo sem ele.
 *
 * Dependências (globais do construtor A): Focus, I18n, Store,
 * App.show(section, params), App.goBack().
 * Dependências deste pacote: Channels, Epg, XtreamApi, Player,
 * LicenseGate, ParentalControl.
 *
 * Chaves i18n usadas neste arquivo:
 *   home.heroWatch, home.continueWatching, home.featuredChannels,
 *   home.newReleases, home.series, home.noContent, home.trialDaysLeft,
 *   home.recentChannels, home.viewAll,
 *   channels.title, channels.all, channels.favorites,
 *   channels.sports, channels.noSports, channels.details,
 *   channels.noChannels, channels.now, channels.next,
 *   movies.title, movies.noMovies, series.title, series.noSeries,
 *   series.season, series.episode,
 *   detail.play, detail.cast, detail.director,
 *   detail.addFavorite, detail.removeFavorite, detail.nextEpisodeIn,
 *   epg.title, epg.noEpg, epg.now, epg.next,
 *   player.audio, player.subtitles, player.quality,
 *   player.aspect, player.epg, player.retry,
 *   player.channelNotFound, player.nextEpisode,
 *   player.endOfSeason, player.searchHint, player.historyHint,
 *   mylist.title, mylist.empty, mylist.remove,
 *   search.title, search.placeholder, search.noResults, search.hint,
 *   history.title, history.empty, history.clear, history.cleared,
 *   common.loading, common.error, common.retry, common.back,
 *   common.confirm
 */

(function (global) {
  'use strict';

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  // t(key, fallback, params): como I18n.t, com interpolação de {vars}.
  // O 3º argumento é repassado a I18n.t e aplicado ao fallback quando o
  // JSON não tem a chave (ex.: search.noResults usa {query}).
  function t(key, fallback, params) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        var v = global.I18n.t(key, params);
        if (v) return v;
      }
    } catch (e) {}
    if (typeof fallback === 'string' && params) {
      fallback = fallback.replace(/\{(\w+)\}/g, function (_, k) {
        return params[k] !== undefined ? String(params[k]) : '{' + k + '}';
      });
    }
    return fallback;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function $(id) { return document.getElementById(id); }

  function section(id) { return $('screen-' + id); }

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

  /** Credenciais Xtream do perfil salvo: { baseUrl, username, password }.
   *  O perfil (Store.getProfile) é a fonte real; a chave legada
   *  'xtream' fica como fallback. */
  function creds() {
    try {
      var p = global.Store && typeof global.Store.getProfile === 'function'
        ? global.Store.getProfile() : null;
      if (p && p.baseUrl && p.username) {
        return { baseUrl: p.baseUrl, username: p.username, password: p.password || '' };
      }
    } catch (e) {}
    return storeGet('xtream', null);
  }

  function fmtDuration(minOrStr) {
    if (minOrStr === null || minOrStr === undefined || minOrStr === '') return '';
    var mins = 0;
    if (typeof minOrStr === 'string' && minOrStr.indexOf(':') >= 0) {
      var parts = minOrStr.split(':').map(function (x) { return parseInt(x, 10) || 0; });
      mins = (parts[0] || 0) * 60 + (parts[1] || 0);
    } else {
      mins = parseInt(minOrStr, 10) || 0;
    }
    if (mins <= 0) return '';
    var h = Math.floor(mins / 60), m = mins % 60;
    if (h > 0) return h + 'h' + (m ? ' ' + m + 'min' : '');
    return m + 'min';
  }

  function fmtClock(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function posterHtml(item, cls) {
    var src = esc(item.cover || item.icon || '');
    var alt = esc(item.name || '');
    if (src) {
      return '<img class="' + cls + '" src="' + src + '" alt="' + alt + '" loading="lazy" onerror="this.style.display=\'none\'">';
    }
    return '<div class="' + cls + ' poster-fallback"><span>' + esc((item.name || '?').charAt(0).toUpperCase()) + '</span></div>';
  }

  // ------------------------------------------------------------------
  // Navegação por controle remoto (foco por proximidade)
  // ------------------------------------------------------------------
  var Nav = {
    activeSection: null,
    current: null,
    handler: null,

    activate: function (sectionId, opts) {
      this.deactivate();
      this.activeSection = sectionId;
      var self = this;
      var sec = section(sectionId);
      if (!sec) return;
      // Sincroniza com o Focus do construtor A, quando existir.
      try {
        if (global.Focus && typeof global.Focus.set === 'function') global.Focus.set(sec);
        else if (global.Focus && typeof global.Focus.focus === 'function') global.Focus.focus(sec);
      } catch (e) {}
      this.handler = function (e) { self._onKey(e, opts || {}); };
      document.addEventListener('keydown', this.handler, true);
      // Foco inicial: primeiro elemento focável.
      var first = sec.querySelector('.focusable');
      if (first) this.focus(first);
    },

    deactivate: function () {
      if (this.handler) {
        document.removeEventListener('keydown', this.handler, true);
        this.handler = null;
      }
      this.activeSection = null;
      this.current = null;
    },

    focusables: function () {
      var sec = section(this.activeSection);
      if (!sec) return [];
      var list = sec.querySelectorAll('.focusable:not([disabled])');
      return Array.prototype.slice.call(list).filter(function (el) {
        return el.offsetParent !== null || el === document.activeElement;
      });
    },

    focus: function (el) {
      if (!el) return;
      if (this.current) this.current.classList.remove('focused');
      this.current = el;
      el.classList.add('focused');
      try { el.focus({ preventScroll: true }); } catch (e) { try { el.focus(); } catch (e2) {} }
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
      try {
        if (global.Focus && typeof global.Focus.set === 'function') global.Focus.set(el);
      } catch (e) {}
    },

    _rectCenter: function (el) {
      var r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, el: el };
    },

    move: function (dir) {
      var items = this.focusables();
      if (!items.length) return;
      if (!this.current || items.indexOf(this.current) < 0) {
        this.focus(items[0]);
        return;
      }
      var cur = this._rectCenter(this.current);
      var best = null, bestScore = Infinity;
      items.forEach(function (el) {
        if (el === this.current) return;
        var c = this._rectCenter(el);
        var dx = c.x - cur.x, dy = c.y - cur.y;
        var primary = 0, secondary = 0, ok = false;
        if (dir === 'left' && dx < -4) { ok = true; primary = -dx; secondary = Math.abs(dy); }
        if (dir === 'right' && dx > 4) { ok = true; primary = dx; secondary = Math.abs(dy); }
        if (dir === 'up' && dy < -4) { ok = true; primary = -dy; secondary = Math.abs(dx); }
        if (dir === 'down' && dy > 4) { ok = true; primary = dy; secondary = Math.abs(dx); }
        if (!ok) return;
        // Penaliza desvio lateral para preferir o vizinho alinhado.
        var score = primary + secondary * 2.5;
        if (score < bestScore) { bestScore = score; best = el; }
      }, this);
      if (best) this.focus(best);
    },

    _onKey: function (e, opts) {
      var key = e.keyCode || e.which;
      var handled = true;
      if (key === 37) this.move('left');
      else if (key === 38) this.move('up');
      else if (key === 39) this.move('right');
      else if (key === 40) this.move('down');
      else if (key === 13) { // OK / Enter
        if (this.current && typeof opts.onOk === 'function') opts.onOk(this.current, e);
      } else if (key === 10009 || key === 461) { // Voltar (Tizen)
        if (typeof opts.onBack === 'function') opts.onBack(e);
        else if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
      } else if (typeof opts.onKey === 'function') {
        handled = opts.onKey(key, e, this.current);
      } else {
        handled = false;
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
  };

  function show(sectionId, params) {
    if (global.App && typeof global.App.show === 'function') global.App.show(sectionId, params);
  }

  function loadingHtml(msg) {
    return '<div class="screen-loading"><div class="spinner"></div><p>' +
      esc(msg || t('common.loading', 'Carregando…')) + '</p></div>';
  }

  function errorHtml(msg) {
    return '<div class="screen-error"><p>' + esc(msg) + '</p>' +
      '<button class="btn focusable" data-action="retry">' +
      esc(t('common.retry', 'Tentar novamente')) + '</button></div>';
  }

  // ------------------------------------------------------------------
  // Estado compartilhado das telas
  // ------------------------------------------------------------------
  var State = {
    homeData: null,
    channelsFilter: '',
    moviesFilter: '',
    seriesFilter: '',
    detail: null,       // { kind:'movie'|'series', item, info }
    epgChannels: [],
    searchQuery: ''
  };

  function ensureCatalog() {
    var c = creds();
    if (!c) return Promise.reject(new Error('no-creds'));
    return global.Channels.loadCatalog(c);
  }

  // ------------------------------------------------------------------
  // Screens.home
  // ------------------------------------------------------------------
  function renderHome() {
    var sec = section('home');
    if (!sec) return;
    sec.innerHTML = loadingHtml();
    Nav.activate('home', {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        var kind = el.getAttribute('data-kind');
        var id = parseInt(el.getAttribute('data-id'), 10);
        if (action === 'play-hero' && State.homeData && State.homeData.hero) {
          openDetailOrPlay(State.homeData.hero);
        } else if (action === 'open' && kind && id) {
          openByKind(kind, id);
        } else if (action === 'goto') {
          show(el.getAttribute('data-target'));
        }
      },
      onKey: function (key) {
        if (key === 405) { show('search'); return true; }   // amarelo = busca
        if (key === 406) { show('history'); return true; }  // azul = histórico
        return false;
      }
    });

    ensureCatalog().then(function (catalog) {
      var c = creds();
      var featured = catalog.liveStreams.slice(0, 12);
      var movies = catalog.vodStreams.slice().sort(function (a, b) {
        return String(b.added || '').localeCompare(String(a.added || ''));
      }).slice(0, 12);
      var series = catalog.series.slice(0, 12);
      var hero = movies[0] || series[0] || featured[0] || null;
      var continueList = global.Channels.continueWatching();
      State.homeData = { hero: hero, featured: featured, movies: movies, series: series, continueList: continueList };

      var trialDays = 0;
      try {
        if (global.LicenseGate) trialDays = global.LicenseGate.trialRemainingDays();
      } catch (e) {}

      var html = '<div class="home">';
      if (hero) {
        html += '<div class="hero focusable" data-action="play-hero" tabindex="0">' +
          posterHtml(hero, 'hero-poster') +
          '<div class="hero-info">' +
            '<div class="hero-kicker">GPTV</div>' +
            '<h1 class="hero-title">' + esc(hero.name) + '</h1>' +
            (hero.plot ? '<p class="hero-plot">' + esc(hero.plot) + '</p>' : '') +
            '<button class="btn btn-primary">' + esc(t('home.heroWatch', 'Assistir')) + '</button>' +
          '</div></div>';
      }
      if (trialDays > 0) {
        html += '<div class="trial-banner">' +
          esc(t('home.trialDaysLeft', 'Teste gratuito — {days} dias restantes').replace('{days}', String(trialDays))) +
          '</div>';
      }
      // Ordem das seções igual à do Android (HomeScreen): canais ao vivo
      // antes de continuar assistindo; "Canais recentes" depois de
      // continuar assistindo, antes dos lançamentos.
      var recentList = global.Channels.recentChannels(12);
      html += '<section class="row">' + sectionHead(t('home.featuredChannels', 'Canais ao vivo'), 'channels') + '<div class="row-items">';
      featured.forEach(function (ch) { html += cardHtml('live', ch.id, ch.name, ch.icon); });
      html += '</div></section>';
      if (continueList.length) {
        html += '<section class="row">' + sectionHead(t('home.continueWatching', 'Continuar assistindo'), 'continue') + '<div class="row-items">';
        continueList.forEach(function (h) {
          var prog = global.Channels.continueProgress(h);
          html += cardHtml(h.kind, h.id, h.name, h.icon, h.positionSeconds, prog.fraction);
        });
        html += '</div></section>';
      }
      if (recentList.length) {
        html += '<section class="row">' + sectionHead(t('home.recentChannels', 'Canais recentes'), 'channels') + '<div class="row-items">';
        recentList.forEach(function (h) { html += recentCardHtml(h); });
        html += '</div></section>';
      }
      if (movies.length) {
        html += '<section class="row">' + sectionHead(t('home.newReleases', 'Lançamentos'), 'movies') + '<div class="row-items">';
        movies.forEach(function (m) { html += cardHtml('vod', m.id, m.name, m.cover || m.icon); });
        html += '</div></section>';
      }
      if (series.length) {
        html += '<section class="row">' + sectionHead(t('home.series', 'Séries em destaque'), 'series') + '<div class="row-items">';
        series.forEach(function (s) { html += cardHtml('series', s.id, s.name, s.cover); });
        html += '</div></section>';
      }
      if (!featured.length && !movies.length && !series.length) {
        html += '<p class="empty">' + esc(t('home.noContent', 'Nenhum conteúdo carregado')) + '</p>';
      }
      html += '</div>';
      sec.innerHTML = html;
      var first = sec.querySelector('.focusable');
      if (first) Nav.focus(first);
      // Preenche "agora" + progresso dos canais recentes em 2º plano.
      fillRecentEpg(recentList);
    }).catch(function () {
      sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar o conteúdo.'));
      bindRetry(sec, renderHome);
    });
  }

  /** Cabeçalho de seção da Home com "Ver tudo ›" (Android: SectionHeader).
   *  O destino usa a ação 'goto' já tratada no onOk da Home. */
  function sectionHead(title, target) {
    return '<div class="section-title"><h2>' + esc(title) + '</h2>' +
      '<button class="more focusable" data-action="goto" data-target="' + esc(target) + '">' +
      esc(t('home.viewAll', 'Ver tudo ›')) + '</button></div>';
  }

  /** Cartão de canal recente: logo, nome, programa atual e progresso do EPG. */
  function recentCardHtml(h) {
    return '<div class="card focusable" data-action="open" data-kind="live" data-id="' + h.id + '" tabindex="0">' +
      (h.icon ? '<img class="card-img" src="' + esc(h.icon) + '" alt="' + esc(h.name) + '" loading="lazy" onerror="this.style.display=\'none\'">' :
        '<div class="card-img poster-fallback"><span>' + esc((h.name || '?').charAt(0).toUpperCase()) + '</span></div>') +
      '<div class="card-title">' + esc(h.name) + '</div>' +
      '<div class="card-epg" data-epg-for="' + h.id + '"></div>' +
      '<div class="card-progress"><span data-epg-bar="' + h.id + '" style="width:0%"></span></div></div>';
  }

  function fillRecentEpg(recentList) {
    var c = creds();
    if (!c || !recentList || !recentList.length) return;
    recentList.forEach(function (h) {
      var ch = global.Channels.channelById(h.id);
      if (!ch) return;
      global.Epg.nowNext(c, ch).then(function (nn) {
        var label = document.querySelector('[data-epg-for="' + ch.id + '"]');
        var bar = document.querySelector('[data-epg-bar="' + ch.id + '"]');
        if (label) {
          if (nn.now) label.textContent = t('channels.now', 'Agora') + ': ' + nn.now.title;
          else if (nn.next) label.textContent = t('channels.next', 'A seguir') + ': ' + nn.next.title;
        }
        if (bar && nn.now) bar.style.width = Math.round(nn.now.progress * 100) + '%';
      }).catch(function () {});
    });
  }

  function cardHtml(kind, id, name, img, positionSeconds, fraction) {
    var progress = '';
    if (fraction !== undefined && fraction !== null) {
      progress = '<div class="card-progress"><span style="width:' +
        Math.round(Math.min(1, Math.max(0, fraction)) * 100) + '%"></span></div>';
    } else if (positionSeconds) {
      progress = '<div class="card-progress"><span style="width:30%"></span></div>';
    }
    return '<div class="card focusable" data-action="open" data-kind="' + kind + '" data-id="' + id + '" tabindex="0">' +
      (img ? '<img class="card-img" src="' + esc(img) + '" alt="' + esc(name) + '" loading="lazy" onerror="this.style.display=\'none\'">' :
        '<div class="card-img poster-fallback"><span>' + esc((name || '?').charAt(0).toUpperCase()) + '</span></div>') +
      '<div class="card-title">' + esc(name) + '</div>' + progress + '</div>';
  }

  function openByKind(kind, id) {
    var catalog = global.Channels.catalog;
    if (!catalog) return;
    if (kind === 'live') {
      var ch = global.Channels.channelById(id);
      if (ch) PlayerScreen.playLive(ch);
    } else if (kind === 'vod') {
      var movie = null;
      catalog.vodStreams.forEach(function (v) { if (v.id === id) movie = v; });
      if (movie) openDetail('movie', movie);
    } else if (kind === 'series') {
      var serie = null;
      catalog.series.forEach(function (s) { if (s.id === id) serie = s; });
      if (serie) openDetail('series', serie);
    }
  }

  function openDetailOrPlay(item) {
    if (!item) return;
    // Canal ao vivo: está no catálogo de liveStreams.
    var ch = global.Channels.channelById(item.id);
    if (ch) { PlayerScreen.playLive(ch); return; }
    // Filme tem containerExtension/plot de VOD; série tem temporadas.
    var catalog = global.Channels.catalog;
    if (catalog) {
      var isMovie = catalog.vodStreams.some(function (v) { return v.id === item.id; });
      if (isMovie) { openDetail('movie', item); return; }
    }
    openDetail('series', item);
  }

  function bindRetry(sec, fn) {
    var btn = sec.querySelector('[data-action="retry"]');
    if (btn) btn.addEventListener('click', fn);
  }

  // ------------------------------------------------------------------
  // Screens.channels
  // ------------------------------------------------------------------
  function renderChannels() {
    var sec = section('channels');
    if (!sec) return;
    sec.innerHTML = loadingHtml();
    Nav.activate('channels', {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        if (action === 'filter') {
          State.channelsFilter = el.getAttribute('data-category') || '';
          renderChannelsGrid();
        } else if (action === 'open-channel') {
          var ch = global.Channels.channelById(parseInt(el.getAttribute('data-id'), 10));
          if (ch) PlayerScreen.playLive(ch);
        } else if (action === 'toggle-fav') {
          var ch2 = global.Channels.channelById(parseInt(el.getAttribute('data-id'), 10));
          if (ch2) {
            global.Channels.toggleFavorite('live', ch2);
            renderChannelsGrid();
          }
        } else if (action === 'channel-detail') {
          show('channeldetail', { id: parseInt(el.getAttribute('data-id'), 10) });
        } else if (action === 'show-all') {
          State.channelsFilter = '';
          renderChannelsGrid();
        }
      },
      onKey: function (key) {
        if (key === 405) { show('search'); return true; }
        if (key === 406) { show('history'); return true; }
        return false;
      }
    });

    ensureCatalog().then(function () {
      renderChannelsGrid();
    }).catch(function () {
      sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar os canais.'));
      bindRetry(sec, renderChannels);
    });
  }

  function renderChannelsGrid() {
    var sec = section('channels');
    if (!sec) return;
    var cats = global.Channels.liveCategories();
    // Favoritos e Esportes são filtros virtuais: partem de todos os canais.
    var list = (State.channelsFilter === '__fav' || State.channelsFilter === '__sports')
      ? global.Channels.liveByCategory('')
      : global.Channels.liveByCategory(State.channelsFilter);
    var favIds = {};
    global.Channels.favorites().forEach(function (f) { if (f.kind === 'live') favIds[f.id] = true; });

    // "Ver tudo ›" no guia: com um filtro ativo, volta para todos os canais.
    var html = '<div class="channels"><div class="section-title"><h1>' + esc(t('channels.title', 'Canais')) + '</h1>' +
      (State.channelsFilter
        ? '<button class="more focusable" data-action="show-all">' + esc(t('home.viewAll', 'Ver tudo ›')) + '</button>'
        : '') + '</div>';
    html += '<div class="chips">';
    html += '<button class="chip focusable' + (State.channelsFilter === '' ? ' active' : '') + '" data-action="filter" data-category="">' +
      esc(t('channels.all', 'Todos')) + '</button>';
    html += '<button class="chip focusable' + (State.channelsFilter === '__fav' ? ' active' : '') + '" data-action="filter" data-category="__fav">' +
      esc(t('channels.favorites', 'Favoritos')) + '</button>';
    // Filtro Esportes (Android: TvChannelsScreen sportsOnly): categorias
    // cujo nome indica esporte — só aparece quando a lista tem esporte.
    if (global.Channels.sportsCategories().length) {
      html += '<button class="chip focusable' + (State.channelsFilter === '__sports' ? ' active' : '') + '" data-action="filter" data-category="__sports">' +
        esc(t('channels.sports', 'Esportes')) + '</button>';
    }
    cats.forEach(function (c) {
      html += '<button class="chip focusable' + (State.channelsFilter === c.id ? ' active' : '') + '" data-action="filter" data-category="' + esc(c.id) + '">' +
        esc(c.name) + '</button>';
    });
    html += '</div>';

    var shown = list;
    if (State.channelsFilter === '__fav') {
      shown = list.filter(function (ch) { return favIds[ch.id]; });
    } else if (State.channelsFilter === '__sports') {
      shown = global.Channels.liveSports();
    }
    html += '<div class="channel-grid">';
    if (!shown.length) {
      var emptyMsg = State.channelsFilter === '__sports'
        ? t('channels.noSports', 'Nenhum canal de esportes na sua lista')
        : t('channels.noChannels', 'Nenhum canal encontrado');
      html += '<p class="empty">' + esc(emptyMsg) + '</p>';
    }
    shown.forEach(function (ch) {
      var fav = favIds[ch.id] ? ' ★' : '';
      html += '<div class="channel-card focusable" data-action="open-channel" data-id="' + ch.id + '" tabindex="0">' +
        (ch.icon ? '<img class="channel-logo" src="' + esc(ch.icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' :
          '<div class="channel-logo poster-fallback"><span>' + esc((ch.name || '?').charAt(0).toUpperCase()) + '</span></div>') +
        '<div class="channel-num">' + (ch.num || '') + '</div>' +
        '<div class="channel-name">' + esc(ch.name) + fav + '</div>' +
        '<div class="channel-epg" data-epg-for="' + ch.id + '"></div>' +
        '<button class="chip focusable" data-action="channel-detail" data-id="' + ch.id + '">' +
          esc(t('channels.details', 'Detalhes')) + '</button>' +
        '</div>';
    });
    html += '</div></div>';
    sec.innerHTML = html;
    var first = sec.querySelector('.focusable');
    if (first) Nav.focus(first);
    // Preenche "agora" em segundo plano (sem travar a grade).
    fillGridEpg(shown.slice(0, 60));
  }

  function fillGridEpg(channels) {
    var c = creds();
    if (!c) return;
    channels.forEach(function (ch) {
      global.Epg.nowNext(c, ch).then(function (nn) {
        var el = document.querySelector('[data-epg-for="' + ch.id + '"]');
        if (!el) return;
        if (nn.now) {
          el.textContent = t('channels.now', 'Agora') + ': ' + nn.now.title;
        } else if (nn.next) {
          el.textContent = t('channels.next', 'A seguir') + ': ' + nn.next.title;
        }
      }).catch(function () {});
    });
  }

  // ------------------------------------------------------------------
  // Screens.movies / Screens.series (catálogos VOD)
  // ------------------------------------------------------------------
  function renderVod(kind) {
    var secId = kind === 'movie' ? 'movies' : 'series';
    var sec = section(secId);
    if (!sec) return;
    sec.innerHTML = loadingHtml();
    Nav.activate(secId, {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        if (action === 'filter') {
          if (kind === 'movie') State.moviesFilter = el.getAttribute('data-category') || '';
          else State.seriesFilter = el.getAttribute('data-category') || '';
          renderVodGrid(kind);
        } else if (action === 'open') {
          openByKind(kind === 'movie' ? 'vod' : 'series', parseInt(el.getAttribute('data-id'), 10));
        }
      }
    });
    ensureCatalog().then(function () { renderVodGrid(kind); })
      .catch(function () {
        sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar o catálogo.'));
        bindRetry(sec, function () { renderVod(kind); });
      });
  }

  function renderVodGrid(kind) {
    var secId = kind === 'movie' ? 'movies' : 'series';
    var sec = section(secId);
    if (!sec) return;
    var filter = kind === 'movie' ? State.moviesFilter : State.seriesFilter;
    var cats = kind === 'movie' ? global.Channels.vodCategories() : global.Channels.seriesCategories();
    var list = kind === 'movie'
      ? global.Channels.vodByCategory(filter)
      : global.Channels.seriesByCategory(filter);
    var title = kind === 'movie' ? t('movies.title', 'Filmes') : t('series.title', 'Séries');
    var empty = kind === 'movie'
      ? t('movies.noMovies', 'Nenhum filme nesta categoria.')
      : t('series.noSeries', 'Nenhuma série nesta categoria.');

    var html = '<div class="vod"><h1>' + esc(title) + '</h1><div class="chips">';
    html += '<button class="chip focusable' + (filter === '' ? ' active' : '') + '" data-action="filter" data-category="">' +
      esc(t('channels.all', 'Todos')) + '</button>';
    cats.forEach(function (c) {
      html += '<button class="chip focusable' + (filter === c.id ? ' active' : '') + '" data-action="filter" data-category="' + esc(c.id) + '">' +
        esc(c.name) + '</button>';
    });
    html += '</div><div class="poster-grid">';
    if (!list.length) html += '<p class="empty">' + esc(empty) + '</p>';
    list.forEach(function (item) {
      html += cardHtml(kind === 'movie' ? 'vod' : 'series', item.id, item.name, item.cover || item.icon);
    });
    html += '</div></div>';
    sec.innerHTML = html;
    var first = sec.querySelector('.focusable');
    if (first) Nav.focus(first);
  }

  // ------------------------------------------------------------------
  // Screens.detail
  // ------------------------------------------------------------------
  function openDetail(kind, item) {
    State.detail = { kind: kind, item: item, info: null };
    show('detail');
    renderDetail();
  }

  function renderDetail() {
    var sec = section('detail');
    var d = State.detail;
    if (!sec || !d) return;
    sec.innerHTML = loadingHtml();
    Nav.activate('detail', {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        if (action === 'play-movie') {
          PlayerScreen.playVod(d.item);
        } else if (action === 'play-episode') {
          var season = parseInt(el.getAttribute('data-season'), 10);
          var epId = parseInt(el.getAttribute('data-episode'), 10);
          PlayerScreen.playEpisode(d, season, epId);
        } else if (action === 'toggle-fav') {
          var isFav = global.Channels.toggleFavorite(d.kind, d.item);
          el.textContent = isFav
            ? t('detail.removeFavorite', 'Remover dos favoritos')
            : t('detail.addFavorite', 'Adicionar aos favoritos');
        }
      }
    });

    var c = creds();
    if (!c) { sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar os detalhes.')); return; }
    var infoPromise = d.kind === 'movie'
      ? global.XtreamApi.getVodInfo(c.baseUrl, c.username, c.password, d.item.id)
      : global.XtreamApi.getSeriesInfo(c.baseUrl, c.username, c.password, d.item.id);

    infoPromise.then(function (info) {
      d.info = info;
      var item = d.item;
      var meta = d.kind === 'movie' ? info.info : info.info;
      var isFav = global.Channels.isFavorite(d.kind, item.id);
      var html = '<div class="detail">';
      html += '<div class="detail-header">' + posterHtml({ name: item.name, cover: meta.cover || item.cover || item.icon }, 'detail-poster');
      html += '<div class="detail-info"><h1>' + esc(item.name) + '</h1>';
      html += '<div class="detail-meta">';
      if (meta.rating) html += '<span>★ ' + esc(meta.rating) + '</span>';
      if (meta.releaseDate) html += '<span>' + esc(String(meta.releaseDate).slice(0, 4)) + '</span>';
      if (meta.genre) html += '<span>' + esc(meta.genre) + '</span>';
      if (meta.duration || item.duration) html += '<span>' + esc(fmtDuration(meta.duration || item.duration)) + '</span>';
      html += '</div>';
      if (meta.plot) html += '<p class="detail-plot">' + esc(meta.plot) + '</p>';
      if (meta.cast) html += '<p><strong>' + esc(t('detail.cast', 'Elenco')) + ':</strong> ' + esc(meta.cast) + '</p>';
      if (meta.director) html += '<p><strong>' + esc(t('detail.director', 'Direção')) + ':</strong> ' + esc(meta.director) + '</p>';
      html += '<div class="detail-actions">';
      if (d.kind === 'movie') {
        html += '<button class="btn btn-primary focusable" data-action="play-movie">' + esc(t('detail.play', 'Assistir')) + '</button>';
      }
      html += '<button class="btn focusable" data-action="toggle-fav">' +
        esc(isFav ? t('detail.removeFavorite', 'Remover dos favoritos') : t('detail.addFavorite', 'Adicionar aos favoritos')) + '</button>';
      html += '</div></div></div>';

      if (d.kind === 'series' && info.seasons) {
        html += '<div class="seasons">';
        info.seasons.forEach(function (s) {
          html += '<h2>' + esc(t('series.season', 'Temporada') + ' ' + s.season) + '</h2><div class="episode-list">';
          s.episodes.forEach(function (ep) {
            html += '<div class="episode focusable" data-action="play-episode" data-season="' + s.season + '" data-episode="' + ep.id + '" tabindex="0">' +
              '<span class="episode-num">' + ep.episodeNum + '</span>' +
              '<span class="episode-title">' + esc(ep.title || (t('series.episode', 'Episódio') + ' ' + ep.episodeNum)) + '</span>' +
              (ep.duration ? '<span class="episode-duration">' + esc(fmtDuration(ep.duration)) + '</span>' : '') +
              '</div>';
          });
          html += '</div>';
        });
        html += '</div>';
      }
      html += '</div>';
      sec.innerHTML = html;
      var first = sec.querySelector('.focusable');
      if (first) Nav.focus(first);
    }).catch(function () {
      sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar os detalhes.'));
      bindRetry(sec, renderDetail);
    });
  }

  // ------------------------------------------------------------------
  // Screens.epg
  // ------------------------------------------------------------------
  function renderEpg() {
    var sec = section('epg');
    if (!sec) return;
    sec.innerHTML = loadingHtml();
    Nav.activate('epg', {
      onOk: function (el) {
        var id = parseInt(el.getAttribute('data-id'), 10);
        var ch = global.Channels.channelById(id);
        if (ch) PlayerScreen.playLive(ch);
      }
    });
    var c = creds();
    ensureCatalog().then(function (catalog) {
      var channels = catalog.liveStreams.slice(0, 60);
      State.epgChannels = channels;
      var rows = channels.map(function (ch) {
        return '<div class="epg-row focusable" data-id="' + ch.id + '" tabindex="0">' +
          '<div class="epg-channel">' +
            (ch.icon ? '<img src="' + esc(ch.icon) + '" alt="" onerror="this.style.display=\'none\'">' : '') +
            '<span>' + esc(ch.name) + '</span></div>' +
          '<div class="epg-programs" data-epg-row="' + ch.id + '">' +
            '<span class="epg-loading">' + esc(t('common.loading', 'Carregando…')) + '</span></div></div>';
      });
      sec.innerHTML = '<div class="epg"><h1>' + esc(t('epg.title', 'Guia de programação')) + '</h1>' + rows.join('') + '</div>';
      var first = sec.querySelector('.focusable');
      if (first) Nav.focus(first);
      channels.forEach(function (ch) {
        global.Epg.nowNext(c, ch).then(function (nn) {
          var row = document.querySelector('[data-epg-row="' + ch.id + '"]');
          if (!row) return;
          var html = '';
          if (nn.now) {
            html += '<div class="epg-now"><span class="epg-time">' + fmtClock(nn.now.startTs) + ' – ' + fmtClock(nn.now.stopTs) + '</span>' +
              '<span class="epg-title">' + esc(nn.now.title) + '</span>' +
              '<span class="epg-progress"><span style="width:' + Math.round(nn.now.progress * 100) + '%"></span></span></div>';
          }
          if (nn.next) {
            html += '<div class="epg-next"><span class="epg-time">' + fmtClock(nn.next.startTs) + '</span>' +
              '<span class="epg-title">' + esc(nn.next.title) + '</span></div>';
          }
          if (!html) html = '<span class="empty">' + esc(t('epg.noEpg', 'Sem programação')) + '</span>';
          row.innerHTML = html;
        }).catch(function () {});
      });
    }).catch(function () {
      sec.innerHTML = errorHtml(t('common.error', 'Não foi possível carregar o guia.'));
      bindRetry(sec, renderEpg);
    });
  }

  // ------------------------------------------------------------------
  // Screens.player
  // ------------------------------------------------------------------
  var PlayerScreen = {
    currentChannel: null,
    currentList: [],       // lista de canais para zap
    currentIndex: -1,
    currentVod: null,     // { kind:'movie'|'series', item, season, episodeId }
    zapBuffer: '',
    zapTimer: null,
    overlayTimer: null,
    controlsTimer: null,
    nextEpTimer: null,
    positionSaveTimer: null,
    lastPosition: 0,
    active: false,
    keyHandler: null,

    _isLive: function () {
      return !!(this.currentChannel);
    },

    // ---- Entradas ---------------------------------------------------
    playLive: function (channel, list) {
      var self = this;
      var play = function () {
        var c = creds();
        if (!c) return;
        self.currentVod = null;
        self.currentChannel = channel;
        self.currentList = list || (global.Channels.catalog ? global.Channels.catalog.liveStreams : [channel]);
        self.currentIndex = -1;
        for (var i = 0; i < self.currentList.length; i++) {
          if (self.currentList[i].id === channel.id) { self.currentIndex = i; break; }
        }
        show('player');
        self._activate();
        var urlBuilder = function (ext) {
          return global.XtreamApi.liveUrl(c.baseUrl, c.username, c.password, channel.id, ext);
        };
        global.Player.play({
          url: urlBuilder('m3u8'),
          type: 'live',
          title: channel.name,
          channel: channel,
          urlBuilder: urlBuilder
        });
        global.Channels.addToHistory('live', channel, 0);
        self._refreshOverlay();
        self._showControls(3000);
      };
      // Bloqueio parental sobrepõe o player.
      if (global.ParentalControl && global.ParentalControl.isBlocked(channel)) {
        global.ParentalControl.ensureAccess(channel, play, function () {});
      } else {
        play();
      }
    },

    playVod: function (movie, startPosition) {
      var self = this;
      var play = function () {
        var c = creds();
        if (!c) return;
        self.currentChannel = null;
        self.currentVod = { kind: 'movie', item: movie };
        show('player');
        self._activate();
        global.Player.play({
          url: global.XtreamApi.movieUrl(c.baseUrl, c.username, c.password, movie.id, movie.containerExtension || 'mp4'),
          type: 'vod',
          title: movie.name,
          startPosition: startPosition || 0
        });
        self._showControls(3000);
        self._startPositionSaver();
      };
      if (global.ParentalControl && global.ParentalControl.isBlocked(movie)) {
        global.ParentalControl.ensureAccess(movie, play, function () {});
      } else {
        play();
      }
    },

    playEpisode: function (detail, season, episodeId) {
      var self = this;
      var play = function () {
        var c = creds();
        if (!c || !detail.info) return;
        var ep = null;
        detail.info.seasons.forEach(function (s) {
          if (s.season === season) {
            s.episodes.forEach(function (e) { if (e.id === episodeId) ep = e; });
          }
        });
        if (!ep) return;
        self.currentChannel = null;
        self.currentVod = { kind: 'series', item: detail.item, detail: detail, season: season, episodeId: episodeId };
        show('player');
        self._activate();
        global.Player.play({
          url: global.XtreamApi.episodeUrl(c.baseUrl, c.username, c.password, ep.id, ep.containerExtension || 'mp4'),
          type: 'vod',
          title: detail.item.name + ' — ' + (ep.title || ('E' + ep.episodeNum))
        });
        self._showControls(3000);
        self._startPositionSaver();
      };
      if (global.ParentalControl && global.ParentalControl.isBlocked(detail.item)) {
        global.ParentalControl.ensureAccess(detail.item, play, function () {});
      } else {
        play();
      }
    },

    // ---- Ativação / teclas ------------------------------------------
    _activate: function () {
      this.active = true;
      this._renderShell();
      var self = this;
      if (this.keyHandler) document.removeEventListener('keydown', this.keyHandler, true);
      this.keyHandler = function (e) { self._onKey(e); };
      document.addEventListener('keydown', this.keyHandler, true);
      // Eventos do player -> UI.
      global.Player.off('statechange', this._boundState);
      this._boundState = function (data) { self._onPlayerState(data); };
      global.Player.on('statechange', this._boundState);
      global.Player.off('error', this._boundError);
      this._boundError = function (err) { self._onPlayerError(err); };
      global.Player.on('error', this._boundError);
      global.Player.off('ended', this._boundEnded);
      this._boundEnded = function () { self._onEnded(); };
      global.Player.on('ended', this._boundEnded);
      global.Player.off('timeupdate', this._boundTime);
      this._boundTime = function (d) { self._onTime(d); };
      global.Player.on('timeupdate', this._boundTime);
    },

    deactivate: function () {
      this.active = false;
      if (this.keyHandler) {
        document.removeEventListener('keydown', this.keyHandler, true);
        this.keyHandler = null;
      }
      this._clearTimers();
      try { global.Player.stop({ silent: true }); } catch (e) {}
    },

    _clearTimers: function () {
      if (this.zapTimer) { clearTimeout(this.zapTimer); this.zapTimer = null; }
      if (this.overlayTimer) { clearTimeout(this.overlayTimer); this.overlayTimer = null; }
      if (this.controlsTimer) { clearTimeout(this.controlsTimer); this.controlsTimer = null; }
      if (this.nextEpTimer) { clearTimeout(this.nextEpTimer); this.nextEpTimer = null; }
      if (this.positionSaveTimer) { clearInterval(this.positionSaveTimer); this.positionSaveTimer = null; }
    },

    _renderShell: function () {
      var sec = section('player');
      if (!sec) return;
      sec.innerHTML =
        '<div class="player-screen">' +
          '<div class="player-video-wrap"></div>' +
          '<div class="player-overlay" id="player-overlay" hidden>' +
            '<div class="player-overlay-logo">GPTV</div>' +
            '<div class="player-overlay-num" id="player-overlay-num"></div>' +
            '<div class="player-overlay-name" id="player-overlay-name"></div>' +
            '<div class="player-overlay-epg" id="player-overlay-epg"></div>' +
          '</div>' +
          '<div class="player-zap" id="player-zap" hidden></div>' +
          '<div class="player-controls" id="player-controls" hidden>' +
            '<div class="player-title" id="player-title"></div>' +
            '<div class="player-progress" id="player-progress"><span id="player-progress-bar"></span></div>' +
            '<div class="player-buttons">' +
              '<button class="pbtn focusable" data-paction="prev">⏮</button>' +
              '<button class="pbtn focusable" data-paction="playpause">⏯</button>' +
              '<button class="pbtn focusable" data-paction="next">⏭</button>' +
              '<button class="pbtn focusable" data-paction="audio">' + esc(t('player.audio', 'Áudio')) + '</button>' +
              '<button class="pbtn focusable" data-paction="subtitle">' + esc(t('player.subtitles', 'Legendas')) + '</button>' +
              '<button class="pbtn focusable" data-paction="quality">' + esc(t('player.quality', 'Qualidade')) + '</button>' +
              '<button class="pbtn focusable" data-paction="aspect">' + esc(t('player.aspect', 'Proporção')) + '</button>' +
              '<button class="pbtn focusable" data-paction="favorite">♥</button>' +
              '<button class="pbtn focusable" data-paction="epg">' + esc(t('player.epg', 'Guia')) + '</button>' +
              '<button class="pbtn focusable" data-paction="retry">' + esc(t('player.retry', 'Tentar novamente')) + '</button>' +
            '</div>' +
            '<div class="player-status" id="player-status"></div>' +
            '<div class="player-hints">' + esc(t('player.backHint', 'Vermelho: voltar')) + ' · ' + esc(t('player.playPauseHint', 'Verde: reproduzir/pausar')) + ' · ' + esc(t('player.searchHint', 'Amarelo: busca')) + ' · ' + esc(t('player.historyHint', 'Azul: histórico')) + '</div>' +
          '</div>' +
          '<div class="player-channel-list" id="player-channel-list" hidden></div>' +
          '<div class="player-next-ep" id="player-next-ep" hidden></div>' +
          '<div class="player-error" id="player-error" hidden></div>' +
        '</div>';
      var self = this;
      sec.querySelectorAll('[data-paction]').forEach(function (btn) {
        btn.addEventListener('click', function () { self._doAction(btn.getAttribute('data-paction')); });
      });
    },

    _onKey: function (e) {
      if (!this.active) return;
      var key = e.keyCode || e.which;
      var self = this;
      // Dígitos 0-9: zap por número (até 3 dígitos).
      if (key >= 48 && key <= 57 && this._isLive()) {
        this._zapDigit(String.fromCharCode(key));
        e.preventDefault(); e.stopPropagation();
        return;
      }
      switch (key) {
        case 13: // OK: revela os controles sem pausar
          this._showControls(3000);
          e.preventDefault(); e.stopPropagation();
          break;
        case 10009: case 461: // Voltar
          this.deactivate();
          if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
          e.preventDefault(); e.stopPropagation();
          break;
        case 38: // UP: troca de canal (ao vivo) com controles ocultos
          if (this._isLive()) { this._zapStep(1); e.preventDefault(); e.stopPropagation(); }
          break;
        case 40: // DOWN: troca de canal (ao vivo) com controles ocultos
          if (this._isLive()) { this._zapStep(-1); e.preventDefault(); e.stopPropagation(); }
          break;
        case 37: // LEFT
          if (!this._isLive()) { global.Player.seekBy(-10); this._showControls(3000); }
          e.preventDefault(); e.stopPropagation();
          break;
        case 39: // RIGHT
          if (!this._isLive()) { global.Player.seekBy(10); this._showControls(3000); }
          e.preventDefault(); e.stopPropagation();
          break;
        case 403: // Vermelho = voltar (sai do player). Decisão:
          // o mapeamento global das teclas coloridas (Android TvShell
          // e js/app.js) vale em TODAS as telas: vermelho é voltar.
          // Antes, vermelho e verde pausavam/retomavam dentro do
          // player, o que conflitava com esse mapa — o usuário
          // apertava vermelho esperando sair e só pausava o vídeo.
          this.deactivate();
          if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
          e.preventDefault(); e.stopPropagation();
          break;
        case 404: // Verde = reproduzir/pausar (Android: verde é a
          // tecla de ação; no player ela alterna play/pause).
          global.Player.togglePlayPause();
          this._showControls(3000);
          e.preventDefault(); e.stopPropagation();
          break;
        case 405: // Amarelo = busca
          this.deactivate();
          show('search');
          e.preventDefault(); e.stopPropagation();
          break;
        case 406: // Azul = histórico
          this.deactivate();
          show('history');
          e.preventDefault(); e.stopPropagation();
          break;
        case 415: // Play
          global.Player.resume(); this._showControls(3000);
          e.preventDefault(); e.stopPropagation();
          break;
        case 19: // Pause
          global.Player.pause(); this._showControls(3000);
          e.preventDefault(); e.stopPropagation();
          break;
        default:
          break;
      }
    },

    _doAction: function (action) {
      var self = this;
      switch (action) {
        case 'prev': this._zapStep(-1); break;
        case 'next': this._zapStep(1); break;
        case 'playpause': global.Player.togglePlayPause(); break;
        case 'audio': this._cycleTrack('audio'); break;
        case 'subtitle': this._cycleTrack('subtitle'); break;
        case 'quality': this._cycleQuality(); break;
        case 'aspect':
          global.Player.cycleAspect();
          this._showControls(3000);
          break;
        case 'favorite': {
          var item = this.currentChannel || (this.currentVod && this.currentVod.item);
          var kind = this.currentChannel ? 'live' : (this.currentVod ? this.currentVod.kind : null);
          if (item && kind) global.Channels.toggleFavorite(kind, item);
          this._showControls(3000);
          break;
        }
        case 'epg':
          this.deactivate();
          show('epg');
          break;
        case 'retry': {
          var st = global.Player.getState();
          if (this.currentChannel) this.playLive(this.currentChannel, this.currentList);
          else if (this.currentVod) {
            if (this.currentVod.kind === 'movie') this.playVod(this.currentVod.item);
            else this.playEpisode(this.currentVod.detail, this.currentVod.season, this.currentVod.episodeId);
          }
          break;
        }
      }
    },

    _cycleTrack: function (type) {
      var tracks = type === 'audio' ? global.Player.getAudioTracks() : global.Player.getSubtitleTracks();
      if (!tracks.length) {
        this._setStatus(type === 'audio' ? t('player.audio', 'Áudio') + ': —' : t('player.subtitles', 'Legendas') + ': —');
        this._showControls(3000);
        return;
      }
      var current = type === 'audio' ? global.Player.audioTrackIndex : global.Player.subtitleTrackIndex;
      var next = (current + 1) % (tracks.length + (type === 'subtitle' ? 1 : 0));
      if (type === 'subtitle' && next === tracks.length) next = -1; // "desligado"
      if (type === 'audio') global.Player.setAudioTrack(next);
      else global.Player.setSubtitleTrack(next);
      var label = next < 0 ? '—' : (tracks[next].language || tracks[next].description || ('#' + (next + 1)));
      this._setStatus((type === 'audio' ? t('player.audio', 'Áudio') : t('player.subtitles', 'Legendas')) + ': ' + label);
      this._showControls(3000);
    },

    _cycleQuality: function () {
      var order = ['AUTO', '2160', '1080', '720', '480'];
      var next = order[(order.indexOf(global.Player.quality) + 1) % order.length];
      global.Player.setQuality(next);
      this._setStatus(t('player.quality', 'Qualidade') + ': ' + (next === 'AUTO' ? 'Auto' : next + 'p'));
      this._showControls(3000);
    },

    // ---- Zap ---------------------------------------------------------
    _zapDigit: function (d) {
      var self = this;
      this.zapBuffer += d;
      if (this.zapBuffer.length > 3) this.zapBuffer = this.zapBuffer.slice(-3);
      var zapEl = $('player-zap');
      if (zapEl) { zapEl.hidden = false; zapEl.textContent = this.zapBuffer; }
      if (this.zapTimer) clearTimeout(this.zapTimer);
      this.zapTimer = setTimeout(function () {
        var num = parseInt(self.zapBuffer, 10);
        self.zapBuffer = '';
        if (zapEl) zapEl.hidden = true;
        var ch = global.Channels.channelByNum(num);
        if (ch) self.playLive(ch, self.currentList);
        else self._setStatus(t('player.channelNotFound', 'Canal não encontrado.'));
      }, 1500);
    },

    _zapStep: function (delta) {
      if (!this.currentList.length || this.currentIndex < 0) return;
      var n = this.currentList.length;
      var next = (this.currentIndex + delta + n) % n;
      this.playLive(this.currentList[next], this.currentList);
    },

    // ---- Overlay (3 s) e controles -----------------------------------
    _refreshOverlay: function () {
      var ch = this.currentChannel;
      if (!ch) return;
      var numEl = $('player-overlay-num');
      var nameEl = $('player-overlay-name');
      var epgEl = $('player-overlay-epg');
      if (numEl) numEl.textContent = ch.num ? String(ch.num) : '';
      if (nameEl) nameEl.textContent = ch.name || '';
      var overlay = $('player-overlay');
      if (overlay) {
        overlay.hidden = false;
        var self = this;
        if (this.overlayTimer) clearTimeout(this.overlayTimer);
        this.overlayTimer = setTimeout(function () { overlay.hidden = true; }, 3000);
      }
      var c = creds();
      if (c && epgEl) {
        global.Epg.nowNext(c, ch).then(function (nn) {
          var txt = '';
          if (nn.now) txt += t('epg.now', 'Agora') + ': ' + nn.now.title;
          if (nn.next) txt += (txt ? '  •  ' : '') + t('epg.next', 'A seguir') + ': ' + nn.next.title;
          epgEl.textContent = txt;
        }).catch(function () {});
      }
      var titleEl = $('player-title');
      if (titleEl) titleEl.textContent = ch.name || '';
    },

    _showControls: function (ms) {
      var controls = $('player-controls');
      if (!controls) return;
      controls.hidden = false;
      var titleEl = $('player-title');
      if (titleEl) {
        titleEl.textContent = this.currentChannel
          ? this.currentChannel.name
          : (global.Player.getState().title || '');
      }
      var self = this;
      if (this.controlsTimer) clearTimeout(this.controlsTimer);
      this.controlsTimer = setTimeout(function () { controls.hidden = true; }, ms || 3000);
    },

    _hideControls: function () {
      var controls = $('player-controls');
      if (controls) controls.hidden = true;
    },

    _setStatus: function (msg) {
      var el = $('player-status');
      if (el) el.textContent = msg || '';
    },

    // ---- Eventos do Player -------------------------------------------
    _onPlayerState: function (data) {
      if (!this.active) return;
      var phase = data && data.state;
      if (phase === 'PLAYING') {
        var errEl = $('player-error');
        if (errEl) errEl.hidden = true;
        this._setStatus('');
        if (this._isLive()) this._refreshOverlay();
      } else if (phase === 'RECONNECTING') {
        this._setStatus(global.Player.statusMessage());
        this._showControls(5000);
      } else if (phase === 'BUFFERING' || phase === 'LOADING') {
        this._setStatus(global.Player.statusMessage());
      }
    },

    _onPlayerError: function (err) {
      if (!this.active) return;
      var errEl = $('player-error');
      if (errEl) {
        errEl.hidden = false;
        errEl.innerHTML = '<p>' + esc(err.friendly || t('player.error', 'Não foi possível reproduzir este conteúdo.')) + '</p>' +
          '<p class="player-error-hint">' + esc(t('player.errorRetry', 'Pressione OK para tentar novamente.')) + '</p>';
      }
      this._showControls(8000);
    },

    _onTime: function (d) {
      if (!this.active) return;
      this.lastPosition = (d && d.positionSeconds) || 0;
      var bar = $('player-progress-bar');
      if (bar) {
        var st = global.Player.getState();
        var pct = st.durationSeconds > 0 ? Math.min(100, (st.positionSeconds / st.durationSeconds) * 100) : 0;
        bar.style.width = pct + '%';
      }
    },

    _startPositionSaver: function () {
      var self = this;
      if (this.positionSaveTimer) clearInterval(this.positionSaveTimer);
      this.positionSaveTimer = setInterval(function () {
        if (!self.currentVod || !self.active) return;
        var kind = self.currentVod.kind;
        var item = self.currentVod.item;
        var pos = global.Player.getPosition();
        var dur = global.Player.getDuration();
        // Perto do fim: remove do "continuar assistindo".
        if (dur > 0 && pos > dur - 30) pos = 0;
        global.Channels.addToHistory(kind, item, pos);
      }, 15000);
    },

    /** Fim de episódio: aviso do próximo SEM pausar; avança sozinho. */
    _onEnded: function () {
      if (!this.active) return;
      if (this.currentVod && this.currentVod.kind === 'series') {
        this._scheduleNextEpisode();
        return;
      }
      if (this.currentVod && this.currentVod.kind === 'movie') {
        global.Channels.addToHistory('vod', this.currentVod.item, 0);
      }
    },

    _scheduleNextEpisode: function () {
      var self = this;
      var detail = this.currentVod.detail;
      var season = this.currentVod.season;
      var currentId = this.currentVod.episodeId;
      if (!detail || !detail.info) return;
      var next = null;
      detail.info.seasons.forEach(function (s) {
        if (next) return;
        if (s.season === season) {
          for (var i = 0; i < s.episodes.length; i++) {
            if (s.episodes[i].id === currentId && s.episodes[i + 1]) {
              next = { season: season, episode: s.episodes[i + 1] };
              break;
            }
          }
        }
      });
      if (!next) {
        // Fim da temporada: tenta a primeira da próxima temporada.
        var seasons = detail.info.seasons;
        for (var j = 0; j < seasons.length; j++) {
          if (seasons[j].season === season && seasons[j + 1] && seasons[j + 1].episodes[0]) {
            next = { season: seasons[j + 1].season, episode: seasons[j + 1].episodes[0] };
            break;
          }
        }
      }
      var banner = $('player-next-ep');
      if (!next) {
        if (banner) {
          banner.hidden = false;
          banner.textContent = t('player.endOfSeason', 'Fim da temporada.');
          setTimeout(function () { banner.hidden = true; }, 5000);
        }
        return;
      }
      // Aviso sem pausar: o episódio atual já terminou; o próximo
      // começa em 5 s, e OK adianta.
      var countdown = 5;
      var label = t('player.nextEpisode', 'Próximo episódio') + ': ' +
        (next.episode.title || (t('series.episode', 'Episódio') + ' ' + next.episode.episodeNum));
      var render = function () {
        if (banner) {
          banner.hidden = false;
          banner.textContent = label + ' — ' +
            t('detail.nextEpisodeIn', 'começa em {s}s').replace('{s}', String(countdown));
        }
      };
      render();
      if (this.nextEpTimer) clearTimeout(this.nextEpTimer);
      var tick = function () {
        countdown--;
        if (countdown <= 0) {
          if (banner) banner.hidden = true;
          self.playEpisode(detail, next.season, next.episode.id);
        } else {
          render();
          self.nextEpTimer = setTimeout(tick, 1000);
        }
      };
      this.nextEpTimer = setTimeout(tick, 1000);
      // OK durante o aviso adianta o próximo episódio.
      var okHandler = function (e) {
        if ((e.keyCode || e.which) === 13) {
          if (self.nextEpTimer) clearTimeout(self.nextEpTimer);
          document.removeEventListener('keydown', okHandler, true);
          if (banner) banner.hidden = true;
          self.playEpisode(detail, next.season, next.episode.id);
        }
      };
      document.addEventListener('keydown', okHandler, true);
      setTimeout(function () {
        document.removeEventListener('keydown', okHandler, true);
      }, 6000);
    }
  };

  // ------------------------------------------------------------------
  // Screens.mylist / Screens.search / Screens.history
  // ------------------------------------------------------------------
  function renderMylist() {
    var sec = section('mylist');
    if (!sec) return;
    var favs = global.Channels.favorites();
    Nav.activate('mylist', {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        if (action === 'open') {
          openByKind(el.getAttribute('data-kind'), parseInt(el.getAttribute('data-id'), 10));
        } else if (action === 'remove') {
          var kind = el.getAttribute('data-kind');
          var id = parseInt(el.getAttribute('data-id'), 10);
          var item = { id: id };
          global.Channels.toggleFavorite(kind, item);
          renderMylist();
        }
      }
    });
    var html = '<div class="mylist"><h1>' + esc(t('mylist.title', 'Minha Lista')) + '</h1>';
    if (!favs.length) {
      html += '<p class="empty">' + esc(t('mylist.empty', 'Sua lista está vazia')) + '</p>';
    } else {
      html += '<div class="poster-grid">';
      favs.forEach(function (f) {
        html += '<div class="card focusable" data-action="open" data-kind="' + esc(f.kind) + '" data-id="' + f.id + '" tabindex="0">' +
          (f.icon ? '<img class="card-img" src="' + esc(f.icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' :
            '<div class="card-img poster-fallback"><span>' + esc((f.name || '?').charAt(0).toUpperCase()) + '</span></div>') +
          '<div class="card-title">' + esc(f.name) + '</div>' +
          '<button class="card-remove focusable" data-action="remove" data-kind="' + esc(f.kind) + '" data-id="' + f.id + '">' +
          esc(t('mylist.remove', 'Remover')) + '</button></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    sec.innerHTML = html;
    var first = sec.querySelector('.focusable');
    if (first) Nav.focus(first);
  }

  function renderSearch() {
    var sec = section('search');
    if (!sec) return;
    sec.innerHTML =
      '<div class="search"><h1>' + esc(t('search.title', 'Buscar')) + '</h1>' +
      '<input id="search-input" class="search-input focusable" type="text" placeholder="' +
      esc(t('search.placeholder', 'Buscar canais, filmes e séries')) + '" value="' + esc(State.searchQuery) + '">' +
      '<p class="search-hint">' + esc(t('search.hint', 'Digite pelo menos duas letras para buscar em canais, filmes e séries ao mesmo tempo.')) + '</p>' +
      '<div id="search-results" class="search-results"></div></div>';
    var input = $('search-input');
    Nav.activate('search', {
      onOk: function (el) {
        if (el === input) {
          State.searchQuery = input.value || '';
          doSearch();
        } else if (el.getAttribute('data-action') === 'open') {
          openByKind(el.getAttribute('data-kind'), parseInt(el.getAttribute('data-id'), 10));
        }
      },
      onKey: function (key) {
        // Enter dentro do input dispara a busca.
        if (key === 13 && document.activeElement === input) {
          State.searchQuery = input.value || '';
          doSearch();
          return true;
        }
        return false;
      }
    });
    if (input) {
      input.addEventListener('change', function () {
        State.searchQuery = input.value || '';
        doSearch();
      });
      input.addEventListener('input', function () {
        State.searchQuery = input.value || '';
      });
    }
    if (State.searchQuery) doSearch();
    if (input) Nav.focus(input);
  }

  function doSearch() {
    var box = $('search-results');
    if (!box) return;
    var q = (State.searchQuery || '').trim();
    if (!q) { box.innerHTML = ''; return; }
    box.innerHTML = loadingHtml();
    ensureCatalog().then(function () {
      var r = global.Channels.search(q);
      var total = r.channels.length + r.movies.length + r.series.length;
      var html = '';
      if (!total) {
        html = '<p class="empty">' + esc(t('search.noResults', 'Não encontramos nada com “{query}”. Tente outro termo.', { query: q })) + '</p>';
      } else {
        html += '<div class="poster-grid">';
        r.channels.forEach(function (ch) { html += cardHtml('live', ch.id, ch.name, ch.icon); });
        r.movies.forEach(function (m) { html += cardHtml('vod', m.id, m.name, m.cover || m.icon); });
        r.series.forEach(function (s) { html += cardHtml('series', s.id, s.name, s.cover); });
        html += '</div>';
      }
      box.innerHTML = html;
      var first = box.querySelector('.focusable');
      if (first) Nav.focus(first);
    }).catch(function () {
      box.innerHTML = errorHtml(t('common.error', 'Não foi possível buscar.'));
    });
  }

  function renderHistory() {
    var sec = section('history');
    if (!sec) return;
    var hist = global.Channels.history();
    Nav.activate('history', {
      onOk: function (el) {
        var action = el.getAttribute('data-action');
        if (action === 'open') {
          var kind = el.getAttribute('data-kind');
          var id = parseInt(el.getAttribute('data-id'), 10);
          if (kind === 'live') {
            var ch = global.Channels.channelById(id);
            if (ch) PlayerScreen.playLive(ch);
          } else if (kind === 'vod') {
            var catalog = global.Channels.catalog;
            var movie = null;
            if (catalog) catalog.vodStreams.forEach(function (v) { if (v.id === id) movie = v; });
            if (movie) {
              var pos = parseInt(el.getAttribute('data-pos'), 10) || 0;
              PlayerScreen.playVod(movie, pos);
            }
          } else if (kind === 'series') {
            openByKind('series', id);
          }
        } else if (action === 'clear') {
          global.Channels.clearHistory();
          renderHistory();
        }
      }
    });
    var html = '<div class="history"><h1>' + esc(t('history.title', 'Histórico')) + '</h1>';
    if (hist.length) {
      html += '<button class="btn focusable" data-action="clear">' + esc(t('history.clear', 'Limpar histórico')) + '</button>';
    }
    if (!hist.length) {
      html += '<p class="empty">' + esc(t('history.empty', 'Nada por aqui')) + '</p>';
    } else {
      html += '<div class="history-list">';
      hist.forEach(function (h) {
        var when = new Date(h.watchedAt).toLocaleDateString();
        html += '<div class="history-item focusable" data-action="open" data-kind="' + esc(h.kind) + '" data-id="' + h.id + '" data-pos="' + (h.positionSeconds || 0) + '" tabindex="0">' +
          (h.icon ? '<img src="' + esc(h.icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">' :
            '<div class="history-thumb poster-fallback"><span>' + esc((h.name || '?').charAt(0).toUpperCase()) + '</span></div>') +
          '<div class="history-info"><div class="history-name">' + esc(h.name) + '</div>' +
          '<div class="history-meta">' + esc(when) +
          (h.positionSeconds ? ' · ' + esc(fmtDuration(h.positionSeconds / 60)) : '') + '</div></div></div>';
      });
      html += '</div>';
    }
    html += '</div>';
    sec.innerHTML = html;
    var first = sec.querySelector('.focusable');
    if (first) Nav.focus(first);
  }

  // ------------------------------------------------------------------
  // Exporta Screens
  // ------------------------------------------------------------------
  var Screens = {
    home: renderHome,
    channels: renderChannels,
    movies: function () { renderVod('movie'); },
    series: function () { renderVod('series'); },
    detail: renderDetail,
    epg: renderEpg,
    player: PlayerScreen,
    mylist: renderMylist,
    search: renderSearch,
    history: renderHistory,
    // Abertura de detalhe a partir de outras telas (ex.: Continuar
    // assistindo retoma uma série no detalhe).
    openDetail: openDetail,
    openByKind: openByKind,
    // Utilitários para o App do construtor A:
    deactivateNav: function () { Nav.deactivate(); },
    deactivatePlayer: function () { PlayerScreen.deactivate(); }
  };

  // Fusão, não substituição: screens-core.js já registrou
  // splash/connect/code/xtream em window.Screens.
  global.Screens = global.Screens || {};
  Object.keys(Screens).forEach(function (k) { global.Screens[k] = Screens[k]; });
})(typeof window !== 'undefined' ? window : this);
