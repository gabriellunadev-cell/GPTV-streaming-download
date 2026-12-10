# Assinatura do app Samsung — GPTV Streaming (Tizen TV)

> App: **GPTV Streaming** · ID `com.gptv.streaming.samsung` · versão **0.1.0**
> Pasta: `samsung-tizen/` · repositório `gabriellunadev-cell/GPTV-streaming-download`
> Perfil Tizen: **TV** (`<tizen:profile name="tv"/>`, `required_version="5.0"`)

Este documento descreve como gerar o `.wgt` **assinado** do app Samsung do GPTV
Streaming: certificado de autor, certificado de distribuidor Samsung, perfil de
segurança e o comando de empacotamento. **Nada aqui foi criado nesta VM**: os
certificados e a conta Samsung de desenvolvedor pertencem ao Gabriel e só podem
ser criados por ele, no computador dele.

## Status atual (2026-12-10)

| Item | Status |
| --- | --- |
| `config.xml` (ID, versão 0.1.0, perfil TV, privilégios, acessos de rede) | ✅ Pronto |
| Código do app (`index.html`, `css/`, `js/`, `i18n/` pt-BR/en/es) | ✅ Pronto |
| `icon.png` (512×512, referenciado no `config.xml`) | ❌ **Falta** — usar a logo oficial do app Android exportada como PNG 512×512 e colocar em `samsung-tizen/icon.png` |
| Tizen Studio CLI 2.5.25 + `tizen package` | ✅ Funcionando (ver "Build de teste" abaixo) |
| Certificado de **autor** (`.p12`) | ❌ **Falta** — só o Gabriel pode criar |
| Certificado de **distribuidor Samsung** (`.p12`) | ❌ **Falta** — exige conta Samsung de desenvolvedor do Gabriel |
| Perfil de segurança ativo | ❌ **Falta** — nenhum perfil existe ainda |
| TV Extension / emulador de TV Samsung | ❌ Não instalado nesta VM (ver "Por que o emulador não roda aqui") |
| Preço mensal | Vem do backend (Paggone) — não é fixado no app |

## Build de teste já gerado (assinatura de teste, só para emulador)

Em 2026-12-10 foi gerado nesta VM um `.wgt` **de teste** a partir do head
`db5b8f7`, com o comando:

```bash
tizen package -t wgt -o GPTV-Streaming.wgt -- samsung-tizen/
```

Resultado: `GPTV Streaming.wgt`, **105.239 bytes**,
SHA-256 `540f56012741d4727d7b677c44bf7c5e6ef46ade1b49865a6436331fa227b52c`,
com `author-signature.xml` e `signature1.xml` dentro do pacote.

⚠️ **Esse `.wgt` NÃO serve para TV real nem para a loja.** O empacotador usou o
perfil padrão de teste do SDK e avisou:

> `WARNING: Default profile is used for sign. This signed package is valid for emulator test only.`
> `Author certificate: .../tools/certificate-generator/certificates/developer/tempMobile.p12`
> `Distributor1 certificate: .../tools/certificate-generator/certificates/distributor/tizen-distributor-signer.p12`

O certificado de distribuidor de teste é público e genérico; a TV real rejeita
apps assinados com ele. Ele só serve para rodar no emulador de TV.

## Pré-requisitos (no computador do Gabriel)

1. **Conta Samsung de desenvolvedor** do Gabriel (a mesma usada no
   [Samsung Apps TV Seller Office](https://seller.samsungapps.com/tv)). É com
   ela que o Certificate Manager gera o certificado de distribuidor Samsung.
   Não use conta de terceiros nem credencial compartilhada.
2. **Tizen Studio 6.1** instalado (ver passo 1).
3. **TV Extension** instalada no Tizen Studio (ver passo 1).
4. `icon.png` 512×512 em `samsung-tizen/` (ver status acima).

## Passo 1 — Instalar o Tizen Studio e a TV Extension (PC do Gabriel)

1. Baixar o **Tizen Studio 6.1** em
   <https://developer.tizen.org/development/tizen-studio/download> (instalador
   `web-ide_Tizen_Studio_6.1_ubuntu-64.bin` no Windows/macOS/Linux conforme o
   sistema) e executar o instalador gráfico. **Não instalar como root/administrador.**
2. Abrir o **Package Manager** do Tizen Studio, aba **Extension SDK**, e
   instalar a **TV Extension** (traz o emulador de TV Samsung e as ferramentas
   do perfil TV). Sem ela não há emulador de TV nem suporte completo ao perfil TV.
3. Confirmar que o CLI funciona:
   ```bash
   tizen version
   # esperado: Tizen CLI 2.5.25 (ou superior)
   ```

## Passo 2 — Certificado de autor (Certificate Manager)

O certificado de autor identifica o **autor do app** (o Gabriel/GPTV). Ele é
um arquivo `.p12` protegido por senha. **Guarde o arquivo e a senha com
cuidado: sem eles não dá para atualizar o app depois, e eles nunca devem ser
compartilhados nem commitados no GitHub.**

1. No Tizen Studio: menu **Tools → Certificate Manager**
   (ou executar `certificate-manager` na pasta do Tizen Studio).
2. Aba **Author Certificate** → **Create** (ou "+").
3. Preencher: nome, organização (ex.: GPTV), unidade, cidade, estado, país
   (`BR`), e-mail de contato (ex.: `suporte@gptv.online`) e uma **senha forte**
   para o `.p12`. Anotar a senha num gerenciador de senhas.
4. O Certificate Manager gera o arquivo (ex.:
   `~/tizen-studio-data/keystore/author/author.p12`).

Alternativa por linha de comando (só o certificado de autor; o de distribuidor
Samsung **não** pode ser criado por CLI):

```bash
tizen certificate -a gptv-author -p "<SENHA-DO-CERTIFICADO>" \
  -n "Gabriel" -o "GPTV" -c BR -e "suporte@gptv.online" -f author
```

## Passo 3 — Certificado de distribuidor Samsung (Certificate Manager)

O certificado de distribuidor Samsung autoriza a instalação do app nas TVs
Samsung. Ele **só pode ser criado no Certificate Manager, com login na conta
Samsung de desenvolvedor** do Gabriel.

1. No **Certificate Manager**, aba **Distributor Certificate** → **Create**.
2. Escolher o tipo **Samsung** (não "Tizen" genérico).
3. Fazer login com a **conta Samsung de desenvolvedor** do Gabriel quando
   solicitado.
4. **Para testar numa TV real:** a TV precisa estar registrada no certificado.
   Na TV, abrir **Apps → Configurações → Developer Mode → ON**, anotar o IP
   do computador, e no Certificate Manager adicionar o **DUID** da TV
   (obtido com o app conectado via `sdb`, ou exibido no próprio Certificate
   Manager ao registrar o dispositivo). Sem o DUID da TV no certificado, a TV
   recusa a instalação com erro de assinatura.
   - Para o **emulador**, não é preciso DUID: o certificado de distribuidor
     padrão já permite instalar no emulador.
5. Definir a senha do `.p12` do distribuidor e guardar com cuidado.
6. O Certificate Manager gera o arquivo (ex.:
   `~/tizen-studio-data/keystore/distributor/distributor.p12`).

> Para **publicação na loja** (Samsung Apps TV Seller Office), o `.wgt` enviado
> deve estar assinado com o certificado de autor + o certificado de
> distribuidor Samsung. O processo de submissão e revisão é feito no Seller
> Office, fora do Tizen Studio.

## Passo 4 — Criar o perfil de segurança

O perfil de segurança junta o certificado de autor + o de distribuidor e é o
que o comando `tizen package -s <perfil>` usa para assinar.

**Pela interface (recomendado):** no Certificate Manager, após criar os dois
certificados, o perfil é criado junto (ou em **Tools → Certificate Manager →
Security Profiles**). Dê um nome claro, ex.: `gptv-samsung`.

**Por linha de comando** (com os `.p12` já criados):

```bash
tizen security-profiles add -n gptv-samsung \
  -a ~/tizen-studio-data/keystore/author/author.p12 \
  -p "<SENHA-DO-CERTIFICADO-DE-AUTOR>" \
  -d ~/tizen-studio-data/keystore/distributor/distributor.p12 \
  -dp "<SENHA-DO-CERTIFICADO-DE-DISTRIBUIDOR>" -A
```

Conferir:

```bash
tizen security-profiles list
# esperado: [Profile Name] gptv-samsung  [Active] Yes
```

## Passo 5 — Gerar o `.wgt` assinado

Na pasta `samsung-tizen/` (com `icon.png` já colocado ao lado do
`config.xml`):

```bash
cd samsung-tizen/
tizen package -t wgt -s gptv-samsung -o GPTV-Streaming-0.1.0.wgt -- .
```

- `-t wgt` — empacota como widget Tizen (`.wgt`).
- `-s gptv-samsung` — assina com o perfil de segurança criado no passo 4.
- Sem `-s`, o empacotador usa o perfil padrão de teste (só vale para emulador).

Verificar o pacote gerado:

```bash
unzip -l GPTV-Streaming-0.1.0.wgt
# deve listar config.xml, index.html, css/, js/, i18n/, icon.png,
# author-signature.xml e signature1.xml
sha256sum GPTV-Streaming-0.1.0.wgt
```

## Passo 6 — Instalar e testar

### No emulador de TV Samsung

1. No **Emulator Manager** do Tizen Studio, criar/iniciar um emulador de TV
   (ex.: TV Samsung 1080p, Tizen 8.0).
2. Com o emulador rodando:
   ```bash
   tizen install -n GPTV-Streaming-0.1.0.wgt -t <nome-do-emulador>
   ```
   (ou instalar pela interface: botão direito no projeto → **Run As →
   Tizen Web Application**.)
3. Abrir o app no emulador e testar: conexão por código, Xtream, trial de
   15 dias, pagamento Paggone/Pix, EPG, guia de canais e controle parental.

### Numa TV Samsung real (com USB debug / rede)

1. TV em **Developer Mode ON** (Apps → Configurações → Developer Mode) com o
   IP do computador cadastrado, e DUID da TV incluído no certificado de
   distribuidor (passo 3).
2. Conectar o computador à TV:
   ```bash
   sdb connect <IP-DA-TV>:26101
   sdb devices   # deve listar a TV
   ```
3. Instalar:
   ```bash
   tizen install -n GPTV-Streaming-0.1.0.wgt -t <nome-da-tv>
   ```
4. O app aparece na lista de Apps da TV. Testar com o controle remoto
   (navegação por foco, teclas de cor, voltar).

## Por que o emulador não roda nesta VM

A VM onde este trabalho foi feito é um Linux sem tela, **sem `/dev/kvm`,
sem VT-x/AMD-V no processador e sem GPU**. O emulador de TV Samsung é uma
máquina virtual QEMU e **exige virtualização por hardware** (KVM) para rodar;
sem ela o emulador não inicia. Além disso, o instalador gráfico do Tizen
Studio exige ambiente gráfico (a instalação nesta VM travou no assistente
SWT/GTK: `Could not load SWT library ... libgtk-x11-2.0.so.0: cannot open
shared object file`) e o Package Manager não conseguiu resolver os snapshots
do repositório (`Error: There is no snapshot`), por isso a TV Extension não
pôde ser instalada aqui. O empacotamento em si funcionou por linha de comando
(Tizen CLI 2.5.25), mas **teste em emulador ou TV real só é possível no
computador do Gabriel** — ou numa máquina com virtualização habilitada na BIOS
e tela.

## Checklist final antes de publicar

- [ ] `icon.png` 512×512 em `samsung-tizen/`
- [ ] Certificado de autor criado e senha guardada
- [ ] Certificado de distribuidor Samsung criado (conta Samsung do Gabriel)
- [ ] DUID da(s) TV(s) de teste incluído no certificado de distribuidor
- [ ] Perfil de segurança `gptv-samsung` ativo
- [ ] `.wgt` assinado gerado com `-s gptv-samsung` e verificado (`unzip -l`)
- [ ] App testado no emulador de TV e/ou na TV real (código, Xtream, trial,
      Paggone/Pix, EPG, controle parental)
- [ ] `.p12` e senhas **fora** do GitHub (nunca commitar certificados)
