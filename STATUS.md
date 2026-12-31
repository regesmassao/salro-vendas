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

## Falta
- Publicar: PNGs conferidos → merge na main → mesmo conteúdo na
  gh-pages → Reges confere o ícone no iPhone (apagar e readicionar o
  atalho se o ícone antigo persistir; dados intactos).
- Ícones antigos IMG_6786/87/88.png ficam no repo até limpeza aprovada.
