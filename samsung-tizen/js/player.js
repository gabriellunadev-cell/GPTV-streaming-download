/**
 * samsung-tizen/js/player.js — Player (AVPlay + fallback HTML5)
 * ============================================================
 * AVPlay vs Media3 (Android) — diferenças que este módulo abstrai:
 *
 *   - Instância única: aqui também há UMA instância (webapis.avplay);
 *     não se cria um player por tela.
 *   - AVPlay não tem "track groups" como o Media3: qualidade é
 *     escolhida via setStreamingProperty('ADAPTIVE_INFO' /
 *     'SET_MODE_4K' etc.) ou, no HLS, via BITRATES; o fallback
 *     HTML5 usa a URL direta (sem troca de trilha).
 *   - AVPlay não expõe buffer em segundos de forma direta: usamos
 *     getBufferingProgress() + eventos onbufferingstart/complete;
 *     o escalonamento de buffer é feito via 'BUFFER_SIZE' quando
 *     suportado e via heurística de rebuffer no fallback.
 *   - AVPlay não tem watchdog nativo: o watchdog de 20 s é nosso
 *     (timer próprio) e vira ERROR com retry, nunca spinner eterno.
 *   - Legendas externas: AVPlay aceita setExternalSubtitlePath();
 *     o fallback HTML5 usa <track> quando houver URL de legenda.
 *   - Áudio: AVPlay getTotalTrackInfo() lista trilhas; no fallback
 *     HTML5 usamos video.audioTracks quando disponível.
 *   - seek em LIVE: AVPlay permite seek apenas com timeshift; em
 *     live comum o seek é ignorado com segurança.
 *
 * Comportamento (igual ao Android):
 *   - Reconexão automática até 4 tentativas, atraso 1,2 s × tentativa.
 *   - Watchdog de 20 s: URL morta vira ERROR com retry.
 *   - Fallback de container (ao vivo): se .m3u8 falhar, tenta .ts
 *     uma vez antes de falhar.
 *   - Buffer AUTO 20/60 s com escalonamento +50% após 2 rebuffers
 *     em 60 s.
 *   - Eventos via Player.on(event, cb): 'statechange', 'buffering',
 *     'error', 'ended', 'timeupdate', 'qualitychange'.
 *
 * Dependências: webapis.avplay (Tizen), elemento <video id="html5-player">
 * no DOM (construtor A) para o fallback, I18n para mensagens.
 *
 * Chaves i18n usadas neste arquivo:
 *   player.loading, player.buffering, player.error, player.errorRetry,
 *   player.errorDead, player.errorNetwork, player.errorFormat,
 *   player.reconnecting, player.live, player.noSignal
 */

(function (global) {
  'use strict';

  var MAX_RETRIES = 4;
  var RETRY_BASE_MS = 1200;      // 1,2 s × tentativa
  var WATCHDOG_MS = 20000;       // 20 s sem primeiro frame = ERROR
  var BUFFER_BASE_S = 20;        // buffer inicial (AUTO)
  var BUFFER_MAX_S = 60;
  var REBUFFER_WINDOW_MS = 60000;
  var REBUFFER_THRESHOLD = 2;    // 2 rebuffers em 60 s -> +50% buffer

  var PHASES = {
    IDLE: 'IDLE', LOADING: 'LOADING', BUFFERING: 'BUFFERING',
    PLAYING: 'PLAYING', PAUSED: 'PAUSED', ERROR: 'ERROR', RECONNECTING: 'RECONNECTING'
  };

  function t(key, fallback) {
    try {
      if (global.I18n && typeof global.I18n.t === 'function') {
        return global.I18n.t(key) || fallback;
      }
    } catch (e) {}
    return fallback;
  }

  function hasAvPlay() {
    try {
      return !!(global.webapis && global.webapis.avplay);
    } catch (e) { return false; }
  }

  function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }

  // ------------------------------------------------------------------
  // Player
  // ------------------------------------------------------------------
  var Player = {

    PHASES: PHASES,
    state: PHASES.IDLE,
    backend: hasAvPlay() ? 'avplay' : 'html5',

    // Sessão atual
    current: null,       // { url, type, startPosition, title, channel, ext }
    quality: 'AUTO',     // AUTO | 2160 | 1080 | 720 | 480
    aspect: 'FIT',       // FIT | FILL | ZOOM
    audioTrackIndex: -1,
    subtitleTrackIndex: -1,

    // Internos
    _avplay: null,
    _video: null,        // elemento <video> do fallback
    _listeners: {},
    _retryCount: 0,
    _retryTimer: null,
    _watchdogTimer: null,
    _rebufferTimes: [],
    _bufferSeconds: BUFFER_BASE_S,
    _containerFallbackTried: false,
    _destroyed: false,

    // ---- Eventos ----------------------------------------------------
    on: function (event, cb) {
      if (!this._listeners[event]) this._listeners[event] = [];
      this._listeners[event].push(cb);
      return this;
    },

    off: function (event, cb) {
      if (!this._listeners[event]) return this;
      if (!cb) { this._listeners[event] = []; return this; }
      this._listeners[event] = this._listeners[event].filter(function (f) { return f !== cb; });
      return this;
    },

    _emit: function (event, data) {
      var list = this._listeners[event] || [];
      for (var i = 0; i < list.length; i++) {
        try { list[i](data); } catch (e) { /* listener não pode quebrar o player */ }
      }
    },

    _setState: function (phase, extra) {
      if (this.state === phase && !extra) return;
      this.state = phase;
      this._emit('statechange', { state: phase, extra: extra || null });
      if (typeof this.onstatechange === 'function') {
        try { this.onstatechange(phase, extra); } catch (e) {}
      }
    },

    _emitError: function (code, message) {
      var err = { code: code, message: message || '', friendly: this.friendlyError(code) };
      this._emit('error', err);
      if (typeof this.onerror === 'function') {
        try { this.onerror(err); } catch (e) {}
      }
      return err;
    },

    /** Mensagem amigável em pt-BR para cada código de erro. */
    friendlyError: function (code) {
      switch (code) {
        case 'NETWORK': return t('player.errorNetwork', 'Sem conexão. Verifique a internet da TV.');
        case 'DEAD_URL': return t('player.errorDead', 'Este canal está fora do ar no momento.');
        case 'FORMAT': return t('player.errorFormat', 'Formato de vídeo não suportado pela TV.');
        default: return t('player.error', 'Não foi possível reproduzir este conteúdo.');
      }
    },

    // ---- Ciclo de vida ----------------------------------------------
    /**
     * Reproduz uma mídia.
     * @param {Object} p
     * @param {string} p.url
     * @param {'live'|'vod'} p.type
     * @param {number} [p.startPosition] segundos (VOD)
     * @param {string} [p.title]
     * @param {Object} [p.channel] canal ao vivo (para fallback .ts)
     * @param {Function} [p.urlBuilder] (ext) => url — usado pelo
     *        fallback de container .m3u8 -> .ts (ao vivo)
     */
    play: function (p) {
      p = p || {};
      if (!p.url) {
        this._setState(PHASES.ERROR);
        this._emitError('DEAD_URL');
        return;
      }
      this.stop({ silent: true });
      this._destroyed = false;
      this.current = {
        url: p.url, type: p.type || 'vod',
        startPosition: p.startPosition || 0,
        title: p.title || '', channel: p.channel || null,
        urlBuilder: typeof p.urlBuilder === 'function' ? p.urlBuilder : null,
        ext: (p.url.match(/\.([a-z0-9]+)(\?|$)/i) || [])[1] || ''
      };
      this._retryCount = 0;
      this._containerFallbackTried = false;
      this._rebufferTimes = [];
      this._bufferSeconds = BUFFER_BASE_S;
      this._open(this.current.url);
    },

    _open: function (url) {
      this._clearWatchdog();
      this._setState(PHASES.LOADING);
      this._startWatchdog();
      if (this.backend === 'avplay') this._openAvPlay(url);
      else this._openHtml5(url);
    },

    _startWatchdog: function () {
      var self = this;
      this._clearWatchdog();
      this._watchdogTimer = setTimeout(function () {
        // 20 s sem sair de LOADING/BUFFERING: URL morta.
        if (self.state === PHASES.LOADING || self.state === PHASES.BUFFERING) {
          self._handleFatal('DEAD_URL');
        }
      }, WATCHDOG_MS);
    },

    _clearWatchdog: function () {
      if (this._watchdogTimer) { clearTimeout(this._watchdogTimer); this._watchdogTimer = null; }
    },

    _clearRetryTimer: function () {
      if (this._retryTimer) { clearTimeout(this._retryTimer); this._retryTimer = null; }
    },

    // ---- AVPlay ------------------------------------------------------
    _openAvPlay: function (url) {
      var self = this;
      try {
        var avplay = global.webapis.avplay;
        this._avplay = avplay;
        avplay.open(url);
        avplay.setListener({
          onbufferingstart: function () {
            self._setState(PHASES.BUFFERING);
            self._noteRebuffer();
            self._emit('buffering', { buffering: true });
            if (typeof self.onbuffering === 'function') {
              try { self.onbuffering(true); } catch (e) {}
            }
          },
          onbufferingprogress: function (percent) {
            self._emit('buffering', { buffering: true, percent: percent });
          },
          onbufferingcomplete: function () {
            self._emit('buffering', { buffering: false });
            if (typeof self.onbuffering === 'function') {
              try { self.onbuffering(false); } catch (e) {}
            }
            if (self.state === PHASES.BUFFERING || self.state === PHASES.LOADING) {
              self._clearWatchdog();
              self._setState(PHASES.PLAYING);
            }
          },
          oncurrentplaytime: function (ms) {
            self._emit('timeupdate', { positionSeconds: Math.floor(ms / 1000) });
          },
          onevent: function (eventType, eventData) {
            // Eventos genéricos: fim de stream, erro de rede etc.
            if (eventType === 'PLAYER_MSG_RESOLUTION_CHANGED' ||
                eventType === 'PLAYER_MSG_BITRATE_CHANGE') {
              self._emit('qualitychange', { eventType: eventType, data: eventData });
            }
          },
          onerror: function (eventType) {
            self._onAvPlayError(eventType);
          },
          onstreamcompleted: function () {
            self._emit('ended', {});
            if (self.current && self.current.type === 'live') {
              self._handleFatal('DEAD_URL');
            } else {
              self._setState(PHASES.IDLE);
            }
          },
          onsubtitlechange: function () {},
          ondrmsession: function () {}
        });
        // Buffer AUTO 20/60 s (quando suportado pelo firmware).
        try { avplay.setStreamingProperty('BUFFER_SIZE', String(this._bufferSeconds)); } catch (e) {}
        try { avplay.setDisplayRect(0, 0, 1920, 1080); } catch (e) {}
        this._applyAspectAvPlay();
        this._applyQualityAvPlay();
        if (this.current.startPosition > 0 && this.current.type === 'vod') {
          try { avplay.seekTo(this.current.startPosition * 1000, function () {}); } catch (e) {}
        }
        avplay.prepareAsync(function () {
          avplay.play();
          self._clearWatchdog();
          self._setState(PHASES.PLAYING);
        }, function () {
          self._onAvPlayError('PLAYER_ERROR_CONNECTION_FAILED');
        });
      } catch (e) {
        this._onAvPlayError('PLAYER_ERROR_UNKNOWN');
      }
    },

    _onAvPlayError: function (eventType) {
      var code = 'NETWORK';
      var s = String(eventType || '');
      if (/NOT_SUPPORTED|UNSUPPORTED|FORMAT/i.test(s)) code = 'FORMAT';
      else if (/CONNECTION|NETWORK|TIMEOUT/i.test(s)) code = 'NETWORK';
      else if (/PLAYER_ERROR_NONE|UNKNOWN/i.test(s)) code = 'DEAD_URL';
      this._handleError(code);
    },

    _applyAspectAvPlay: function () {
      if (!this._avplay) return;
      try {
        // AVPlay: SET_DISPLAY_MODE — 0: letterbox(FIT), 1: fullscreen(FILL), 2: crop(ZOOM)
        var mode = this.aspect === 'FILL' ? 1 : this.aspect === 'ZOOM' ? 2 : 0;
        this._avplay.setDisplayMethod(mode);
      } catch (e) {}
    },

    _applyQualityAvPlay: function () {
      if (!this._avplay) return;
      try {
        if (this.quality === 'AUTO') {
          this._avplay.setStreamingProperty('ADAPTIVE_INFO', 'AUTO');
        } else {
          var h = parseInt(this.quality, 10);
          // Limita o bitrate adaptativo pela altura pedida.
          this._avplay.setStreamingProperty('ADAPTIVE_INFO',
            'BITRATES=' + this._bitrateCapForHeight(h));
        }
      } catch (e) { /* firmware sem suporte: ignora */ }
    },

    _bitrateCapForHeight: function (h) {
      if (h >= 2160) return '20000000';
      if (h >= 1080) return '8000000';
      if (h >= 720) return '4500000';
      return '2000000';
    },

    // ---- Fallback HTML5 ----------------------------------------------
    _videoEl: function () {
      if (this._video) return this._video;
      var el = null;
      try { el = document.getElementById('html5-player'); } catch (e) {}
      if (!el) {
        el = document.createElement('video');
        el.id = 'html5-player';
        el.setAttribute('playsinline', '');
        try { document.body.appendChild(el); } catch (e) {}
      }
      this._video = el;
      return el;
    },

    _openHtml5: function (url) {
      var self = this;
      var video = this._videoEl();
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch (e) {}

      video.onwaiting = function () {
        self._setState(PHASES.BUFFERING);
        self._noteRebuffer();
        self._emit('buffering', { buffering: true });
      };
      video.onplaying = function () {
        self._clearWatchdog();
        self._emit('buffering', { buffering: false });
        self._setState(PHASES.PLAYING);
      };
      video.onpause = function () {
        if (self.state === PHASES.PLAYING) self._setState(PHASES.PAUSED);
      };
      video.ontimeupdate = function () {
        self._emit('timeupdate', { positionSeconds: Math.floor(video.currentTime || 0) });
      };
      video.onended = function () {
        self._emit('ended', {});
        self._setState(PHASES.IDLE);
      };
      video.onerror = function () {
        self._handleError('NETWORK');
      };

      video.src = url;
      if (this.current.startPosition > 0 && this.current.type === 'vod') {
        video.addEventListener('loadedmetadata', function onMeta() {
          video.removeEventListener('loadedmetadata', onMeta);
          try { video.currentTime = self.current.startPosition; } catch (e) {}
        });
      }
      var p = video.play();
      if (p && typeof p.catch === 'function') {
        p.catch(function () { self._handleError('NETWORK'); });
      }
    },

    // ---- Erro / reconexão / fallback de container --------------------
    _handleError: function (code) {
      // 1) Fallback de container (ao vivo): .m3u8 -> .ts, uma vez.
      if (this.current && this.current.type === 'live' &&
          !this._containerFallbackTried && this.current.urlBuilder) {
        var ext = (this.current.ext || '').toLowerCase();
        if (ext === 'm3u8') {
          this._containerFallbackTried = true;
          var tsUrl = this.current.urlBuilder('ts');
          if (tsUrl && tsUrl !== this.current.url) {
            this.current.url = tsUrl;
            this.current.ext = 'ts';
            this._open(tsUrl);
            return;
          }
        }
      }
      // 2) Reconexão até 4 tentativas (1,2 s × tentativa).
      if (this._retryCount < MAX_RETRIES) {
        this._retryCount++;
        var delay = RETRY_BASE_MS * this._retryCount;
        this._setState(PHASES.RECONNECTING, {
          attempt: this._retryCount, max: MAX_RETRIES,
          message: t('player.reconnecting', 'Reconectando…')
        });
        var self = this;
        this._clearRetryTimer();
        this._retryTimer = setTimeout(function () {
          if (self._destroyed) return;
          self._open(self.current.url);
        }, delay);
        return;
      }
      // 3) Sem mais tentativas: ERROR definitivo.
      this._handleFatal(code);
    },

    _handleFatal: function (code) {
      this._clearWatchdog();
      this._clearRetryTimer();
      this._teardownBackend();
      this._setState(PHASES.ERROR, { code: code });
      this._emitError(code);
    },

    /** Registra um rebuffer e escala o buffer +50% após 2 em 60 s. */
    _noteRebuffer: function () {
      var nowMs = Date.now();
      this._rebufferTimes = this._rebufferTimes.filter(function (ts) {
        return nowMs - ts < REBUFFER_WINDOW_MS;
      });
      this._rebufferTimes.push(nowMs);
      if (this._rebufferTimes.length >= REBUFFER_THRESHOLD) {
        this._rebufferTimes = [];
        var next = Math.min(BUFFER_MAX_S, Math.round(this._bufferSeconds * 1.5));
        if (next !== this._bufferSeconds) {
          this._bufferSeconds = next;
          try {
            if (this.backend === 'avplay' && this._avplay) {
              this._avplay.setStreamingProperty('BUFFER_SIZE', String(next));
            }
          } catch (e) {}
        }
      }
    },

    // ---- Controles ----------------------------------------------------
    pause: function () {
      if (this.state !== PHASES.PLAYING && this.state !== PHASES.BUFFERING) return;
      try {
        if (this.backend === 'avplay' && this._avplay) this._avplay.pause();
        else if (this._video) this._video.pause();
      } catch (e) {}
      this._setState(PHASES.PAUSED);
    },

    resume: function () {
      if (this.state !== PHASES.PAUSED && this.state !== PHASES.BUFFERING) return;
      try {
        if (this.backend === 'avplay' && this._avplay) this._avplay.play();
        else if (this._video) { var p = this._video.play(); if (p && p.catch) p.catch(function () {}); }
      } catch (e) {}
      this._setState(PHASES.PLAYING);
    },

    togglePlayPause: function () {
      if (this.state === PHASES.PLAYING) this.pause();
      else this.resume();
    },

    stop: function (opts) {
      opts = opts || {};
      this._destroyed = true;
      this._clearWatchdog();
      this._clearRetryTimer();
      this._teardownBackend();
      this.current = null;
      if (!opts.silent) this._setState(PHASES.IDLE);
    },

    _teardownBackend: function () {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          try { this._avplay.stop(); } catch (e) {}
          try { this._avplay.close(); } catch (e) {}
          this._avplay = null;
        } else if (this._video) {
          try { this._video.pause(); } catch (e) {}
          try { this._video.removeAttribute('src'); this._video.load(); } catch (e) {}
        }
      } catch (e) {}
    },

    seekTo: function (seconds) {
      if (!this.current || this.current.type === 'live') return; // live: sem seek
      seconds = Math.max(0, seconds | 0);
      try {
        if (this.backend === 'avplay' && this._avplay) {
          this._avplay.seekTo(seconds * 1000, function () {});
        } else if (this._video) {
          this._video.currentTime = seconds;
        }
      } catch (e) {}
    },

    seekBy: function (deltaSeconds) {
      var pos = this.getPosition();
      this.seekTo(pos + deltaSeconds);
    },

    setQuality: function (q) {
      var allowed = ['AUTO', '2160', '1080', '720', '480'];
      if (allowed.indexOf(q) < 0) return;
      this.quality = q;
      if (this.backend === 'avplay') this._applyQualityAvPlay();
      this._emit('qualitychange', { quality: q });
    },

    setAspect: function (mode) {
      var allowed = ['FIT', 'FILL', 'ZOOM'];
      if (allowed.indexOf(mode) < 0) return;
      this.aspect = mode;
      if (this.backend === 'avplay') this._applyAspectAvPlay();
      else if (this._video) {
        this._video.style.objectFit =
          mode === 'FILL' ? 'fill' : mode === 'ZOOM' ? 'cover' : 'contain';
      }
    },

    cycleAspect: function () {
      var order = ['FIT', 'FILL', 'ZOOM'];
      var next = order[(order.indexOf(this.aspect) + 1) % order.length];
      this.setAspect(next);
      return next;
    },

    // ---- Trilhas ------------------------------------------------------
    getAudioTracks: function () {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          var info = this._avplay.getTotalTrackInfo() || [];
          return info.filter(function (tr) { return tr.type === 'AUDIO'; })
            .map(function (tr, i) {
              return { index: i, language: tr.extra_info || '', description: tr.extra_info || '' };
            });
        }
        if (this._video && this._video.audioTracks) {
          var out = [];
          for (var i = 0; i < this._video.audioTracks.length; i++) {
            var at = this._video.audioTracks[i];
            out.push({ index: i, language: at.language || '', description: at.label || '' });
          }
          return out;
        }
      } catch (e) {}
      return [];
    },

    setAudioTrack: function (index) {
      this.audioTrackIndex = index;
      try {
        if (this.backend === 'avplay' && this._avplay) {
          var info = this._avplay.getTotalTrackInfo() || [];
          var audio = info.filter(function (tr) { return tr.type === 'AUDIO'; });
          if (audio[index]) this._avplay.setSelectTrack('AUDIO', audio[index].index);
        } else if (this._video && this._video.audioTracks) {
          for (var i = 0; i < this._video.audioTracks.length; i++) {
            this._video.audioTracks[i].enabled = (i === index);
          }
        }
      } catch (e) {}
    },

    getSubtitleTracks: function () {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          var info = this._avplay.getTotalTrackInfo() || [];
          return info.filter(function (tr) { return tr.type === 'TEXT'; })
            .map(function (tr, i) {
              return { index: i, language: tr.extra_info || '', description: tr.extra_info || '' };
            });
        }
        if (this._video && this._video.textTracks) {
          var out = [];
          for (var i = 0; i < this._video.textTracks.length; i++) {
            var tt = this._video.textTracks[i];
            out.push({ index: i, language: tt.language || '', description: tt.label || '' });
          }
          return out;
        }
      } catch (e) {}
      return [];
    },

    setSubtitleTrack: function (index) {
      this.subtitleTrackIndex = index;
      try {
        if (this.backend === 'avplay' && this._avplay) {
          if (index < 0) {
            this._avplay.setSelectTrack('TEXT', -1);
          } else {
            var info = this._avplay.getTotalTrackInfo() || [];
            var subs = info.filter(function (tr) { return tr.type === 'TEXT'; });
            if (subs[index]) this._avplay.setSelectTrack('TEXT', subs[index].index);
          }
        } else if (this._video && this._video.textTracks) {
          for (var i = 0; i < this._video.textTracks.length; i++) {
            this._video.textTracks[i].mode = (i === index) ? 'showing' : 'disabled';
          }
        }
      } catch (e) {}
    },

    /** Legenda externa (arquivo .srt/.vtt) — AVPlay e fallback. */
    setExternalSubtitle: function (url) {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          this._avplay.setExternalSubtitlePath(url);
        } else if (this._video) {
          var track = document.createElement('track');
          track.kind = 'subtitles';
          track.src = url;
          track.default = true;
          this._video.appendChild(track);
        }
      } catch (e) {}
    },

    // ---- Estado -------------------------------------------------------
    getPosition: function () {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          return Math.floor((this._avplay.getCurrentTime() || 0) / 1000);
        }
        if (this._video) return Math.floor(this._video.currentTime || 0);
      } catch (e) {}
      return 0;
    },

    getDuration: function () {
      try {
        if (this.backend === 'avplay' && this._avplay) {
          return Math.floor((this._avplay.getDuration() || 0) / 1000);
        }
        if (this._video) return Math.floor(this._video.duration || 0);
      } catch (e) {}
      return 0;
    },

    getState: function () {
      return {
        phase: this.state,
        backend: this.backend,
        playing: this.state === PHASES.PLAYING,
        paused: this.state === PHASES.PAUSED,
        buffering: this.state === PHASES.BUFFERING || this.state === PHASES.LOADING,
        positionSeconds: this.getPosition(),
        durationSeconds: this.getDuration(),
        quality: this.quality,
        aspect: this.aspect,
        bufferSeconds: this._bufferSeconds,
        retryCount: this._retryCount,
        title: this.current ? this.current.title : '',
        type: this.current ? this.current.type : null
      };
    },

    /** Mensagem de status atual para a UI (pt-BR). */
    statusMessage: function () {
      switch (this.state) {
        case PHASES.LOADING: return t('player.loading', 'Carregando…');
        case PHASES.BUFFERING: return t('player.buffering', 'Carregando…');
        case PHASES.RECONNECTING: return t('player.reconnecting', 'Reconectando…');
        case PHASES.ERROR: return t('player.error', 'Não foi possível reproduzir este conteúdo.');
        case PHASES.PLAYING: return '';
        case PHASES.PAUSED: return '';
        default: return '';
      }
    }
  };

  global.Player = Player;
})(typeof window !== 'undefined' ? window : this);
