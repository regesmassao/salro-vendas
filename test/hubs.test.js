'use strict';
/* Teste de hubs (understand 2026-12-24): os arquivos que tudo aponta.
   Se um hub some/renomeia, o app quebra inteiro — este teste pega antes.
   Rodar: node --test test/hubs.test.js (sem dependencia nova) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const HUBS = ["index.html", "app.js", "gate.js", "styles.css", "manifest.webmanifest"];
const existe = (p) => fs.existsSync(path.join(raiz, p));

test('hubs Vendas: arquivos centrais existem e nao estao vazios', () => {
  for (const h of HUBS) {
    assert.ok(existe(h), 'hub sumiu: ' + h);
    assert.ok(fs.statSync(path.join(raiz, h)).size > 0, 'hub vazio: ' + h);
  }
});

test('hubs: toda referencia local do index.html resolve', () => {
  const html = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  for (const r of refs) {
    if (/^(https?:|data:|#|mailto:|tel:|shortcuts:)/.test(r)) continue;
    const limpo = r.split('?')[0].split('#')[0].replace(/^\.\//, '');
    if (!limpo) continue;
    assert.ok(existe(limpo), 'index aponta pra arquivo que nao existe: ' + r);
  }
});

test('hubs: service worker so cacheia arquivo que existe', () => {
  if (!existe('sw.js')) return;
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  const refs = [...sw.matchAll(/['"](\.?\/?[\w./-]+\.(?:js|css|html|png|svg|webmanifest|json))['"]/g)].map((m) => m[1]);
  for (const r of refs) {
    const limpo = r.replace(/^\.\//, '');
    assert.ok(existe(limpo), 'sw cacheia arquivo que nao existe: ' + r);
  }
});

test('hubs: icones do manifest existem', () => {
  const nome = HUBS.find((h) => /manifest/.test(h));
  if (!nome) return;
  const man = JSON.parse(fs.readFileSync(path.join(raiz, nome), 'utf8'));
  for (const ic of man.icons || []) {
    const limpo = String(ic.src).split('?')[0].replace(/^\.\//, '');
    if (/^(https?:|data:)/.test(limpo)) continue;
    assert.ok(existe(limpo), 'icone do manifest nao existe: ' + ic.src);
  }
});
