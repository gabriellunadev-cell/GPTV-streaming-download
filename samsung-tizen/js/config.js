/* GPTV Streaming — Samsung Tizen v0.1.0
 * Configuração central do app. Nenhum segredo aqui: apenas URLs públicas,
 * identificadores de cliente e constantes de regra de negócio. */
(function () {
  'use strict';

  window.GPTV_CONFIG = {
    appName: 'GPTV Streaming',
    version: '0.1.0',

    // Backend GPTV CONTROL (autenticação, licença, trial).
    controlApiBase: 'https://api.gptv.online/api/v1',
    clientHeader: 'SAMSUNG_TIZEN',
    platform: 'TIZEN',

    // Pagamento mensal via Paggone/Pix (caminhos relativos ao controlApiBase).
    paggone: {
      createPix: '/paggone/pix',
      status: '/paggone/status'
    },

    // Site de parceria — presente em todos os apps GPTV.
    partnerUrl: 'https://parceiro.gptv.online',

    // Suporte.
    support: {
      telegramUrl: 'https://t.me/gpsuporte',
      whatsappUrl: 'https://wa.me/5522981564621'
    },

    // Regras de negócio (Gabriel — prevalecem sobre docs antigos).
    trialDays: 15,              // Trial gratuito no modo stream (Xtream).
    licenseCheckMinutes: 15,    // Revalidação periódica da licença (modo Xtream).
    offlineGraceHours: 72,      // Tolerância offline antes de bloquear o uso.

    // Timeouts de rede (ms).
    timeouts: {
      controlApi: 15000,
      xtreamApi: 15000,
      streamProbe: 8000
    },

    // Qualidades de vídeo oferecidas ao usuário.
    qualities: ['AUTO', '1080p', '720p', '480p', '360p']
  };
})();
