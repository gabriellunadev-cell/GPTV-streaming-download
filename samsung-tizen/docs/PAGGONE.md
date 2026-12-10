# Pagamento — Paggone / Pix (Samsung Tizen)

> **Versão do documento:** 0.1.0 (2026-12-10)
> **Escopo:** GPTV Streaming para Samsung Tizen, v0.1.0.
> **Diferença para o Android:** o modelo Android (`com.rork.gptv`) usa
> Google Play Billing — plano anual `gptv_anual` e vitalício
> `gptv_premium_vitalicia`. **O app Samsung não usa Play Billing.**
> A cobrança aqui é **mensal, via Paggone com Pix**: a Paggone gera o
> Pix, o cliente paga direto no app e o acesso é liberado
> automaticamente. Não existe plano anual nem vitalício nesta versão.

## 1. Visão geral

```
TV (app Tizen)                Backend GPTV (servidor)              Paggone
     │                                │                               │
     │  POST /paggone/pix             │                               │
     │ ──────────────────────────────>│  cria cobrança Pix            │
     │                                │ ─────────────────────────────>│
     │  { orderId, pixQrCode,         │                               │
     │    pixCopyPaste, expiresAt }   │                               │
     │ <──────────────────────────────│                               │
     │                                │                               │
     │  exibe QR Code + copia-e-cola  │                               │
     │  (cliente paga no app do banco)│                               │
     │                                │  webhook: pagamento confirmado│
     │                                │ <─────────────────────────────│
     │                                │  atualiza a licença           │
     │  GET /paggone/status (5 s)     │  (licenseValidUntil)          │
     │ ──────────────────────────────>│                               │
     │  { status: "paid" }            │                               │
     │ <──────────────────────────────│                               │
     │  GET /license/status           │                               │
     │ ──────────────────────────────>│  (LicenseGate.check)          │
     │  licença válida → acesso livre │                               │
```

Regra de ouro: **nenhuma chave, token ou credencial da Paggone vive
no app.** O app só fala com o backend GPTV; é o backend que fala com
a Paggone. Chaves ficam só no servidor (variáveis de ambiente, nunca
em código versionado nem no pacote `.wgt`).

## 2. Configuração no app

Em `config.js` (`GPTV_CONFIG`):

```js
GPTV_CONFIG = {
  controlApiBase: "https://api.exemplo.com", // base do backend GPTV
  monthlyPrice: null,                        // null = preço vem do backend
  paggone: {
    pixEndpoint: "/paggone/pix",             // relativo a controlApiBase
    statusEndpoint: "/paggone/status"        // relativo a controlApiBase
  }
};
```

`monthlyPrice` é `null` por padrão de propósito: o preço mensal **não
está fixado no app**. Ele vem da resposta de `POST /paggone/pix`
(campo `amount`). Se o backend não devolver preço, a tela de pagamento
exibe "Consulte o valor no app" — o app nunca inventa um valor.

## 3. Endpoints que o backend precisa expor

### 3.1 `POST {controlApiBase}/paggone/pix` — criar o Pix

**Request** (`Content-Type: application/json`):

```json
{
  "plan": "monthly",
  "accountId": "gptv-9f31c2",
  "deviceId": "tizen-tv-01H...",
  "language": "pt-BR"
}
```

| Campo | Obrigatório | Descrição |
|---|---|---|
| `plan` | sim | Sempre `"monthly"` na v0.1. |
| `accountId` | não | Id da conta GPTV, quando houver (modo código). |
| `deviceId` | não | Id do aparelho, para vincular o pedido à TV. |
| `language` | não | `pt-BR` \| `en` \| `es`; o backend pode usá-lo nas mensagens. |

**Response — sucesso (HTTP 200):**

```json
{
  "orderId": "ord_01J...",
  "amount": 29.90,
  "currency": "BRL",
  "pixQrCode": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "pixCopyPaste": "00020126580014BR.GOV.BCB.PIX0136...",
  "expiresAt": "2026-12-10T12:30:00Z"
}
```

| Campo | Descrição |
|---|---|
| `orderId` | Id do pedido no backend. O app usa para o polling. |
| `amount` | Valor em reais. É a fonte do preço exibido na tela. |
| `currency` | Sempre `"BRL"`. |
| `pixQrCode` | QR Code do Pix: base64 (`data:image/png;base64,...`) **ou** URL `https` da imagem. O app aceita os dois. |
| `pixCopyPaste` | Código EMV copia-e-cola do Pix, como gerado pela Paggone. |
| `expiresAt` | Validade do Pix, ISO 8601. |

**Response — erro (HTTP 4xx/5xx):**

```json
{ "error": "pix_create_failed", "message": "Não foi possível gerar o Pix." }
```

O app exibe `message` quando presente, senão uma mensagem amigável
genérica, com botão "Tentar novamente".

### 3.2 `GET {controlApiBase}/paggone/status?orderId=<orderId>` — status do pedido

**Response — sucesso (HTTP 200):**

```json
{
  "orderId": "ord_01J...",
  "status": "paid",
  "paidAt": "2026-12-10T12:24:11Z",
  "licenseValidUntil": "2027-01-10T12:24:11Z"
}
```

| `status` | Significado | O que o app faz |
|---|---|---|
| `pending` | Pix gerado, aguardando pagamento | Continua o polling. |
| `paid` | Pagamento confirmado pela Paggone | Para o polling, revalida a licença (`LicenseGate.check()`) e libera o acesso. |
| `expired` | Pix venceu sem pagamento | Para o polling, oferece gerar um novo Pix. |
| `cancelled` | Pedido cancelado | Para o polling, volta à tela de pagamento. |
| `failed` | Falha na cobrança | Para o polling, mostra erro amigável + retry. |

**Response — erro:** HTTP 4xx/5xx com `{ "error", "message" }`.
Uma falha isolada de rede durante o polling **não** aborta o fluxo:
o app tenta novamente no próximo ciclo (5 s).

## 4. Fluxo completo no app

1. O trial de 15 dias termina (ou o usuário toca em "Assinar agora").
2. A tela de pagamento (`Screens.payment`) mostra o plano mensal. O
   preço exibido é o `amount` devolvido pelo backend; sem ele,
   "Consulte o valor no app".
3. O usuário toca em "Gerar Pix" → `Payment.createPix({ plan: 'monthly' })`
   chama `POST /paggone/pix`.
4. O app exibe o QR Code e o código copia-e-cola (com botão
   "Copiar código") e inicia o polling: `GET /paggone/status` a cada
   **5 segundos**, por até 15 minutos.
5. O cliente paga no app do banco.
6. A Paggone confirma ao backend (webhook, no servidor). **O backend
   atualiza a licença da conta/aparelho** (`licenseValidUntil`).
7. O polling vê `status: "paid"` → o app chama
   `LicenseGate.check()`, que revalida a licença via
   `GET /license/status`, e libera o acesso automaticamente.
8. Se o Pix expirar ou o polling atingir o timeout, o app oferece
   gerar um novo Pix. Se o usuário já pagou e a confirmação atrasar,
   a tela informa para aguardar — a liberação acontece na próxima
   revalidação da licença.

## 5. Como a liberação automática deve funcionar

- A **fonte da verdade é a licença no backend**, não o pedido Pix.
  O app nunca libera acesso só porque viu um `status: "paid"`;
  ele sempre revalida via `/license/status` (`LicenseGate.check()`).
- O backend deve atualizar a licença **no momento em que recebe a
  confirmação da Paggone** (webhook), estendendo
  `licenseValidUntil` por 1 mês a partir da confirmação.
- A renovação mensal segue o mesmo fluxo: novo Pix, nova confirmação,
  nova extensão de 1 mês. Não há cobrança recorrente automática na
  v0.1 — cada mês o cliente gera um novo Pix.
- Se o app estiver offline no momento do pagamento, nada se perde:
  na próxima abertura, `LicenseGate.check()` encontra a licença já
  atualizada e libera o acesso.

## 6. O que o backend precisa expor (checklist)

- [ ] `POST /paggone/pix` conforme §3.1 (cria a cobrança na Paggone
      e devolve QR Code + copia-e-cola).
- [ ] `GET /paggone/status` conforme §3.2.
- [ ] Webhook da Paggone no servidor, atualizando a licença na
      confirmação do pagamento.
- [ ] `GET /license/status` já previsto pelo `LicenseGate`
      (construtor B) refletindo a `licenseValidUntil` atualizada.
- [ ] Preço mensal (`amount`) devolvido em `/paggone/pix`.

## 7. O que ainda falta definir

- **Base URL real da Paggone** (endpoint e versão da API) — a
  integração no servidor é feita pelo backend; o app não a conhece.
- **Chaves/credenciais da Paggone** — ficam **só no servidor**
  (variáveis de ambiente). Nunca entram no app, no `config.js`,
  no repositório ou no pacote `.wgt`.
- **Valor mensal** — definido no backend/painel; o app só exibe o
  `amount` devolvido por `/paggone/pix`.
- **Conta de recebimento / dados do beneficiário Pix** — definidos
  na conta Paggone, no servidor.
- **Comportamento de estorno/cancelamento após pago** — fora do
  escopo da v0.1; pedido pago não é cancelável pelo app.

## 8. Referência no gestor

O repositório do gestor já tem um gateway PaggOne em
`vps/backend/paggone.mjs`. Ele **não** foi consultado na construção
desta v0.1 e este documento não depende dele: o contrato acima é o
que o app Samsung espera, e o backend deve atendê-lo — adaptando o
gateway existente ou implementando estes dois endpoints sobre ele.
