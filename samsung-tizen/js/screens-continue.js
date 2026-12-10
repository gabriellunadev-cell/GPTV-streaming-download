/* GPTV Streaming — Samsung Tizen v0.1.0
 * Screens (continue + channel detail): Continuar assistindo e
 * Detalhe do canal.
 *
 * Espelha o modelo Android:
 *   - ContinueScreen.kt: tela própria de "Continuar assistindo", com
 *     filtros (Todos/Filmes/Séries), linhas com pôster, título, tipo,
 *     barra de progresso e "% assistido · X min restantes", e retomada
 *     na posição salva. Filtro "Episódios" do Android não existe aqui:
 *     o histórico Samsung guarda a posição por filme/série, não por
 *     episódio (ver js/channels.js).
 *   - Detalhe do canal: sinopse, gênero, duração e progresso do
 *     programa atual vindos do EPG do painel; avaliação só aparece se
 *     o painel fornecer (o EPG Xtream não fornece — por isso não há
 *     avaliação inventada aqui). Gênero = nome da categoria do canal.
 *
 * Navegação por controle remoto: usa o Focus global (setas/OK/Voltar);
 * os cliques são ligados diretamente a cada elemento.
 *
 * Chaves i18n usadas aqui (i18n/*.json):
 *   continue.title, continue.filterAll, continue.filterMovies,
 *   continue.filterSeries, continue.emptyTitle, continue.emptyBody,
 *   continue.movie, continue.series, continue.watched,
 *   continue.stoppedAt, continue.remove,
 *   channeldetail.title, channeldetail.watch, channeldetail.synopsis,
 *   channeldetail.genre, channeldetail.duration,
 *   detail.addFavorite, detail.removeFavorite, epg.now, epg.next,
 *   epg.noProgram, player.liveBadge, common.back, common.loading
 */
(function (global) {
  'use strict';

  function t(key, fallback, params) {
    var v = null;
    try {
      if (global.I18n && typeof global.I18n.t === 'function') v = global.I18n.t(key, params);
    } catch (e) {}
    if (!v || v === key) {
      if (fallback === undefined) return key;
      if (params) {
        fallback = fallback.replace(/\{(\w+)\}/g, function (_, k) {
          return params[k] !== undefined ? String(params[k]) : '{' + k + '}';
        });
      }
      return fallback;
    }
    return v;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function $(id) { return document.getElementById(id); }

  /** Devolve a <section> da tela, criando-a dentro de #app se faltar
   *  (mesmo padrão de js/screens-payment.js). */
  function section(id) {
    var node = $('screen-' + id);
    if (node) return node;
    node = document.createElement('section');
    node.id = 'screen-' + id;
    node.className = 'screen';
    var app = $('app') || document.body;
    app.appendChild(node);
    return node;
  }

  function show(screenId, params) {
    if (global.App && typeof global.App.show === 'function') global.App.show(screenId, params);
  }

  function goBack() {
    if (global.App && typeof global.App.goBack === 'function') global.App.goBack();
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

  /** Credenciais Xtream do perfil salvo (o perfil é a fonte real;
   *  a chave legada 'xtream' fica como fallback). */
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

  function fmtClock(ts) {
    if (!ts) return '';
    var d = new Date(ts);
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  /** "1h 20min" / "45min" a partir de minutos ou de "H:MM[:SS]". */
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

  /** "12:34" a partir de segundos. */
  function fmtPosition(seconds) {
    var s = Math.max(0, Math.floor(seconds || 0));
    var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return h > 0 ? h + ':' + pad(m) + ':' + pad(sec) : pad(m) + ':' + pad(sec);
  }

  /** Duração em segundos a partir do campo do painel ("H:MM[:SS]" ou
   *  minutos). Segue a mesma leitura de fmtDuration em screens-guide. */
  function durationSeconds(value) {
    if (value === null || value === undefined || value === '') return 0;
    if (typeof value === 'string' && value.indexOf(':') >= 0) {
      var parts = value.split(':').map(function (x) { return parseInt(x, 10) || 0; });
      if (parts.length >= 3) return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
      return (parts[0] || 0) * 3600 + (parts[1] || 0) * 60;
    }
    var mins = parseInt(value, 10) || 0;
    return mins * 60;
  }

  var State = { filter: '' }; // '' | 'vod' | 'series'

  /* ------------------------------------------------------------------
   * Screens.continue — Continuar assistindo (tela própria)
   * ------------------------------------------------------------------ */
  function renderContinue() {
    var sec = section('continue');
    if (!sec) return;

    var all = [];
    try { all = global.Channels ? global.Channels.continueWatching() : []; } catch (e) {}
    var list = all.filter(function (h) {
      if (State.filter === 'vod') return h.kind === 'vod';
      if (State.filter === 'series') return h.kind === 'series';
      return true;
    });

    var html = '<div class="continue">' +
      '<div class="screen-header"><h1>' + esc(t('continue.title', 'Continuar assistindo')) + '</h1>' +
      '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
      '<div class="chips">' +
      chip('', t('continue.filterAll', 'Todos')) +
      chip('vod', t('continue.filterMovies', 'Filmes')) +
      chip('series', t('continue.filterSeries', 'Séries')) +
      '</div>';

    function chip(value, label) {
      return '<button class="chip focusable' + (State.filter === value ? ' active' : '') +
        '" data-action="filter" data-filter="' + esc(value) + '">' + esc(label) + '</button>';
    }

    if (!list.length) {
      html += '<div class="empty-state"><p>' + esc(t('continue.emptyTitle', 'Nada pela metade')) + '</p>' +
        '<p class="small muted">' + esc(t('continue.emptyBody',
          'Filmes e episódios que você começar a assistir aparecem aqui, com a posição salva.')) + '</p></div>';
    } else {
      html += '<div class="scroll-area"><div class="list">';
      list.forEach(function (h) {
        var prog = progressOf(h);
        var typeLabel = h.kind === 'vod'
          ? t('continue.movie', 'Filme') : t('continue.series', 'Série');
        var sub = typeLabel + ' · ' + progressText(h, prog);
        html += '<div class="list-item focusable" data-action="resume" data-kind="' + esc(h.kind) +
          '" data-id="' + h.id + '" data-pos="' + (h.positionSeconds || 0) + '" tabindex="0">' +
          (h.icon
            ? '<img class="avatar" src="' + esc(h.icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">'
            : '<div class="avatar">' + esc((h.name || '?').charAt(0).toUpperCase()) + '</div>') +
          '<div class="meta"><div class="name">' + esc(h.name) + '</div>' +
          '<div class="sub">' + esc(sub) + '</div>' +
          (prog.fraction !== null
            ? '<div class="progress-bar"><i style="width:' + Math.round(prog.fraction * 100) + '%"></i></div>'
            : '') +
          '</div>' +
          '<button class="action focusable" data-action="remove" data-kind="' + esc(h.kind) +
          '" data-id="' + h.id + '">' + esc(t('continue.remove', 'Remover')) + '</button></div>';
      });
      html += '</div></div>';
    }

    html += '</div>';
    sec.innerHTML = html;

    sec.querySelectorAll('[data-action]').forEach(function (node) {
      node.addEventListener('click', function (ev) {
        var action = node.getAttribute('data-action');
        if (action === 'back') { goBack(); return; }
        if (action === 'filter') {
          State.filter = node.getAttribute('data-filter') || '';
          renderContinue();
          return;
        }
        if (action === 'remove') {
          ev.stopPropagation();
          if (global.Channels && typeof global.Channels.removeFromHistory === 'function') {
            global.Channels.removeFromHistory(
              node.getAttribute('data-kind'), parseInt(node.getAttribute('data-id'), 10));
          }
          renderContinue();
          return;
        }
        if (action === 'resume') { resume(node); }
      });
    });
  }

  /** Fração assistida e minutos restantes, quando a duração é conhecida
   *  (filme: duração do catálogo; série: duração do episódio). Sem
   *  duração conhecida, devolve fraction null — sem inventar número. */
  function progressOf(entry) {
    var out = { fraction: null, remainingMin: null };
    try {
      var catalog = global.Channels ? global.Channels.catalog : null;
      if (!catalog) return out;
      var durSec = 0;
      if (entry.kind === 'vod') {
        catalog.vodStreams.forEach(function (v) {
          if (v.id === entry.id) durSec = durationSeconds(v.duration);
        });
      } else if (entry.kind === 'series') {
        catalog.series.forEach(function (s) {
          if (s.id === entry.id) durSec = durationSeconds(s.episodeRunTime);
        });
      }
      var pos = entry.positionSeconds || 0;
      if (durSec > 0 && pos > 0 && pos < durSec) {
        out.fraction = Math.min(1, Math.max(0, pos / durSec));
        out.remainingMin = Math.max(0, Math.round((durSec - pos) / 60));
      }
    } catch (e) {}
    return out;
  }

  function progressText(entry, prog) {
    if (prog.fraction !== null) {
      return t('continue.watched', '{pct}% assistido · {min} min restantes',
        { pct: Math.round(prog.fraction * 100), min: prog.remainingMin });
    }
    return t('continue.stoppedAt', 'Parou aos {time}',
      { time: fmtPosition(entry.positionSeconds || 0) });
  }

  function resume(node) {
    var kind = node.getAttribute('data-kind');
    var id = parseInt(node.getAttribute('data-id'), 10);
    var pos = parseInt(node.getAttribute('data-pos'), 10) || 0;
    var catalog = global.Channels ? global.Channels.catalog : null;
    if (!catalog) return;
    if (kind === 'vod') {
      var movie = null;
      catalog.vodStreams.forEach(function (v) { if (v.id === id) movie = v; });
      if (movie && global.Screens && global.Screens.player &&
          typeof global.Screens.player.playVod === 'function') {
        global.Screens.player.playVod(movie, pos);
      }
    } else if (kind === 'series') {
      var serie = null;
      catalog.series.forEach(function (s) { if (s.id === id) serie = s; });
      if (serie && global.Screens && typeof global.Screens.openDetail === 'function') {
        global.Screens.openDetail('series', serie);
      }
    }
  }

  /* ------------------------------------------------------------------
   * Screens.channeldetail — Detalhe do canal (params: { id })
   * ------------------------------------------------------------------ */
  function renderChannelDetail(params) {
    var sec = section('channeldetail');
    if (!sec) return;
    var id = params && params.id !== undefined ? parseInt(params.id, 10) : NaN;
    var ch = null;
    try { ch = global.Channels ? global.Channels.channelById(id) : null; } catch (e) {}
    if (!ch) {
      sec.innerHTML = '<div class="channel-detail">' +
        '<div class="screen-header"><h1>' + esc(t('channeldetail.title', 'Detalhes do canal')) + '</h1>' +
        '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
        '<p class="empty">' + esc(t('epg.noProgram', 'Sem programação informada')) + '</p></div>';
      bindDetailActions(sec, null);
      return;
    }

    var genre = '';
    try {
      var cats = global.Channels ? global.Channels.liveCategories() : [];
      cats.forEach(function (c) { if (String(c.id) === String(ch.categoryId)) genre = c.name || ''; });
    } catch (e) {}
    var isFav = false;
    try { isFav = global.Channels ? global.Channels.isFavorite('live', ch.id) : false; } catch (e) {}

    sec.innerHTML = '<div class="channel-detail">' +
      '<div class="screen-header"><h1>' + esc(ch.name || '') + '</h1>' +
      '<button class="btn ghost focusable" data-action="back">← ' + esc(t('common.back', 'Voltar')) + '</button></div>' +
      '<div class="detail-header">' +
        (ch.icon
          ? '<img class="detail-poster" src="' + esc(ch.icon) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">'
          : '<div class="detail-poster poster-fallback"><span>' + esc((ch.name || '?').charAt(0).toUpperCase()) + '</span></div>') +
        '<div class="detail-info">' +
          '<div class="detail-meta"><span class="badge live">' + esc(t('player.liveBadge', 'AO VIVO')) + '</span>' +
          (genre ? '<span>' + esc(t('channeldetail.genre', 'Gênero')) + ': ' + esc(genre) + '</span>' : '') +
          '</div>' +
          '<div id="channeldetail-epg"><p>' + esc(t('common.loading', 'Carregando…')) + '</p></div>' +
          '<div class="detail-actions">' +
            '<button class="btn primary focusable" data-action="watch" data-autofocus>' + esc(t('channeldetail.watch', 'Assistir')) + '</button>' +
            '<button class="btn focusable" data-action="toggle-fav">' +
              esc(isFav ? t('detail.removeFavorite', 'Remover dos favoritos')
                        : t('detail.addFavorite', 'Adicionar aos favoritos')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div></div>';

    bindDetailActions(sec, ch);
    fillChannelEpg(ch);
  }

  function bindDetailActions(sec, ch) {
    sec.querySelectorAll('[data-action]').forEach(function (node) {
      node.addEventListener('click', function () {
        var action = node.getAttribute('data-action');
        if (action === 'back') { goBack(); return; }
        if (!ch) return;
        if (action === 'watch') {
          if (global.Screens && global.Screens.player &&
              typeof global.Screens.player.playLive === 'function') {
            global.Screens.player.playLive(ch);
          }
          return;
        }
        if (action === 'toggle-fav') {
          if (global.Channels && typeof global.Channels.toggleFavorite === 'function') {
            var isFav = global.Channels.toggleFavorite('live', ch);
            node.textContent = isFav
              ? t('detail.removeFavorite', 'Remover dos favoritos')
              : t('detail.addFavorite', 'Adicionar aos favoritos');
          }
        }
      });
    });
  }

  /** Programa atual/próximo do EPG: sinopse (descrição), duração
   *  (início–fim) e progresso. Sem EPG, mostra "Sem programação
   *  informada" — sem inventar sinopse, gênero ou avaliação. */
  function fillChannelEpg(ch) {
    var box = $('channeldetail-epg');
    if (!box) return;
    var c = creds();
    if (!c || !global.Epg || typeof global.Epg.nowNext !== 'function') {
      box.innerHTML = '<p class="empty">' + esc(t('epg.noProgram', 'Sem programação informada')) + '</p>';
      return;
    }
    global.Epg.nowNext(c, ch).then(function (nn) {
      if (box.isConnected === false) return;
      if (!nn.now && !nn.next) {
        box.innerHTML = '<p class="empty">' + esc(t('epg.noProgram', 'Sem programação informada')) + '</p>';
        return;
      }
      var html = '';
      if (nn.now) {
        var durMin = (nn.now.stopTs && nn.now.startTs)
          ? Math.max(0, Math.round((nn.now.stopTs - nn.now.startTs) / 60000)) : 0;
        html += '<div class="detail-meta"><span>' + esc(t('epg.now', 'Agora')) + ': ' +
          esc(fmtClock(nn.now.startTs)) + ' – ' + esc(fmtClock(nn.now.stopTs)) + '</span>' +
          (durMin ? '<span>' + esc(t('channeldetail.duration', 'Duração')) + ': ' +
            esc(fmtDuration(durMin)) + '</span>' : '') + '</div>' +
          '<p><strong>' + esc(nn.now.title) + '</strong></p>' +
          '<div class="progress-bar"><i style="width:' +
            Math.round((nn.now.progress || 0) * 100) + '%"></i></div>' +
          (nn.now.description
            ? '<p class="detail-plot"><strong>' + esc(t('channeldetail.synopsis', 'Sinopse')) + ':</strong> ' +
              esc(nn.now.description) + '</p>'
            : '');
      }
      if (nn.next) {
        html += '<p><strong>' + esc(t('epg.next', 'A seguir')) + ':</strong> ' + esc(nn.next.title) +
          ' · ' + esc(fmtClock(nn.next.startTs)) + '</p>';
      }
      box.innerHTML = html;
    }).catch(function () {
      box.innerHTML = '<p class="empty">' + esc(t('epg.noProgram', 'Sem programação informada')) + '</p>';
    });
  }

  global.Screens = global.Screens || {};
  global.Screens.continue = renderContinue;
  global.Screens.channeldetail = renderChannelDetail;
})(typeof window !== 'undefined' ? window : this);
