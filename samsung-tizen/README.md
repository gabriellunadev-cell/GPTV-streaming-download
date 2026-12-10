# GPTV Streaming — Samsung Tizen

**SEU STREAMING, SUA REGRA!**

App do GPTV Streaming para Smart TVs Samsung (Tizen), versão **0.1.0**.
É a versão para TV do modelo Android (`com.rork.gptv`), adaptada para
controle remoto, tela grande e às regras do GPTV Streaming: **trial de
15 dias no modo stream e assinatura mensal via Paggone/Pix**.

## O que o app faz

- **Dois modos de conexão:** entrar com código da conta GPTV ou modo
  stream (15 dias grátis, sem código).
- **Canais ao vivo, filmes e séries** via Xtream Codes (`player_api.php`),
  com guia de programação (EPG), busca, favoritos e histórico.
- **Trial de 15 dias** no modo stream; ao terminar, o app direciona
  para a **assinatura mensal via Pix (Paggone)**, com QR Code,
  copia-e-cola e liberação automática do acesso após a confirmação.
- **Três idiomas:** português (Brasil, padrão), inglês e espanhol —
  todos os textos da interface traduzidos, com troca imediata em
  Configurações, sem reiniciar o app.
- **Parceria:** o site `parceiro.gptv.online` está presente no app
  (Configurações → Seja um parceiro).

## Requisitos

| Item | Versão |
|---|---|
| Tizen Studio | 6.1 (com TV Extension instalada) |
| Tizen SDK / TV Extension | incluída no Tizen Studio 6.1 |
| TV ou emulador | Samsung TV (Tizen 5.5+) ou TV Emulator |
| Certificado Samsung | necessário para instalar numa TV real (ver § Empacotar) |

> O emulador de TV Samsung precisa do Tizen Studio Package Manager
> para baixar a imagem do emulador, e a máquina precisa de
> virtualização (KVM/VT-x) e GPU — não roda numa VM sem esses recursos.

## Instalação no Tizen Studio

1. Abra o Tizen Studio e escolha **File → Import → Tizen → Tizen Project**.
2. Selecione a pasta `samsung-tizen/` deste repositório.
3. Verifique se o `config.xml` aponta o perfil `tv` e a versão da
   API compatível com a TV de destino.
4. Deixe o Tizen Studio resolver as dependências (o projeto não usa
   pacotes externos — é HTML/CSS/JS puro sobre o WebView Tizen).

## Rodar no emulador de TV

1. No **Tizen Studio Package Manager**, instale a imagem
   **TV Emulator** (TV Extension).
2. Abra o **Emulator Manager**, crie um emulador de TV e inicie-o.
3. No Tizen Studio, clique com o botão direito no projeto →
   **Run As → Tizen Web Application**.
4. Navegue com as setas do teclado (simulam o controle remoto) e
   use Enter para confirmar e Backspace/Escape para voltar.

## Empacotar (.wgt) e instalar numa TV real

1. No Tizen Studio: clique com o botão direito no projeto →
   **Build Signed Package**. Isso gera o arquivo `.wgt`.
   - Para instalar numa TV real é preciso um **certificado de
     distribuidor Samsung** (Tizen Studio → Certificate Manager).
     Sem ele, o pacote só instala no emulador.
2. Com a TV e o computador na mesma rede, conecte-se à TV:
   `sdb connect <IP-da-TV>` (ative o Developer Mode na TV).
3. Instale: `tizen install -n <arquivo>.wgt`
   (ou use o Device Manager do Tizen Studio).

## Configuração (`config.js`)

Toda a configuração do app vive em `config.js`, no objeto
`GPTV_CONFIG`:

```js
GPTV_CONFIG = {
  controlApiBase: "https://api.exemplo.com", // base do backend GPTV
  monthlyPrice: null,  // null = o preço vem do backend (POST /paggone/pix)
  paggone: {
    pixEndpoint: "/paggone/pix",       // relativo a controlApiBase
    statusEndpoint: "/paggone/status"  // relativo a controlApiBase
  },
  partnerUrl: "https://parceiro.gptv.online",
  support: {
    telegramUrl: "",   // preencher com o canal oficial, quando definido
    whatsappUrl: ""    // preencher com o número oficial, quando definido
  }
};
```

- **`controlApiBase`**: URL do backend GPTV (licenças, códigos e
  pagamento). Sem ela, o app não conecta nem gera Pix.
- **Paggone**: só as URLs dos endpoints vão no app. **Nenhuma chave
  ou credencial da Paggone vai no app** — elas ficam só no servidor.
  Contrato completo em `docs/PAGGONE.md`.
- **Preço mensal**: `monthlyPrice: null` significa que o preço vem
  do backend. Enquanto o backend não devolver o valor, a tela de
  pagamento exibe "Consulte o valor no app".
- **Parceiro**: `partnerUrl` é `https://parceiro.gptv.online`.

## Idiomas

Os textos vivem em `i18n/` como JSON plano pontilhado, com as
**mesmas chaves** nos três arquivos:

- `i18n/pt-BR.json` — português (padrão, referência)
- `i18n/en.json` — inglês
- `i18n/es.json` — espanhol

Para acrescentar um texto, adicione a mesma chave nos três arquivos.
A troca de idioma é imediata (`I18n.setLanguage`), sem reiniciar.

## Estrutura de pastas

```
samsung-tizen/
├── config.xml            # manifesto Tizen (perfil tv, permissões, versão 0.1.0)
├── config.js             # GPTV_CONFIG: backend, Paggone, parceiro, suporte
├── icon.png              # ícone do app (a partir da logo do Android)
├── index.html            # entrada do app (construtor A)
├── css/
│   └── app.css           # estilos (construtor A)
├── js/
│   ├── app.js            # bootstrap e navegação (construtor A)
│   ├── config.js         # (ver config.js na raiz)
│   ├── i18n.js           # carregamento de idiomas (construtor B)
│   ├── store.js          # persistência local (construtor B)
│   ├── focus.js          # navegação por controle remoto (construtor B)
│   ├── license.js        # LicenseGate: trial + licença (construtor B)
│   ├── xtream.js         # cliente Xtream Codes (construtor B)
│   ├── player.js         # player de vídeo (construtor B)
│   ├── payment.js        # fluxo Paggone/Pix (construtor C)
│   ├── screens.js        # telas principais (construtores A/B)
│   └── screens-payment.js # telas de pagamento e configurações (construtor C)
├── i18n/
│   ├── pt-BR.json
│   ├── en.json
│   └── es.json
└── docs/
    ├── PAGGONE.md            # contrato do backend de pagamento
    ├── CANAIS.md             # fonte de canais (Xtream Codes)
    └── POLITICA-COBRANCA.md  # trial + mensalidade; revogação da política de 16/10/2026
```

## O que ainda é placeholder / pendente

- **`icon.png`** — ícone a partir da logo do app Android; o arquivo
  atual é provisório até a arte final.
- **Endpoints Paggone** — o contrato está definido em
  `docs/PAGGONE.md`, mas o backend ainda precisa expor
  `POST /paggone/pix` e `GET /paggone/status` e o webhook da
  Paggone que atualiza a licença.
- **Preço mensal** — vem do backend; sem ele, a tela mostra
  "Consulte o valor no app".
- **Base URL real da Paggone e chaves** — ficam só no servidor;
  nada disso entra no app.
- **Contatos de suporte (Telegram/WhatsApp)** — os botões só
  aparecem quando as URLs oficiais forem preenchidas em `config.js`.
- **Calibragem do EPG** — limite de `get_short_epg` por lote e tempo
  de cache local, a definir em teste com provedor real
  (ver `docs/CANAIS.md`).

## Regras do GPTV Streaming (resumo)

- Trial de 15 dias no modo stream; depois, assinatura mensal.
- Pagamento via **Paggone/Pix**, com liberação automática.
- Parceria: **parceiro.gptv.online**.
- Idiomas: pt-BR (padrão), inglês e espanhol.
- O Android usava Google Play Billing (anual + vitalício); o
  Samsung **não** usa Play Billing — ver `docs/PAGGONE.md` e
  `docs/POLITICA-COBRANCA.md`.
