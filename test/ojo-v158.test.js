'use strict';
/* OJO v1.5.8 (2026-12-31, issue #16): hero benefício gigante, papel
   #FFFCF5, marinho + Laranja #D6540A (nunca pinta valor), fonte/toque
   maiores, Início curto (atalhos 104px + painéis toque-abre), zero
   função removida. Rodar: node --test test/ojo-v158.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');
const css = ler('styles.css');
const html = ler('index.html');

test('hero gigante: lucro clamp 44-56px/850, faixa laranja 4px, papel', () => {
  assert.match(css, /--papel-fundo: #FFFCF5/);
  assert.match(css, /--acento-do-app: #D6540A/);
  assert.match(css, /\.hero-card \{[^}]*border-top: 4px solid var\(--acento-do-app\)/);
  assert.match(css, /\.hero-result \{ font-size: clamp\(44px, 13vw, 56px\); font-weight: 850/);
  assert.match(html, /O negócio se paga hoje\? · lucro do dia/);
  assert.match(html, /id="heroResultado"/);
});

test('dinheiro: verde so total positivo, vermelho negativo, acento fora', () => {
  assert.match(css, /--saldo-positivo-sobre-marinho: #4ADE80/);
  assert.match(css, /--valor-negativo-sobre-marinho: #F87171/);
  assert.match(css, /\.hero-result\.mpos \{ color: var\(--saldo-positivo-sobre-marinho\)/);
  assert.match(css, /\.hero-result\.mneg \{ color: var\(--valor-negativo-sobre-marinho\)/);
  assert.doesNotMatch(css, /\.hero-result[^{]*\{[^}]*--acento-do-app/);
  assert.doesNotMatch(css, /(--[\w-]+):\s*var\(\1\)/, 'sem token autorreferente');
});

test('fonte/toque maiores: base 17, botao 58, campo 52, abas 68, olho 48', () => {
  assert.match(css, /body \{\n  margin: 0;\n  font-size: 17px/);
  assert.match(css, /button\.big \{[^}]*min-height: 58px/);
  assert.match(css, /input, select, textarea \{\n  width: 100%; min-height: 52px/);
  assert.match(css, /\.tabbar button \{[^}]*min-height: 68px/);
  assert.match(css, /\.tabbar button\.on::before/);
  assert.match(html, /\.salro-eye-btn\{[^}]*min-height:48px/);
});

test('Inicio curto: 4 atalhos 104px + paineis toque-abre preservados', () => {
  assert.match(css, /\.janelinha \{[^}]*min-height: 104px/);
  for (const painel of ['painel', 'campanhas', 'produtos', 'repasse', 'ultimas']) {
    assert.match(html, new RegExp('data-home-panel="' + painel + '"'), painel);
    assert.match(html, new RegExp('data-panel="' + painel + '"'), painel);
  }
  for (const id of ['heroDia', 'decisoesHome', 'kpiLucroApos', 'monthBars', 'byCampaign', 'payoutList', 'lastSales']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
});

test('zero funcao removida: abas, nuvem, backup, fab e olho intactos', () => {
  for (const id of ['tab-home', 'tab-vendas', 'tab-anuncios', 'tab-despesas', 'tab-ajustes',
    'driveUrl', 'driveKey', 'driveKeyToggle', 'driveUrlCopy', 'driveUrlPaste', 'driveKeyCopy', 'driveKeyPaste',
    'driveUp', 'driveDown', 'btnExport', 'btnImport', 'btnExportExcel', 'fabPlus', 'syncPill']) {
    assert.match(html, new RegExp('id="' + id + '"'), id);
  }
  assert.match(html, /<input id="driveKey"[^>]*type="password"/);
  assert.match(html, /salro-valores-ocultos/);
});

test('versao 1.5.13: cache, manifest absoluto, F-001 sem app.js', () => {
  assert.match(ler('sw.js'), /salro-vendas-v1-5-13/);
  const man = JSON.parse(ler('manifest.webmanifest'));
  assert.equal(man.id, '/salro-vendas/');
  assert.equal(man.scope, '/salro-vendas/');
  for (const ic of man.icons) assert.match(ic.src, /^\/salro-vendas\/icon[-\w.]*\?v=1\.5\.13$/);
  assert.match(html, /styles\.css\?v=1\.5\.13/);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
  assert.doesNotMatch(html + css, /console\./);
});
