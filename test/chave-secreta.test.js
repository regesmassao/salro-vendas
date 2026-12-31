'use strict';
/* Guarda v1.5.12: a chave secreta da nuvem (Ajustes -> Nuvem) nunca aparece
   escrita na tela. Rodar: node --test test/chave-secreta.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');

test('campo da chave secreta e type=password com autocomplete off', () => {
  const m = index.match(/<input id="driveKey"[^>]*>/);
  assert.ok(m, 'input driveKey existe');
  assert.match(m[0], /type="password"/);
  assert.match(m[0], /autocomplete="off"/);
  assert.doesNotMatch(m[0], /type="text"/);
});

test('olho mostrar/ocultar rotulado e acessivel ao lado do campo', () => {
  const m = index.match(/<button id="driveKeyToggle"[^>]*>([\s\S]*?)<\/button>/);
  assert.ok(m, 'botao driveKeyToggle existe');
  assert.match(m[0], /type="button"/);
  assert.match(m[0], /aria-controls="driveKey"/);
  assert.match(m[0], /aria-pressed="false"/);
  assert.match(m[0], /aria-label="Mostrar a chave secreta"/);
  assert.match(m[1], /<span>Mostrar<\/span>/);
  assert.match(index, /<label for="driveKey">Chave secreta<\/label>/);
});

test('olho alterna so o type; valor so e lido no toque de copiar', () => {
  const ini = index.indexOf('olho mostrar/ocultar.');
  assert.ok(ini > 0, 'script da chave secreta existe');
  const trecho = index.slice(ini, index.indexOf('</script>', ini));
  assert.match(trecho, /input\.type=shown\?'text':'password'/);
  const olho = trecho.slice(0, trecho.indexOf('Quadradinhos copiar/colar'));
  assert.doesNotMatch(olho, /\.value/);
  assert.doesNotMatch(trecho, /console\./);
  assert.match(trecho, /visibilitychange/);
});

test('cache do shell na versao nova e sem app.js pago no repo (F-001)', () => {
  assert.match(sw, /salro-vendas-v1-5-12/);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
});
