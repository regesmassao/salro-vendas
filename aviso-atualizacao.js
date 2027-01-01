/* Aviso opcional de atualização — Vendas.
   Se sair uma versão nova, mostra um aviso no topo. Nunca força:
   a pessoa decide quando atualizar. Nunca apaga nem migra dados.
   Sem internet ou com erro de rede, fica em silêncio. */
(function () {
  'use strict';

  var VERSAO_ATUAL = '1.5.14';
  var PRODUTO = 'Vendas';
  var ACENTO = '#D6540A';
  var CHAVE_DISPENSA = 'salro-aviso-atualizacao-vendas';
  var TRES_DIAS_MS = 3 * 24 * 60 * 60 * 1000;
  var bannerMostrado = false;

  function partes(versao) {
    return String(versao || '')
      .replace(/^[vV]/, '')
      .split('.')
      .map(function (p) { return parseInt(p, 10) || 0; });
  }

  /* >0 se a > b, <0 se a < b, 0 se iguais. Compara número a número. */
  function compararVersoes(a, b) {
    var pa = partes(a);
    var pb = partes(b);
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var d = (pa[i] || 0) - (pb[i] || 0);
      if (d !== 0) return d;
    }
    return 0;
  }

  /* Mostra só se a remota for maior que a atual e a pessoa não tiver
     tocado em "Agora não" para esta versão (ou uma mais nova) há
     menos de 3 dias. Versão mais nova que a dispensada avisa de novo. */
  function deveMostrar(versaoRemota, versaoAtual, dispensa, agoraMs) {
    if (!versaoRemota || compararVersoes(versaoRemota, versaoAtual) <= 0) return false;
    if (dispensa && dispensa.versao && typeof dispensa.quando === 'number') {
      var dispensadaIgualOuMaior = compararVersoes(dispensa.versao, versaoRemota) >= 0;
      if (dispensadaIgualOuMaior && (agoraMs - dispensa.quando) < TRES_DIAS_MS) return false;
    }
    return true;
  }

  function lerDispensa() {
    try {
      var bruto = window.localStorage.getItem(CHAVE_DISPENSA);
      return bruto ? JSON.parse(bruto) : null;
    } catch (e) {
      return null;
    }
  }

  function guardarDispensa(versaoRemota) {
    try {
      window.localStorage.setItem(
        CHAVE_DISPENSA,
        JSON.stringify({ versao: versaoRemota, quando: Date.now() })
      );
    } catch (e) { /* sem armazenamento: só esconde desta vez */ }
  }

  function mostrarBanner(versaoRemota) {
    if (bannerMostrado || !document.body) return;
    bannerMostrado = true;

    var banner = document.createElement('div');
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.setAttribute('aria-label', 'Aviso de versão nova do ' + PRODUTO);
    banner.style.cssText =
      'position:fixed;top:0;left:0;right:0;z-index:2147483647;' +
      'background:#FFFCF5;color:#091835;' +
      'border-bottom:4px solid ' + ACENTO + ';' +
      'box-shadow:0 4px 18px rgba(9,24,53,.25);' +
      'padding:16px;font-family:system-ui,-apple-system,sans-serif;';

    var titulo = document.createElement('p');
    titulo.textContent = 'Tem uma versão nova do ' + PRODUTO;
    titulo.style.cssText = 'margin:0 0 6px;font-size:20px;font-weight:700;line-height:1.3;';

    var texto = document.createElement('p');
    texto.textContent =
      'Versão ' + versaoRemota + ' já está pronta. Atualizar é grátis e seus dados ' +
      'continuam salvos neste aparelho. Você decide: nada muda se esperar.';
    texto.style.cssText = 'margin:0 0 14px;font-size:17px;line-height:1.45;';

    var linha = document.createElement('div');
    linha.style.cssText = 'display:flex;gap:12px;flex-wrap:wrap;';

    function botao(rotulo, principal) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = rotulo;
      b.style.cssText =
        'min-height:52px;flex:1 1 160px;padding:12px 18px;' +
        'font-size:18px;font-weight:700;border-radius:14px;cursor:pointer;' +
        (principal
          ? 'background:#091835;color:#FFFCF5;border:2px solid #091835;'
          : 'background:#FFFCF5;color:#091835;border:2px solid #091835;');
      return b;
    }

    var btnAtualizar = botao('Atualizar agora', true);
    btnAtualizar.addEventListener('click', function () {
      try {
        var url = new URL(window.location.href);
        url.searchParams.set('atualizado', versaoRemota);
        window.location.href = url.toString();
      } catch (e) {
        window.location.reload();
      }
    });

    var btnAgoraNao = botao('Agora não', false);
    btnAgoraNao.addEventListener('click', function () {
      guardarDispensa(versaoRemota);
      if (banner.parentNode) banner.parentNode.removeChild(banner);
      bannerMostrado = false;
    });

    linha.appendChild(btnAtualizar);
    linha.appendChild(btnAgoraNao);
    banner.appendChild(titulo);
    banner.appendChild(texto);
    banner.appendChild(linha);
    document.body.appendChild(banner);
  }

  function verificar() {
    if (typeof fetch !== 'function') return;
    fetch('./versao.json?t=' + Date.now(), { cache: 'no-store' })
      .then(function (resp) { return resp && resp.ok ? resp.json() : null; })
      .then(function (dados) {
        if (!dados || !dados.versao) return;
        if (deveMostrar(dados.versao, VERSAO_ATUAL, lerDispensa(), Date.now())) {
          mostrarBanner(String(dados.versao).replace(/^[vV]/, ''));
        }
      })
      .catch(function () { /* rede falhou: silêncio, nada muda */ });
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      VERSAO_ATUAL: VERSAO_ATUAL,
      PRODUTO: PRODUTO,
      CHAVE_DISPENSA: CHAVE_DISPENSA,
      compararVersoes: compararVersoes,
      deveMostrar: deveMostrar
    };
  }

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', verificar);
    } else {
      verificar();
    }
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') verificar();
    });
    window.setInterval(verificar, 30 * 60 * 1000);
  }
})();
