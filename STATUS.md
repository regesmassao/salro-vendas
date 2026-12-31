# STATUS — Salro Vendas (ler primeiro; evita reler tudo; nunca bloqueia publicar)

Atualizado: 2026-12-31, v1.5.4 ícone escuro papel claro PUBLICADO
(main + gh-pages, PR #8, issue #7).

## Já lido
- Shell F-001 da v1.5.3: `app.js` pago fora do repo, servido pelo Worker
  (`/codigo/vendas`) só para comprador; shell = index/loader/gate/styles/
  manifest/sw + ícones. AGENTS.md: issue/PR, dados do casal sagrados,
  ¥/R$ separados, estimativa rotulada, teste antes de publicar
  (`node --test test/untangle-minimo.test.js`).

## Decidido (Reges, 2026-12-31)
- Ícone escuro papel claro aprovado (exemplo dos 6 ícones): fundo
  `#090E1C`, isotipo `#FFF8EC`, faísca Vendas `#D6540A`.

## Feito v1.5.4 (shell, sem tocar no código pago)
- icon-180 (Apple), icon-192 + icon-512 (any), icon-512-maskable
  (respiro maior), favicon icon.svg/icon-192, manifest/theme escuros,
  cache `salro-vendas-v1-5-4`, manual-vendas-v1.5.4.md. Sem mudança de
  dados nem de lógica; gate/loader/styles intactos (mesmos blobs da
  v1.5.3), sem `app.js` no repo. Versão exibida no rodapé vem do código
  do Worker (1.5.3) até o Worker ser republicado — não mexer sem ordem.
- PNGs subidos pelo site do GitHub na branch (commit 90ccf0c) e
  conferidos byte a byte contra o SHA256SUMS anterior (blob SHA do Git
  idêntico ao calculado local): icon-180 11.537 B
  sha256 6a61b849…dd24, icon-192 12.405 B aca68281…efc2,
  icon-512 45.940 B 24ba7590…7d0a, icon-512-maskable 35.796 B
  b14d4ffb…6192. Dimensões 180/192/512/512 e cores dominantes
  #090E1C/#FFF8EC/#D6540A conferidas.
- `tools/icone-escuro-v154/` (base64 temporário) removido da branch
  antes do merge; o workflow temporário nunca entrou no repo (403 de
  permissão de workflows no GitHub App — rota morta, não reusar).
- Testes antes de publicar: `node --test test/untangle-minimo.test.js`
  3/3, `node --check` sw/gate/loader ok, manifest JSON ok, SHELL do SW
  só com arquivos existentes (sem 404 no `cache.addAll`).
- Publicação: merge do PR #8 na main e mesmo conteúdo na gh-pages via
  PR da mesma branch (shell + PNGs num commit só, sem janela quebrada).
  SHAs finais dos merges no relatório de publicação de 2026-12-31.

## Rota sem browser avaliada (2026-12-31) — NÃO usar
- Favicon/apple-touch/manifest apontando para `icon.svg` com PNG
  embutido, data-URI PNG, SW sintetizando PNG ou PNG cross-origin pelo
  Worker: código passa, mas o iOS antigo ignora `apple-touch-icon` em
  SVG/data-URI (Apple espera PNG 180 real) e quebraria em silêncio para
  comprador com iOS anterior ao 26. Rota certa = PNG real no repo.

## Rollback
- Pré-v1.5.4: main 234fc10, gh-pages 0005075 (shell v1.5.3, cache
  anterior). Reverter = voltar gh-pages/main a esses commits (ou PR de
  revert do merge); dados locais do aparelho não são tocados em nenhum
  dos dois sentidos.

## Falta
- Reges confere o ícone no iPhone (apagar e readicionar o atalho se o
  ícone antigo persistir; dados intactos — conferir as vendas ao abrir).
- Ícones antigos IMG_6786/87/88.png ficam no repo até limpeza aprovada.
