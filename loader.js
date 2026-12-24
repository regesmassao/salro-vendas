/* Salro Vendas — loader (F-001, 2026-12-25).
   O código pago (app.js) não mora mais no GitHub Pages: ele vem do Worker
   (GET /codigo/vendas) só para quem comprou, é dono ou família. Este arquivo
   é o shell público que substitui o <script src="app.js"> no index.html.

   Regras:
   - Com token: busca o código; sucesso guarda cache local e executa.
   - 401/403 (sessão vencida / sem compra / reembolso): apaga o cache,
     NÃO executa e pede a trava ao gate — mesmo com dados locais.
   - Sem internet (erro de rede/timeout/5xx) com cache: executa o cache.
     É o offline do casal: dados intactos, app abre.
   - Sem token, com cache e com dados locais: executa o cache (transição
     do casal); o gate já mostra o aviso para ligar a conta.
   - Sem token e sem cache: não executa; o gate mostra a trava.
   - Depois do login, o gate dispara 'salro-liberado' e tentamos de novo.

   Execução via Blob + <script>: o index não tem CSP hoje; se um dia tiver,
   basta script-src blob: (Function/eval exigiriam 'unsafe-eval', pior).
   Blob também mantém stack trace legível com sourceURL. */
(function () {
  'use strict';
  var API = 'https://salro-auth.salro.workers.dev';
  var PRODUTO = 'vendas';
  var CHAVE_CACHE = 'salro-codigo-vendas';
  var CHAVES_DADOS = ['ven-state', 'ven-driveUrl', 'ven-decisoes-campanha'];
  var executado = false;
  var tentando = false;
  var timerCarregando = null;

  function tokenSalvo() {
    try {
      var c = JSON.parse(localStorage.getItem('sm-conta') || 'null');
      return c && c.token ? c.token : null;
    } catch (e) { return null; }
  }
  function temDadosLocais() {
    try {
      for (var i = 0; i < CHAVES_DADOS.length; i++) {
        var v = localStorage.getItem(CHAVES_DADOS[i]) || '';
        if (v.trim() && v !== '{}' && v !== '[]' && v !== 'null') return true;
      }
    } catch (e) { /* armazenamento indisponível: trata como sem dados */ }
    return false;
  }
  function lerCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CHAVE_CACHE) || 'null');
      return c && typeof c.codigo === 'string' && c.codigo ? c : null;
    } catch (e) { return null; }
  }
  function guardarCache(versao, codigo) {
    try {
      localStorage.setItem(CHAVE_CACHE, JSON.stringify({
        versao: versao || '', codigo: codigo, salvoEm: Date.now()
      }));
    } catch (e) { /* sem espaço no aparelho: executa mesmo assim, só sem cache */ }
  }
  function apagarCache() {
    try { localStorage.removeItem(CHAVE_CACHE); } catch (e) { /* segue */ }
  }

  function mostrarCarregando() {
    if (document.getElementById('salroCarregando')) return;
    var d = document.createElement('div');
    d.id = 'salroCarregando';
    d.setAttribute('role', 'status');
    d.textContent = 'Carregando o Vendas…';
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom));' +
      'z-index:9997;background:#103F7D;color:#fff;border-radius:14px;padding:12px 14px;text-align:center;' +
      'font:600 15px system-ui,-apple-system,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)';
    (document.body || document.documentElement).appendChild(d);
  }
  function esconderCarregando() {
    if (timerCarregando) { clearTimeout(timerCarregando); timerCarregando = null; }
    var d = document.getElementById('salroCarregando');
    if (d) d.remove();
  }
  /* Só aparece se demorar: nada de poluição visual no caminho rápido. */
  function agendarCarregando() {
    if (!timerCarregando) timerCarregando = setTimeout(mostrarCarregando, 1200);
  }

  function pedirTrava(motivo) {
    esconderCarregando();
    if (window.SalroGate && window.SalroGate.mostrarTrava) {
      window.SalroGate.mostrarTrava(motivo || '');
    }
  }

  function executar(codigo) {
    if (executado) return;
    executado = true;
    esconderCarregando();
    var url = URL.createObjectURL(new Blob(
      [codigo + '\n//# sourceURL=salro-vendas-app.js'],
      { type: 'text/javascript' }
    ));
    var s = document.createElement('script');
    s.src = url;
    s.onload = function () { URL.revokeObjectURL(url); };
    s.onerror = function () {
      URL.revokeObjectURL(url);
      executado = false;
      pedirTrava('Não deu para abrir o Vendas agora. Feche e abra de novo; se continuar, fale com o suporte.');
    };
    (document.body || document.documentElement).appendChild(s);
  }

  function tentar() {
    if (executado || tentando) return;
    var token = tokenSalvo();
    var cache = lerCache();

    if (!token) {
      if (cache && temDadosLocais()) { executar(cache.codigo); return; }
      /* Sem código para executar: a trava é o caminho (login ou compra).
         Com dados locais é o casal em transição: explica, dados intactos. */
      pedirTrava(temDadosLocais()
        ? 'Entre na conta Salro para carregar o Vendas neste celular. Seus dados continuam aqui, do mesmo jeito.'
        : '');
      return;
    }

    tentando = true;
    agendarCarregando();
    var controle = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timerAbort = controle ? setTimeout(function () { controle.abort(); }, 15000) : null;

    fetch(API + '/codigo/' + PRODUTO, {
      headers: { Authorization: 'Bearer ' + token },
      signal: controle ? controle.signal : undefined
    }).then(function (r) {
      if (timerAbort) clearTimeout(timerAbort);
      if (r.status === 401 || r.status === 403) {
        /* Negado pelo servidor: código guardado não roda mais neste aparelho. */
        apagarCache();
        tentando = false;
        pedirTrava(r.status === 401
          ? 'Sua sessão venceu. Entre de novo para abrir o Vendas.'
          : 'Esta conta não tem o Vendas liberado. Entre com o e-mail da compra, ou compre abaixo.');
        return null;
      }
      if (!r.ok) throw new Error('http ' + r.status);
      return r.json();
    }).then(function (d) {
      if (!d) return; /* 401/403 já tratados acima */
      tentando = false;
      if (!d || typeof d.codigo !== 'string' || !d.codigo ||
          (d.app && d.app !== PRODUTO)) throw new Error('resposta inválida');
      guardarCache(d.versao, d.codigo);
      executar(d.codigo);
    }).catch(function () {
      /* Sem internet / timeout / servidor fora: cache salva o offline. */
      if (timerAbort) clearTimeout(timerAbort);
      tentando = false;
      var c = lerCache();
      if (c) { executar(c.codigo); return; }
      pedirTrava('Sem internet para carregar o Vendas agora. Conecte e abra de novo.');
    });
  }

  /* Login feito na trava (ou link mágico): tenta carregar de novo. */
  window.addEventListener('salro-liberado', tentar);
  tentar();
})();
