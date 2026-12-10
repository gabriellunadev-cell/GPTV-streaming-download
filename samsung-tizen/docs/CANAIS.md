# Fonte de canais — Xtream Codes (Samsung Tizen)

> **Versão do documento:** 0.1.0 (2026-12-10)
> **Escopo:** GPTV Streaming para Samsung Tizen, v0.1.0.

## 1. Fonte única: Xtream Codes

A fonte de canais, filmes e séries da v0.1 é o **Xtream Codes**, via
`player_api.php` do provedor configurado pelo usuário (ou vinculado
ao código da conta GPTV). **Não há M3U nesta versão** — nem como
fonte principal, nem como fallback.

As credenciais Xtream (servidor, usuário, senha) ficam **no
aparelho**, salvas localmente na TV (via `Store`, construtor B).
Elas nunca vão para o backend GPTV e nunca são registradas em log.

## 2. API usada (`player_api.php`)

Base: `{server}/player_api.php?username={user}&password={pass}&action={action}`

| Ação | Para que serve | Resposta |
|---|---|---|
| `get_live_streams` | Lista de canais ao vivo | JSON: `stream_id`, `name`, `stream_icon`, `category_id`, `epg_channel_id`, `num` |
| `get_live_categories` | Categorias dos canais ao vivo | JSON: `category_id`, `category_name`, `parent_id` |
| `get_vod_streams` | Lista de filmes (VOD) | JSON: `stream_id`, `name`, `stream_icon`, `category_id`, `rating`, `container_extension` |
| `get_vod_categories` | Categorias dos filmes | JSON: `category_id`, `category_name` |
| `get_series` | Lista de séries | JSON: `series_id`, `name`, `cover`, `category_id`, `rating`, `year` |
| `get_series_categories` | Categorias das séries | JSON: `category_id`, `category_name` |
| `get_series_info&series_id={id}` | Temporadas e episódios de uma série | JSON: `episodes` por temporada |
| `get_short_epg&stream_id={id}&limit={n}` | Programação atual/próxima de um canal | JSON: `epg_listings`: `title`, `description`, `start`, `end` (timestamps) |
| `get_vod_info&vod_id={id}` | Detalhes de um filme | JSON: `info` (título, sinopse, elenco, ano, duração) |

O campo `epg_channel_id` de `get_live_streams` é o que liga o canal
à sua programação no EPG (`get_short_epg` usa o `stream_id`).

## 3. URLs de stream

Os streams são reproduzidos **direto do servidor Xtream para a TV**,
sem passar pelo backend GPTV. Não há proxy de vídeo no backend.

```
Ao vivo:  {server}/live/{username}/{password}/{stream_id}.ts
Filme:    {server}/movie/{username}/{password}/{stream_id}.{container_extension}
Série:    {server}/series/{username}/{password}/{stream_id}.{container_extension}
```

- A extensão do filme/série vem de `container_extension`
  (geralmente `mp4` ou `mkv`); quando ausente, o app usa `.mp4`.
- O player é o elemento `<video>` do Tizen com HLS/TS nativo
  quando o formato permitir; o construtor B define o fallback.
- A qualidade de vídeo e o perfil de buffer configurados em
  Configurações afetam apenas a reprodução local; não mudam a URL.

## 4. EPG (programação)

- Para cada canal visível no guia, o app chama `get_short_epg`
  com `limit` pequeno (atual + próximo), e mostra "Agora" e
  "A seguir" com horário de início e fim.
- Timestamps do EPG são Unix (segundos); o app converte para o
  fuso horário da TV.
- Quando o provedor não devolve programação, o guia mostra
  "Sem informações da programação" (`epg.noProgram`) — nunca
  inventa títulos.

## 5. O que já está implementado (v0.1)

- Conexão Xtream por servidor/usuário/senha na tela de conexão
  (construtor B), com credenciais salvas no aparelho.
- Listagem de canais ao vivo por categoria, filmes e séries.
- Guia com "Agora / A seguir" via `get_short_epg`.
- Busca, favoritos e histórico (locais, no aparelho).
- Player com controles de TV (play/pause, volume, mudo, legendas
  e áudio quando o stream oferecer as faixas).

## 6. O que falta definir

- **Limite de `get_short_epg` por lote** — quantos canais o guia
  consulta de cada vez sem sobrecarregar o provedor (a calibrar
  em teste com provedor real).
- **Cache local do EPG** — por quanto tempo a programação fica
  guardada no aparelho antes de uma nova consulta.
- **Comportamento quando o provedor troca a URL base** — hoje o
  servidor é o informado na conexão; não há descoberta automática.
- **Séries com múltiplas fontes/qualidades** — o Xtream pode
  devolver mais de uma versão do mesmo episódio; a v0.1 usa a
  primeira disponível.
- **Nada de M3U**: se um provedor só oferecer M3U, ele não é
  suportado na v0.1; a decisão é consciente e está registrada aqui.
