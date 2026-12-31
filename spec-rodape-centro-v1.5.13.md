# Spec: Vendas rodapé isotipo no meio — 2026-12-31
Objetivo (benefício p/ pessoa): reconhecer a Salro e achar suporte/versão no fim da tela, sem esforço, igual ao padrão do Manual.
Comportamento:
- R1 Dois rodapés (Início/Ajustes): isotipo oficial sozinho, centrado, 60px, faísca #D6540A só detalhe.
- R2 Frase "Valorizando cada momento." centrada, só nos rodapés (2 ocorrências).
- R3 Versão estática centrada 15px (≥14), visível sem login; CSS vale se o Worker reescrever logado.
- R4 Suporte existente (Instagram já publicado) centrado, alvo 52px, rotulado.
- R5 Papel #FFFCF5, marinho #091835, pouco dourado; zero #FBE5BF/#F6ECD8/#E3D9C4; palavra interna proibida fora da tela do cliente.
- R6 Olho ocultar valores não borra o isotipo; chave mascarada+olho, quadradinhos e login memorizado intactos.
Fora de escopo: código pago do Worker (F-001), dados/login/chave/preço, função nova.
Premissas: head main 25e1a3e v1.5.12 já tinha isotipo/frase/suporte; lacunas = versão 13.5px e blur do olho no isotipo.
Critérios de aceite:
- AC1 (R1/R2/R4): teste rodape-suporte-versao conta 2 de cada. Verificação: node --test.
- AC2 (R3/R5/R6): CSS 15px/centrado, grep sem bege nem palavra proibida no shell, seletor do olho isenta .footer-isotipo.
- AC3: testes do shell verdes em sandbox isolado; ao vivo cache v1-5-13 e sem app.js público (fetch).
Riscos: cache antigo no iPhone (mitiga bump de cache/?v=); Worker reescrever versão (CSS 15px cobre).
Rollback: reverter merge v1.5.13 na main e republicar gh-pages v1.5.12; dados locais intactos.
