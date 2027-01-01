# STATUS — Salro Vendas (ler primeiro; evita reler tudo; nunca bloqueia publicar)

Atualizado: 2027-01-01, v1.5.14 aviso opcional de atualização (sobre v1.5.13); antes v1.5.13 isotipo no meio do rodapé (padrão do Manual, sobre v1.5.12 main 25e1a3e); anterior v1.5.12 rodapé padronizado suporte + versão; antes v1.5.11 isotipo oficial; v1.5.10 papel #FFFCF5; v1.5.9 quadradinhos
(shell, issue #17, autorizado pelo Reges): head reconfirmado antes —
OJO v1.5.8 (issue #16) já publicado (main 956de4f, gh-pages bfd29db,
blobs locais conferidos iguais nas duas branches, sem app.js), então
os quadradinhos reaplicados POR CIMA do OJO como v1.5.9 (a branch
quadradinhos-copiar-colar-v158 ficou sem arquivos, push negado na
época; reaplicação a partir do diff local testado 15/15). Botões
gigantes da v1.5.7 (Copiar acesso / Copiar só o link / Copiar só a
chave) SAÍRAM: cada campo de Ajustes → Nuvem (link do script e chave
secreta) tem dois quadradinhos pequenos (44px, ícone + rótulo
Copiar/Colar, aria-label/title por campo) ao lado dele — copiar copia
SÓ aquele campo, colar cola SÓ naquele campo (clipboard read/write +
fallback; colar sem permissão orienta tocar e segurar > Colar) e pede
o Salvar de sempre. Chave segue type=password + olho Mostrar/Ocultar,
copiar/colar re-mascara, aviso de que copiar a chave é copiar uma
senha, valor só no toque explícito, nunca mostrado nem registrado
(sem console). OJO v1.5.8 preservado (hero/atalhos/abas/styles
intactos), login memorizado, olho ocultar valores, dados/sync
intactos, F-001 intacto (sem app.js público, código pago no Worker),
rodapé segue a versão do Worker. Cache salro-vendas-v1-5-9, manifest
absoluto /salro-vendas/ ?v=1.5.9, styles.css?v=1.5.9,
manual-vendas-v1.5.9.md, teste test/copiar-acesso.test.js reescrito
(quadradinhos) + pins 1.5.9 em chave-secreta/login-persistente/
ojo-v158. Publicação main+gh-pages e rollback: ver seção v1.5.9 no
fim. Histórico v1.5.8 abaixo.
Atualizado antes: 2026-12-31, v1.5.8 padrão OJO (shell, issue #16, autorizado
pelo Reges): etapa 1 — STATUS/manual lidos via conector GitHub em pasta
nova (`vendas-ojo-fresh-20261231`, main d0c5bc8 v1.5.7; cópia local
antiga NÃO usada). Etapa 2 — OJO aplicado só no shell (styles/index/
manifest/sw): hero benefício "O negócio se paga hoje? · lucro do dia"
clamp 44–56px/850 (verde #4ADE80 só total positivo, vermelho #F87171
negativo), faixa Laranja Comércio #D6540A 4px (nunca pinta valor),
papel #FFF8EC/cartão #FFFDF8 sem sombra, fonte base 17px, botão grande
58px, campo 52px/16px, olho 48px, abas 68px com indicador laranja,
Início curto com 4 atalhos 104px (Campanhas/Produtos/Repasse/Últimas
vendas) + painéis toque-abre (painel completo e os 4) preservados.
Tokens CSS autorreferentes (var(--x) dentro de --x, inválidos) corrigidos
para valores reais (papel-suave/campo/dinheiro/perigo/alerta) — sem isso
verde/vermelho do hero não pintavam. Cache salro-vendas-v1-5-8, manifest
absoluto /salro-vendas/ ?v=1.5.8, styles.css?v=1.5.8,
manual-vendas-v1.5.8.md, teste test/ojo-v158.test.js (+ pins 1.5.8 em
chave-secreta/copiar-acesso/login-persistente). Zero função removida:
F-001 intacto (sem app.js público, código pago no Worker; gate.js e
loader.js intocados), nuvem Drive link/chave mascarada+olho/copiar
acesso, backup/sync, olho ocultar valores, login memorizado e manifest
absoluto preservados; dados/sync/login intactos, rodapé segue a versão
do Worker. Etapa 3 — testes em sandbox isolado sem rede: ojo-v158 (6) +
chave-secreta (4) + copiar-acesso (5) + login-persistente (3) +
untangle-minimo (3) = 21/21 verdes; node --check sw/gate/loader e
manifest JSON ok. `test/hubs.test.js` segue vermelho pré-existente
(0/4 já na v1.5.7: espera app.js público, removido no F-001, e
caminhos absolutos) — entrega própria, não mexido aqui. Foto
antes/depois fictícia + FIGMA-NOTA em
`vendas-antes-depois-2026-12-31/` (goal files). Publicação/rollback:
ver seção v1.5.8 no fim.
Histórico v1.5.7 abaixo.
Atualizado antes: 2026-12-31, v1.5.7 copiar acesso da nuvem (shell, issue #12):
Ajustes → Nuvem ganha "📋 Copiar acesso (link + chave)" + "Copiar só o
link" / "Copiar só a chave" (campos separados da Central), com aviso
claro de que inclui a chave secreta (tratar como senha, colar só na
Central dele ou guardar no Senhas). Chave segue type=password + olho
Mostrar/Ocultar; valor só é lido no toque de copiar, vai direto pra
área de transferência (clipboard API + fallback), nunca mostrado nem
registrado (sem console), copiar re-mascara, sem link/chave avisa e
não copia nada. Cache salro-vendas-v1-5-7, manifest absoluto
/salro-vendas/ ?v=1.5.7, manual-vendas-v1.5.7.md, teste
test/copiar-acesso.test.js (+ chave-secreta/login-persistente na
versão nova). F-001 intacto (sem app.js público, código pago no
Worker), dados/sync/login intactos; rodapé segue a versão do Worker.
Publicação main+gh-pages e rollback: ver seção v1.5.7 no fim.
Histórico v1.5.6 abaixo.
Atualizado antes: 2026-12-31, v1.5.6 login só na primeira vez (shell, issue #10):
sessão em localStorage (`sm-conta`, token revogável, nunca senha) com
`liberados` lembrados; falha de rede/5xx honra sessão já validada
(servidor reconfere online), 401 limpa só o token e mantém e-mail
preenchido; `storage.persist()` best-effort. Manifest/index/SW
absolutos `/salro-vendas/` (id/start_url/scope/ícones `?v=1.5.6`,
apple-touch/title) e o shell passa a registrar o SW (cache
salro-vendas-v1-5-6). Chave secreta mascarada+olho reconfirmada
(v1.5.5). Manual manual-vendas-v1.5.6.md, teste
test/login-persistente.test.js. F-001 intacto (sem app.js público,
código pago no Worker), dados/sync intactos; rodapé segue a versão do
Worker. Publicação main+gh-pages e rollback: ver seção v1.5.6 no fim.
Histórico v1.5.5 abaixo.
Atualizado antes: 2026-12-31, v1.5.5 chave secreta mascarada (shell):
campo driveKey em Ajustes → Nuvem era type=text (chave visível na
tela); agora type=password + autocomplete=off + olho Mostrar/Ocultar
rotulado e acessível (aria-label/aria-pressed/aria-controls), re-
mascara ao sair do app e ao salvar, script nunca lê nem registra o
valor. Cache salro-vendas-v1-5-5, manual-vendas-v1.5.5.md,
test/chave-secreta.test.js. Sem tocar no código pago do Worker
(F-001), sem mudança de dados/sync; rodapé segue a versão do Worker.
Publicação main+gh-pages e SHAs finais: ver seção v1.5.5 no fim.
Histórico v1.5.4 abaixo (ícone escuro, issue #7 fechada).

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
- Publicação: merge do PR #8 na main = 9f286bc (2026-12-31). PR #9
  (mesma branch → gh-pages) fechado sem merge: `dirty`, a gh-pages tem
  histórico snapshot separado da main e conflita. Rota segura da
  gh-pages em Falta.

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
- gh-pages (nesta ordem, sem inverter): 1) subir os 4 PNGs pelo site
  do GitHub direto na gh-pages (raiz; arquivos parados não quebram
  nada) e conferir blob SHA/tamanho contra os hashes acima;
  2) empurrar o shell texto v1.5.4 pelo conector (index.html,
  manifest.webmanifest, sw.js, icon.svg, manual-vendas-v1.5.4.md,
  STATUS.md — mesmos blobs da main); 3) conferir ao vivo
  (cache salro-vendas-v1-5-4, manifest/theme #090E1C, ícones novos,
  sem app.js) e fechar a issue #7. NUNCA empurrar o shell antes dos
  PNGs: o `cache.addAll` do SW falharia e quebraria o offline.
- Reges confere o ícone no iPhone (apagar e readicionar o atalho se o
  ícone antigo persistir; dados intactos — conferir as vendas ao abrir).
- Ícones antigos IMG_6786/87/88.png ficam no repo até limpeza aprovada.

## Publicado v1.5.4 (2026-12-31)
- gh-pages PNGs 730045f, shell 6d84f65; ao vivo cache salro-vendas-v1-5-4, manifest/theme #090E1C, apple-touch icon-180, SHA-256 PNGs conferidos, F-001 intacto (sem app.js público). Issue #7 fechada. Falta Reges conferir ícone no iPhone (remover só atalho e readicionar se persistir; dados intactos).

## Publicado v1.5.5 (2026-12-31)
- main 4b7a918, gh-pages b11b7ff (index.html, sw.js, STATUS.md,
  manual-vendas-v1.5.5.md, test/chave-secreta.test.js; blobs iguais
  nas duas branches e ao local). Testes: chave-secreta 4/4, DOM real
  (jsdom) mascara/olho/aria/re-mascara/sem-log ok, node --check sw e
  scripts inline ok, sem console.log no shell.
- Ao vivo (regesmassao.github.io/salro-vendas): index novo com o texto
  da chave escondida conferido 2026-12-31; sw.js da gh-pages com
  cache salro-vendas-v1-5-5 conferido por blob (a cópia em cache do
  crawler ainda mostrava v1-5-4). F-001 intacto: sem app.js público,
  código pago segue no Worker; dados/sync/chave salva intactos.
- Falta Reges conferir no iPhone: fechar e reabrir o app, Ajustes ->
  Nuvem, chave com bolinhas e botão Mostrar/Ocultar.
- Rollback v1.5.5: voltar main/gh-pages aos commits pré-v1.5.5 (main
  6aea373, gh-pages c6958ec — shell v1.5.4, cache salro-vendas-v1-5-4);
  dados locais e chave salva no aparelho não são tocados.

## Publicado v1.5.6 (2026-12-31)
- main merge 0ba9672 (PR #11), gh-pages aa70f2e (mesmos 8 arquivos).
  Ao vivo 2026-12-31: manifest absoluto /salro-vendas/ ?v=1.5.6,
  sw.js cache salro-vendas-v1-5-6 com SHELL absoluto, gate.js novo
  (liberados/rede/401), ícone 512 ?v=1.5.6 responde 200. F-001 intacto.
  Falta Reges conferir no iPhone: abrir pelo atalho, entrar uma vez,
  fechar e reabrir — deve abrir direto (atalho antigo: apagar só o
  atalho e readicionar, dados intactos).
- Rollback v1.5.6: voltar main 7ed4ad7 / gh-pages 6e0b05f (pré-v1.5.6, shell
  v1.5.5, cache salro-vendas-v1-5-5); dados locais e chave salva no
  aparelho não são tocados.

## Publicado v1.5.7 (2026-12-31)
- main merge c217a2c (PR #14, issue #12), gh-pages 701480c (mesmos 8
  arquivos). Testes 12/12 (copiar-acesso 5, chave-secreta 4,
  login-persistente 3), node --check sw.js, manifest JSON ok.
- Ao vivo 2026-12-31 (com ?v=1.5.7 p/ furar cache do crawler):
  index novo com aviso do copiar acesso, sw.js cache
  salro-vendas-v1-5-7, manifest absoluto /salro-vendas/ ?v=1.5.7.
  F-001 intacto: sem app.js público, código pago segue no Worker;
  dados/sync/login/chave salva intactos.
- Falta Reges conferir no iPhone: fechar e reabrir o app, Ajustes ->
  Nuvem -> Copiar só o link -> Central Conexões Ponte do Vendas;
  voltar, Copiar só a chave -> Chave secreta do Vendas; ou Copiar
  acesso (link + chave) e guardar no Senhas.
- Rollback v1.5.7: voltar main 577086a / gh-pages ae7cc57 (shell
  v1.5.6, cache salro-vendas-v1-5-6); dados locais e chave salva no
  aparelho não são tocados.

## Publicado v1.5.8 (2026-12-31)
- main merge d12ecae (PR #18, issue #16 fechada), gh-pages c604bfd
  (mesmos 10 arquivos). Testes sandbox isolado 21/21 (ojo-v158 6,
  chave-secreta 4, copiar-acesso 5, login-persistente 3, untangle 3),
  node --check sw/gate/loader, manifest JSON ok; hubs 0/4 pré-existente
  desde a v1.5.7 (espera app.js público do pré-F-001).
- Ao vivo 2026-12-31 (com ?v=1.5.8 p/ furar cache do crawler): sw.js
  cache salro-vendas-v1-5-8, styles.css OJO (papel #FFF8EC, hero
  clamp 44–56px, abas 68px), manifest absoluto /salro-vendas/
  ?v=1.5.8. F-001 intacto: sem app.js na gh-pages, código pago segue
  no Worker; dados/sync/login/chave salva intactos.
- Falta Reges conferir no iPhone: fechar e reabrir o app — lucro do
  dia gigante no cartão marinho, atalhos grandes, abas maiores;
  conferir Ajustes -> Nuvem (chave com bolinhas + copiar acesso) e
  que abre direto sem pedir login.
- Rollback v1.5.8: voltar main d0c5bc8 / gh-pages cc656c7 (shell
  v1.5.7, cache salro-vendas-v1-5-7); dados locais e chave salva no
  aparelho não são tocados.

## Publicado v1.5.9 (2026-12-31)
- main merge 89860f0 (PR #19, issue #17 fechada), gh-pages 34e43ad
  (mesmos 9 arquivos; blobs conferidos iguais ao local nas duas
  branches). Testes 21/21 (copiar-acesso 5, chave-secreta 4,
  login-persistente 3, ojo-v158 6, untangle-minimo 3), node --check
  sw/gate/loader, manifest JSON ok; hubs 0/4 pré-existente desde a
  v1.5.7 (espera app.js público do pré-F-001) — entrega própria.
- Ao vivo 2026-12-31 (com ?v=1.5.9 p/ furar cache do crawler; a
  primeira leitura ainda era a v1.5.8, propagação do Pages): sw.js
  cache salro-vendas-v1-5-9, index com o texto dos quadradinhos e o
  aviso de senha, sem botões gigantes. F-001 intacto: sem app.js na
  main/gh-pages, código pago segue no Worker; dados/sync/login/chave
  salva intactos.
- Falta Reges conferir no iPhone: fechar e reabrir o app, Ajustes ->
  Nuvem — dois quadradinhos Copiar/Colar ao lado do link e da chave
  (chave com bolinhas + Mostrar/Ocultar), sem botão gigante; abre
  direto sem pedir login.
- Rollback v1.5.9: voltar main 956de4f / gh-pages bfd29db (shell
  v1.5.8 OJO, cache salro-vendas-v1-5-8); dados locais e chave salva
  no aparelho não são tocados.

## v1.5.10 (2026-12-31)
- Papel #FFFCF5 no shell/styles, bege/creme removidos, sem grade. Só cor/versão; dado/login/chave e código atrás do Worker intactos. Publicar main + gh-pages.

## v1.5.11 (2026-12-31)
- Auditoria do isotipo do rodapé: os dois rodapés (Início e Ajustes)
  mostravam só a faísca genérica ✦, sem o isotipo. Correção no shell:
  `icon-192.png`, isotipo oficial S-árvore (faísca laranja #D6540A),
  sozinho, quadrado arredondado 56px sobre o marinho, frase embaixo.
- Cache salro-vendas-v1-5-11, manifest/styles ?v=1.5.11, manual
  v1.5.11, teste test/isotipo-rodape.test.js (hash do icon-192).
  F-001 intacto: sem app.js público, código pago segue no servidor;
  rodapé de versão segue a versão de lá. Dado/login/chave/preço
  intactos.
- Rollback: reverter o merge da v1.5.11 na main e republicar o
  gh-pages anterior (v1.5.10); nenhum dado local é tocado.

## v1.5.12 (2026-12-31) — rodapé padronizado: suporte + versão legível
- Auditoria do rodapé: v1.5.11 já trocou o ✦ pelo isotipo oficial
  sozinho (icon-192.png, faísca laranja #D6540A só detalhe) e a frase
  "Valorizando cada momento." já era só dos dois rodapés (Início e
  Ajustes). Faltava: suporte no shell e versão legível (a div
  .app-version vinha vazia do shell e só o código do Worker preenchia
  logado, em 12px apagado).
- Correção shell: botão "💬 Suporte no Instagram @regesmassao" nos
  dois rodapés (mesmo canal já publicado no site/termos da Salro,
  nenhum contato novo; target _blank rel noopener), versão estática
  legível "Vendas · versão 1.5.12" nos dois rodapés (13.5px/600,
  cor suave sobre marinho; se o Worker reescrever a div logado, o
  CSS legível vale igual). Cache salro-vendas-v1-5-12, manifest/
  styles ?v=1.5.12, manual-vendas-v1.5.12.md, teste
  test/rodape-suporte-versao.test.js + pins 1.5.12.
- F-001 intacto: sem app.js público, código pago segue no Worker;
  dados/login/chave/preço intactos (gate.js/loader.js intocados).
  Foto antes/depois fictícia em
  `vendas-rodape-antes-depois-2026-12-31/` (goal files).
- Rollback v1.5.12: reverter o merge (volta v1.5.11, main a786560 /
  gh-pages 977c693); dados locais e chave salva não são tocados.

## v1.5.13 (2026-12-31) — isotipo no meio do rodapé (padrão do Manual)
- Auditoria sobre v1.5.12 (main 25e1a3e): dois rodapés já tinham
  isotipo oficial sozinho centrado, frase só no rodapé e suporte
  Instagram já publicado. Lacunas fechadas: versão 13.5px -> 15px
  centrada (≥14, estática no shell, CSS vale se o Worker reescrever
  logado), isotipo 56 -> 60px centrado, suporte centrado 52px
  explícito e olho "Ocultar valores" não borra mais o isotipo.
- Cache salro-vendas-v1-5-13, manifest/styles ?v=1.5.13, manual
  v1.5.13, spec-rodape-centro-v1.5.13.md, pins 1.5.13 nos testes.
  Papel #FFFCF5/marinho #091835, sem bege/creme, palavra interna
  proibida fora da tela. F-001 intacto: sem app.js público, código
  pago segue no Worker; dados/login/chave/preço intactos
  (gate.js/loader.js intocados).
- Rollback v1.5.13: reverter o merge (volta v1.5.12, main 25e1a3e)
  e republicar gh-pages anterior; dados locais não são tocados.

## Feito v1.5.14 (2027-01-01) — aviso opcional de atualização
- Pedido do Reges: avisar quem usa versão anterior que há atualização,
  se quiser, sem forçar. Novos `aviso-atualizacao.js` (autossuficiente,
  versão atual + produto) e `versao.json` (versão + novidade) na raiz.
- Ao abrir, ao voltar para o app (visibilitychange) e a cada 30 min,
  busca `./versao.json` sem cache (no-store + query de tempo); remota
  maior mostra banner fixo no topo (papel #FFFCF5, marinho #091835,
  acento #D6540A só detalhe, botões ≥52px): "Tem uma versão nova
  do Vendas", dados continuam salvos neste aparelho, você
  decide. "Atualizar agora" recarrega com `?atualizado=<versão>`;
  "Agora não" esconde por 3 dias para aquela versão (localStorage
  `salro-aviso-atualizacao-vendas`); versão mais nova avisa de novo.
  Nunca apaga/migra dados, nunca força, sem console.log, rede falhou =
  silêncio, role=status/aria.
- index.html carrega o aviso com defer; sw.js inclui o aviso no SHELL
  (cache `salro-vendas-v1-5-14`) e nunca cacheia `versao.json` (guarda
  explícita no fetch). Bump completo: versão/package onde existe,
  manual v1.5.14, pins de teste, este STATUS — mesma entrega.
- Limite honesto: versões antigas sem este código não mostram o banner
  desta vez (rede-primeiro traz a nova ao abrir com internet); daqui
  em diante toda versão futura avisa.
- Via API/texto sobre a main, sem executar nem copiar clone local;
  teste próprio `test/aviso-atualizacao.test.js` em sandbox sobre os
  arquivos buscados da API. Dados/login/chave intactos.
- Falta: Reges conferir no iPhone; Figma Biblioteca Visual (parent);
  site Atualizações é de outro agente.
- Rollback: reverter o merge da v1.5.14 na main (volta v1.5.13)
  e republicar o gh-pages anterior; nenhum dado local é tocado.
