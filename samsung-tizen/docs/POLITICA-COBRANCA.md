# Política de cobrança — GPTV Streaming

> **Versão do documento:** 0.1.0 (2026-12-10)
> **Status:** decisão vigente do proprietário, revogando a política anterior.

## 1. O conflito

O documento `POLITICA_GPTV_STREAMING_SEM_COBRANCA.md`, de
**16/10/2026**, estabelecia que o GPTV Streaming **não teria nenhuma
cobrança em nenhuma plataforma**: nem assinatura, nem pagamento por
conteúdo, nem trial pago — o acesso seria gratuito, com monetização
apenas por vias externas ao app (parcerias, por exemplo).

A v0.1 do app Samsung Tizen, construída em dezembro de 2026, vai na
direção oposta: ela implementa **trial gratuito de 15 dias no modo
stream, seguido de pagamento mensal via Paggone/Pix com liberação
automática do acesso**. As duas regras não podem coexistir — uma
delas precisava prevalecer.

## 2. A decisão

Em **2026-12-10**, o proprietário do GPTV Streaming (Gabriel)
decidiu expressamente que a política de não-cobrança está
**revogada para o GPTV Streaming** e que passa a valer a seguinte
regra, em **todas** as plataformas do GPTV Streaming
(Android, Samsung Tizen, LG webOS e Roku):

1. **Dois modos de conexão:** via código e modo stream.
2. **Modo stream:** 15 dias grátis (trial). Terminado o trial, o
   cliente precisa ir para a página de pagamento.
3. **Pagamento mensal, via Paggone com Pix:** a Paggone gera o Pix,
   o cliente paga direto no app e o acesso é liberado
   automaticamente.
4. **Site de parceria** `parceiro.gptv.online` presente em todos
   os apps.
5. **Multi-idiomas** (pt-BR padrão, inglês e espanhol), com todos
   os textos traduzidos.

Esta decisão revoga o documento de 16/10/2026 **apenas no que diz
respeito ao GPTV Streaming**. Ela não cria cobrança em nenhum outro
projeto (Gaplin Music e Gestor GPTV são projetos separados e não são
afetados por este documento).

## 3. Pontos conflitantes (política antiga × decisão vigente)

| # | Política de 16/10/2026 (revogada) | Decisão de 10/12/2026 (vigente) |
|---|---|---|
| 1 | Nenhuma cobrança em nenhuma plataforma | Cobrança mensal após o trial, em todas as plataformas |
| 2 | Acesso gratuito e permanente | Acesso gratuito por 15 dias (modo stream); depois, só com assinatura ativa |
| 3 | Nenhuma tela de pagamento no app | Tela de pagamento com Pix (QR Code + copia-e-cola) dentro do app |
| 4 | Nenhuma integração com gateway de pagamento | Integração com Paggone (Pix), com liberação automática do acesso |
| 5 | Monetização só fora do app | Assinatura mensal é a monetização principal do app |

## 4. Data da revogação

**10 de dezembro de 2026** — data da decisão expressa do
proprietário, registrada neste documento. A partir desta data, o
documento `POLITICA_GPTV_STREAMING_SEM_COBRANCA.md` (16/10/2026)
deve ser lido como **histórico, sem efeito**, para o GPTV Streaming.
Nenhuma parte do app deve implementar a regra antiga (por exemplo,
não há "acesso gratuito permanente" em nenhuma tela).

## 5. Consequências práticas para o app

- O `LicenseGate` (construtor B) bloqueia o acesso quando o trial
  expira e a assinatura não está ativa, e direciona para a tela de
  pagamento.
- O pagamento é **mensal** e por **Pix via Paggone** — não há plano
  anual nem vitalício no Samsung (o Android usava Google Play
  Billing com `gptv_anual` e `gptv_premium_vitalicia`; isso não
  foi copiado para cá).
- O preço mensal não é fixado no app: vem do backend na criação
  do Pix (ver `docs/PAGGONE.md`).
- Se esta decisão mudar no futuro, este documento deve ser atualizado
  com a nova data e a nova regra — nunca editado retroativamente.
