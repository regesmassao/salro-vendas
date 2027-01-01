'use strict';
/* Login só na primeira vez (2026-12-31, issue #10): sessão validada é
   honrada offline/erro transitório, 401 limpa o token, manifest/index/SW
   absolutos para a Tela de Início, SW registrado pelo shell, F-001
   intacto. Rodar: node --test test/login-persistente.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const ler = (p) => fs.readFileSync(path.join(raiz, p), 'utf8');

test('sessao: liberados lembrados, rede honra validada, 401 limpa token', () => {
  const g = ler('gate.js');
  assert.match(g, /liberados/);
  assert.match(g, /tipo: 'rede'/);
  assert.match(g, /r\.tipo === 'rede' && sessaoValidada\(\)/);
  assert.match(g, /r\.tipo === 'sessao'\) limparToken\(\)/);
  assert.match(g, /navigator\.storage\.persist/);
  assert.doesNotMatch(g, /console\./);
});

test('manifest absoluto: id/start_url/scope/icones em /salro-vendas/', () => {
  const man = JSON.parse(ler('manifest.webmanifest'));
  assert.equal(man.id, '/salro-vendas/');
  assert.equal(man.start_url, '/salro-vendas/');
  assert.equal(man.scope, '/salro-vendas/');
  for (const ic of man.icons) assert.match(ic.src, /^\/salro-vendas\/icon[-\w.]*\?v=1\.5\.13$/);
  const html = ler('index.html');
  assert.match(html, /href="\/salro-vendas\/manifest\.webmanifest\?v=1\.5\.13"/);
  assert.match(html, /href="\/salro-vendas\/icon-180\.png\?v=1\.5\.13"/);
  assert.match(html, /apple-mobile-web-app-title" content="Salro Vendas"/);
});

test('SW registrado pelo shell no escopo absoluto; cache v1-5-13; F-001', () => {
  const html = ler('index.html');
  assert.match(html, /serviceWorker\.register\(_prod\?'\/salro-vendas\/sw\.js'/);
  assert.match(html, /scope:'\/salro-vendas\/'/);
  const sw = ler('sw.js');
  assert.match(sw, /salro-vendas-v1-5-14/);
  assert.match(sw, /'\/salro-vendas\/index\.html'/);
  assert.doesNotMatch(sw, /'\.\//);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
});
