# AGENTS.md — Salro Vendas

Padrão da casa (o mesmo do salro-site):
- Tarefa vira issue; mudança vai em PR citando a issue; deploy só depois de teste.
- Dados do casal são sagrados: quem já tem dados neste aparelho entra direto;
  nunca apagar/migrar dado local sem backup e teste. Gate pago = conta Salro
  (mesma do Manual), libera só o produto comprado, acesso antiburro por
  link no e-mail da compra.
- ¥ e R$ sempre separados, nunca somados nem convertidos sem taxa declarada.
  Estimativa sempre rotulada ESTIMATIVA. % em todo rateio de dinheiro.
- Olho "Ocultar valores" borra só números — nunca campo de e-mail/senha.
- Motion 100–350ms, sem bounce, transform/opacity, prefers-reduced-motion.
- Sem console.log em produção, sem catch vazio (comentar o porquê), sem TODO
  solto (vira issue). Segredo nunca no repo — fica no Cloudflare.
- Rodar antes de publicar: node --test test/untangle-minimo.test.js


## Continuidade entre sessões e IAs (obrigatório)

Antes de qualquer tarefa neste repositório — incluindo investigação, planeamento ou criação — lê `AI_PROJECT_MEMORY.md` e cumpre o protocolo central aí indicado. Confirma o estado vivo no GitHub, incluindo branch/commit, issues e PRs relevantes e checks/workflows recentes; inspecciona os logs de falhas relevantes e identifica bloqueios antes de implementar. Reconcilia o estado central com evidência actual, segue todas as restrições acima e, no fim, actualiza o `STATUS.md` central com resultados verificáveis. Se não houver acesso à memória ou aos logs necessários, informa o utilizador e pede acesso/conteúdo; não afirmes verificações que não fizeste.
