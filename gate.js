/* Trava Salro — Vendas é app pago (decisão 2026-12-23, gate 2026-12-24).
   Mesmo padrão do Salário: quem comprou entra pela conta Salro (mesma conta
   do Manual, mesma origem — token em 'sm-conta'). Quem JÁ usa neste celular
   (dados salvos) continua entrando sem interrupção — a trava não quebra o
   casal nem apaga dado; só aviso discreto para ligar a conta. Visitante novo,
   sem dado e sem compra, vê Entrar sem senha / com senha / Comprar.
   O olho "Ocultar valores" nunca borra os campos da trava (regra 2026-12-24). */
(function () {
  'use strict';
  var API = 'https://salro-auth.salro.workers.dev';
  var PRODUTO = 'vendas';
  var NOME = 'Vendas';
  var abertoEm = Date.now();
  var CHAVES_DADOS = ['ven-state','ven-driveUrl','ven-decisoes-campanha'];

  var css = document.createElement('style');
  css.textContent =
    'html.salro-travado body>*:not(#salroTrava){visibility:hidden}' +
    '#salroTrava{position:fixed;inset:0;z-index:9999;background:#F7F9FC;color:#103F7D;' +
    'display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:20px 16px 40px;visibility:visible;font-family:system-ui,-apple-system,sans-serif}' +
    '.salroTravaCard{width:100%;max-width:420px;background:#fff;border:2px solid #D6540A;border-radius:20px;padding:22px;box-sizing:border-box}' +
    '.salroTravaOlho{margin:0;font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;color:#D6540A}' +
    '.salroTravaCard h2{margin:4px 0 2px;font-size:34px;color:#103F7D}' +
    '.salroTravaPreco{font-size:24px;font-weight:800;margin:6px 0;color:#091835}' +
    '.salroTravaPreco span{display:block;font-size:13px;font-weight:600;opacity:.75}' +
    '.salroTravaTexto,.salroTravaMotivo{font-size:16px;line-height:1.45;color:#091835}' +
    '.salroTravaMotivo{background:#FFF3E0;border:1px solid #D6540A;border-radius:12px;padding:10px 12px}' +
    '.salroTravaSecao{border:2px solid #E60012;border-radius:16px;padding:14px;margin-top:16px}' +
    '.salroTravaSecao h3{margin:0 0 4px;font-size:19px;color:#091835}' +
    '.salroTravaSecao p{margin:0;font-size:15px;line-height:1.45;color:#091835}' +
    '.salroTravaOu{text-align:center;font-weight:700;opacity:.6;margin:14px 0 0}' +
    '.salroTravaCard label{display:block;font-weight:700;margin:12px 0 0;color:#091835}' +
    '.salroTravaCard input{width:100%;box-sizing:border-box;margin-top:6px;padding:13px;font-size:17px;' +
    'border:1.5px solid #7FA6D6;border-radius:12px;background:#fff;color:#091835;' +
    '-webkit-text-fill-color:#091835;caret-color:#14509B;opacity:1;filter:none!important}' +
    '#salroTrava input:not([type="password"]){-webkit-text-security:none!important;text-security:none!important;filter:none!important}' +
    '#salroTrava input[type="password"]{-webkit-text-security:disc;text-security:disc;filter:none!important}' +
    '#salroTrava input:focus{outline:3px solid #D6540A;outline-offset:1px;border-color:#14509B;background:#fff}' +
    '.salroTravaMsg{min-height:22px;font-weight:700;color:#091835}' +
    '.salroTravaPrincipal,.salroTravaSecundario,.salroTravaComprar{display:block;width:100%;box-sizing:border-box;' +
    'text-align:center;padding:15px;margin-top:10px;border-radius:14px;font-size:17px;font-weight:800;cursor:pointer;text-decoration:none;font-family:inherit}' +
    '.salroTravaPrincipal{background:#14509B;color:#fff;border:0}' +
    '.salroTravaPrincipal:active,.salroTravaSecundario:active{outline:3px solid #E60012;outline-offset:2px}' +
    '.salroTravaSecundario{background:#fff;color:#14509B;border:2px solid #14509B}' +
    '.salroTravaComprar{background:#D6540A;color:#fff}' +
    '.salroTravaLink{display:block;margin:12px auto 0;background:none;border:0;color:#14509B;' +
    'font-size:16px;font-weight:700;text-decoration:underline;cursor:pointer;padding:8px;font-family:inherit}' +
    '.salroTravaRodape{font-size:13px;opacity:.75;text-align:center;margin-top:16px;color:#091835}' +
    '.salroAvisoConta{position:fixed;left:12px;right:12px;bottom:calc(76px + env(safe-area-inset-bottom));z-index:9998;' +
    'background:#103F7D;color:#fff;border-radius:14px;padding:12px 14px;display:flex;gap:10px;align-items:center;' +
    'font-size:14.5px;line-height:1.35;box-shadow:0 6px 24px rgba(0,0,0,.25);font-family:system-ui,-apple-system,sans-serif}' +
    '.salroAvisoConta span{flex:1}' +
    '.salroAvisoConta button{background:#fff;color:#103F7D;border:0;border-radius:10px;padding:8px 12px;font-weight:800;cursor:pointer;font-family:inherit}';
  (document.head || document.documentElement).appendChild(css);

  function tokenSalvo() {
    try {
      var c = JSON.parse(localStorage.getItem('sm-conta') || 'null');
      return c && c.token ? c : null;
    } catch (e) { return null; }
  }
  function jaUsaNesteCelular() {
    try {
      for (var i = 0; i < CHAVES_DADOS.length; i++) {
        var v = localStorage.getItem(CHAVES_DADOS[i]) || '';
        if (v.trim() && v !== '{}' && v !== '[]' && v !== 'null') return true;
      }
    } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
    return false;
  }
  /* Login só na primeira vez (2026-12-31): sessão neste aparelho
     (localStorage, token revogável no servidor — nunca a senha) e
     produtos já liberados lembrados para abrir sem internet/erro
     transitório. 401 apaga só o token; e-mail e liberados ficam. */
  function pedirPersistencia() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* opcional */ }
  }
  function salvarConta(email, token) {
    var atual = tokenSalvo();
    var liberados = (atual && atual.email === email && atual.liberados) ? atual.liberados : [];
    try { localStorage.setItem('sm-conta', JSON.stringify({ email: email, token: token, liberados: liberados })); } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
    pedirPersistencia();
  }
  function limparToken() {
    var atual = tokenSalvo();
    if (!atual) return;
    try { localStorage.setItem('sm-conta', JSON.stringify({ email: atual.email, liberados: atual.liberados || [] })); } catch (e) { /* segue */ }
  }
  function sessaoValidada() {
    var c = tokenSalvo();
    return !!(c && c.liberados && c.liberados.indexOf(PRODUTO) >= 0);
  }
  function liberar() {
    document.documentElement.classList.remove('salro-travado');
    var t = document.getElementById('salroTrava');
    if (t) t.remove();
    /* F-001: avisa o loader para buscar/executar o código após o login. */
    try { window.dispatchEvent(new CustomEvent('salro-liberado')); } catch (e) { /* navegador antigo: recarregar a página resolve */ }
  }
  /* F-001: o loader pede a trava quando o servidor nega o código (401/403).
     Trava mesmo com dados locais (reembolso/sem compra) — dados não são
     apagados, só o app não abre até entrar com a conta certa. */
  window.SalroGate = {
    mostrarTrava: function (motivo) {
      document.documentElement.classList.add('salro-travado');
      var aviso = document.getElementById('salroAvisoConta');
      if (aviso) aviso.remove();
      var atual = document.getElementById('salroTrava');
      if (atual && !motivo) return;
      if (atual) atual.remove();
      quandoPronto(function () { mostrarTrava(motivo || ''); });
    }
  };
  function quandoPronto(fn) {
    if (document.readyState !== 'loading') fn();
    else document.addEventListener('DOMContentLoaded', fn);
  }

  var conta = tokenSalvo();
  var existente = jaUsaNesteCelular();

  /* Link mágico aberto direto neste app (#acesso=...): troca por sessão. */
  var m = /[#&]acesso=([A-Za-z0-9_-]{20,128})/.exec(location.hash || '');
  if (m) {
    document.documentElement.classList.add('salro-travado');
    try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {/* navegação opcional falhou: a tela atual continua válida */}
    post('/conta/link-magico', { token: m[1] }).then(function (x) {
      if (x.status === 200 && x.d.token) { salvarConta(x.d.email, x.d.token); return confirmar(x.d.token); }
      return { ok: false, motivo: (x.d && x.d.erro) || 'Este link já foi usado ou venceu. Peça um novo abaixo.' };
    }).then(function (r) {
      if (r.ok) { liberar(); return; }
      if (existente) { liberar(); quandoPronto(avisoExistente); return; }
      quandoPronto(function () { mostrarTrava(r.motivo || ''); });
    }).catch(function () {
      if (existente) { liberar(); return; }
      quandoPronto(function () { mostrarTrava('Sem internet para conferir sua conta. Conecte e tente de novo.'); });
    });
    return;
  }

  if (existente && !conta) { quandoPronto(avisoExistente); return; }
  if (!conta && !existente) {
    document.documentElement.classList.add('salro-travado');
    quandoPronto(function () { mostrarTrava(''); });
    return;
  }
  document.documentElement.classList.add('salro-travado');
  confirmar(conta.token).then(function (r) {
    if (r.ok) { liberar(); return; }
    /* Sessão já validada antes: sem internet/erro transitório não pede
       login de novo; o servidor reconfere na próxima abertura online. */
    if (r.tipo === 'rede' && sessaoValidada()) { liberar(); return; }
    if (r.tipo === 'sessao') limparToken();
    if (existente) { liberar(); quandoPronto(avisoExistente); return; }
    quandoPronto(function () { mostrarTrava(r.motivo || 'Entre na conta Salro para usar o ' + NOME + '.'); });
  });

  function confirmar(token) {
    return fetch(API + '/conta/eu', { headers: { Authorization: 'Bearer ' + token } })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }, function () { return { status: r.status, d: {} }; }); })
      .then(function (x) {
        if (x.status === 401) return { ok: false, tipo: 'sessao', motivo: 'Sua sessão venceu. Entre de novo.' };
        if (x.status !== 200) return { ok: false, tipo: 'rede', motivo: 'Não deu para conferir agora. Tente de novo.' };
        var liberados = x.d.liberados || [];
        try { localStorage.setItem('sm-conta', JSON.stringify({ email: x.d.email, token: x.d.tokenNovo || token, liberados: liberados })); } catch (e) { /* segue */ }
        pedirPersistencia();
        if (liberados.indexOf(PRODUTO) >= 0) return { ok: true, tipo: 'ok', email: x.d.email };
        return { ok: false, tipo: 'sem-acesso', motivo: 'Esta conta ainda não tem o ' + NOME + ' liberado. Compre com o mesmo e-mail da conta, ou entre com o e-mail da compra.' };
      })
      .catch(function () { return { ok: false, tipo: 'rede', motivo: 'Sem internet para conferir sua conta.' }; });
  }
  function post(rota, b) {
    return fetch(API + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, d: d }; }); });
  }

  function avisoExistente() {
    try { if (sessionStorage.getItem('salro-aviso-conta-' + PRODUTO)) return; } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
    if (document.getElementById('salroAvisoConta')) return;
    var b = document.createElement('div');
    b.className = 'salroAvisoConta'; b.id = 'salroAvisoConta';
    b.innerHTML = '<span>Você já usa o ' + NOME + ' neste celular. Entre na conta Salro para manter seu acesso.</span>' +
      '<button type="button" id="salroAvisoEntrar">Entrar</button>' +
      '<button type="button" id="salroAvisoFechar" aria-label="Fechar aviso">✕</button>';
    document.body.appendChild(b);
    document.getElementById('salroAvisoFechar').onclick = function () {
      try { sessionStorage.setItem('salro-aviso-conta-' + PRODUTO, '1'); } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
      b.remove();
    };
    document.getElementById('salroAvisoEntrar').onclick = function () { b.remove(); mostrarTrava(''); };
  }

  function mostrarTrava(motivo) {
    if (document.getElementById('salroTrava')) return;
    var t = document.createElement('div');
    t.id = 'salroTrava';
    t.innerHTML =
      '<div class="salroTravaCard" role="dialog" aria-modal="true" aria-labelledby="salroTravaTitulo">' +
      '<p class="salroTravaOlho">App pago · conta Salro</p>' +
      '<h2 id="salroTravaTitulo">' + NOME + '</h2>' +
      '<p class="salroTravaPreco">R$ 97,40 <span>lançamento · liberado no e-mail da compra</span></p>' +
      '<p class="salroTravaTexto">Comprou? Entre com o e-mail da compra. Seus dados deste celular continuam aqui, do mesmo jeito.</p>' +
      (motivo ? '<p class="salroTravaMotivo">' + motivo + '</p>' : '') +
      '<div class="salroTravaSecao"><h3>1. Entrar sem senha</h3>' +
      '<p>Comprou o ' + NOME + '? É aqui. Digite o e-mail da compra e toque no botão: chega um link, você toca nele e já entra.</p>' +
      '<label>Seu e-mail da compra<input id="salroEmailLink" type="email" autocomplete="email" inputmode="email"></label>' +
      '<button type="button" class="salroTravaPrincipal" id="salroPedirLink">Receber link de entrada no e-mail</button></div>' +
      '<p class="salroTravaOu">ou</p>' +
      '<h3 style="margin:10px 0 0;font-size:19px;color:#091835">2. Entrar com senha</h3>' +
      '<label>E-mail<input id="salroEmail" type="email" autocomplete="email" inputmode="email"></label>' +
      '<label>Senha<input id="salroSenha" type="password" autocomplete="current-password"></label>' +
      '<input id="salroSite" name="site" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">' +
      '<p class="salroTravaMsg" id="salroMsg" role="status" aria-live="polite"></p>' +
      '<button type="button" class="salroTravaPrincipal" id="salroEntrar">Entrar</button>' +
      '<button type="button" class="salroTravaSecundario" id="salroCriar">Criar conta</button>' +
      '<button type="button" class="salroTravaLink" id="salroEsqueci">Esqueci minha senha</button>' +
      '<div id="salroReset" hidden><label>Código do e-mail (6 números)<input id="salroCodigo" inputmode="numeric" autocomplete="one-time-code"></label>' +
      '<label>Senha nova<input id="salroSenhaNova" type="password" autocomplete="new-password"></label>' +
      '<button type="button" class="salroTravaPrincipal" id="salroRedefinir">Salvar senha nova e entrar</button></div>' +
      '<a class="salroTravaComprar" href="https://salro.com.br/vendas/">Comprar o ' + NOME + '</a>' +
      '<p class="salroTravaRodape">Grátis só a Etapa 1 e o capítulo 1 do Manual. Salro — Valorizando cada momento.</p>' +
      '</div>';
    document.body.appendChild(t);
    var $ = function (id) { return document.getElementById(id); };
    try {
      var lembrada = JSON.parse(localStorage.getItem('sm-conta') || 'null');
      if (lembrada && lembrada.email) { $('salroEmailLink').value = lembrada.email; $('salroEmail').value = lembrada.email; }
    } catch (e) { /* sem e-mail lembrado: campos vazios */ }
    function msg(m2) { $('salroMsg').textContent = m2; }
    function corpo(extra) {
      var b = { email: $('salroEmail').value.trim().toLowerCase(), senha: $('salroSenha').value,
        armadilha: $('salroSite').value, tempoMs: Date.now() - abertoEm };
      for (var k in extra) b[k] = extra[k];
      return b;
    }
    function entrarCom(token, email) {
      salvarConta(email, token);
      return confirmar(token).then(function (r) {
        if (r.ok) { msg('Entrou ✓'); liberar(); }
        else msg(r.motivo);
      });
    }
    $('salroPedirLink').onclick = function () {
      var email = $('salroEmailLink').value.trim().toLowerCase();
      if (!email || email.indexOf('@') < 1) { msg('Digite seu e-mail da compra no campo acima, depois toque no botão.'); $('salroEmailLink').focus(); return; }
      msg('Um momento…');
      post('/conta/link-magico/pedir', { email: email, armadilha: $('salroSite').value, tempoMs: Date.now() - abertoEm })
        .then(function (x) { msg((x.d && x.d.aviso) || 'Se este e-mail tiver conta, o link chegou nele. Confira também o spam. Depois de tocar no link, volte aqui: você já entra.'); })
        .catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroEntrar').onclick = function () {
      msg('Um momento…');
      post('/conta/entrar', corpo()).then(function (x) {
        if (x.status !== 200) { msg(x.d.erro || 'Não deu. Confira e tente de novo.'); return; }
        entrarCom(x.d.token, x.d.email);
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroCriar').onclick = function () {
      msg('Um momento…');
      post('/conta/criar', corpo()).then(function (x) {
        if (x.status !== 201) { msg(x.d.erro || 'Não deu. Confira e tente de novo.'); return; }
        entrarCom(x.d.token, x.d.email);
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroEsqueci').onclick = function () {
      if (!$('salroEmail').value.trim()) { msg('Escreva seu e-mail primeiro, depois toque aqui.'); return; }
      post('/senha/esqueci', corpo()).then(function (x) {
        $('salroReset').hidden = false;
        msg(x.d.aviso || 'Se este e-mail tiver conta, o código chegou nele.');
      }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    $('salroRedefinir').onclick = function () {
      post('/senha/redefinir', corpo({ codigo: $('salroCodigo').value.trim(), senha: $('salroSenhaNova').value }))
        .then(function (x) {
          if (x.status !== 200) { msg(x.d.erro || 'Código não confere.'); return; }
          entrarCom(x.d.token, x.d.email);
        }).catch(function () { msg('Sem internet agora. Tente de novo daqui a pouco.'); });
    };
    try { $('salroEmailLink').focus(); } catch (e) {/* erro opcional ignorado de propósito: o fluxo principal segue */}
  }
})();
