# STATUS — Salro Vendas (ler primeiro; evita reler tudo; nunca bloqueia publicar)

Atualizado: 2026-12-31, v1.5.4 ícone escuro papel claro (branch/PR draft).

## Já lido
- Repo main 234fc10 (2026-12-29) e gh-pages 0005075: shell F-001 da
  v1.5.3 — `app.js` pago fora do repo, servido pelo Worker
  (`/codigo/vendas`) só para comprador; shell = index/loader/gate/styles/
  manifest/sw + ícones IMG_6786/87/88.png. AGENTS.md: issue/PR, dados do
  casal sagrados, ¥/R$ separados, estimativa rotulada, teste antes de
  publicar (`node --test test/untangle-minimo.test.js`).

## Decidido (Reges, 2026-12-31)
- Ícone escuro papel claro aprovado (exemplo dos 6 ícones): fundo
  `#090E1C`, isotipo `#FFF8EC`, faísca Vendas `#D6540A`.

## Feito v1.5.4 (shell, sem tocar no código pago)
- icon-180 (Apple), icon-192 + icon-512 (any), icon-512-maskable
  (respiro maior), favicon icon.svg/icon-192, manifest/theme escuros,
  cache `salro-vendas-v1-5-4`, manual v1.5.4. Sem mudança de dados nem
  de lógica; versão exibida no rodapé vem do código do Worker (1.5.3)
  até o Worker ser republicado — não mexer sem ordem.
- PNG binário: o push do conector só aceita texto UTF-8. Os 4 PNGs
  viajam em base64 em `tools/icone-escuro-v154/` com SHA256SUMS; o
  workflow temporário de uso único decodifica, confere o SHA-256,
  commita os binários na branch e na gh-pages e se apaga. Se o GitHub
  App não tiver permissão de workflows (403, como no Recibos), subir os
  4 PNGs pelo site do GitHub na branch + gh-pages e conferir os bytes
  antes de mergear. NÃO publicar referências sem os PNGs no lugar
  (o `cache.addAll` do SW falharia e quebraria o offline).

## Rota sem browser avaliada (2026-12-31) — NÃO publicar, manter draft
- Variante simulada localmente: favicon/apple-touch/manifest apontando
  para `icon.svg` (PNG 192 embutido em base64, bytes idênticos ao
  icon-192, SHA-256 conferido) e SW cacheando só arquivos existentes.
  Código passa (manifest JSON ok, `node --check sw.js` ok, sem 404 no
  `cache.addAll`), mas o iOS não é certo: `apple-touch-icon` em SVG é
  ignorado (Apple espera PNG 180 real; SVG na tela inicial só via
  manifest a partir do Safari 26) e, presente, pode bloquear o
  fallback do manifest; data-URI PNG no apple-touch/manifest também
  não é confiável no iOS anterior ao 26. Publicar assim passaria no
  iPhone novo e quebraria em silêncio (monograma/screenshot) para
  comprador com iOS antigo. Idem SW sintetizando PNG (a busca do
  apple-touch pelo iOS não passa garantida pelo SW) e PNG cross-origin
  pelo Worker F-001 (incerto + mexe no código pago). Sem build na
  gh-pages estática, não há rota texto→PNG real como no Vite das
  outras apps.
- Única rota certa: subir os 4 PNGs pelo site do GitHub (browser) na
  branch `feat/icone-escuro-v154` E na `gh-pages`, conferir
  bytes/SHA-256 contra `tools/icone-escuro-v154/SHA256SUMS`, remover
  `tools/icone-escuro-v154`, merge na main e mesmo shell na gh-pages.

## Falta
- Publicar: PNGs conferidos → merge na main → mesmo conteúdo na
  gh-pages → Reges confere o ícone no iPhone (apagar e readicionar o
  atalho se o ícone antigo persistir; dados intactos).
- Ícones antigos IMG_6786/87/88.png ficam no repo até limpeza aprovada.
