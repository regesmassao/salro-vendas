'use strict';
/* Copiar acesso v1.5.7 (issue #13): botao com aviso, olho mantido,
   copia Salro Link so apos confirmacao, nunca loga a chave. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');

test('botao Copiar acesso avisa que inclui a chave', () => {
  assert.match(index, /id="driveCopyAccess"[^>]*>Copiar acesso \(inclui a chave\)<\/button>/);
  assert.match(index, /aria-label="Copiar acesso do Vendas \(inclui a chave secreta: cole só onde confiar\)"/);
  assert.match(index, /id="driveCopyMsg" aria-live="polite"/);
});

test('copia so apos confirmacao, sem console e com olho mantido', () => {
  const ini = index.indexOf('v1.5.7 copiar acesso');
  const trecho = index.slice(ini, index.indexOf('</script>', ini));
  assert.match(trecho, /window\.confirm\('Copiar acesso inclui a chave secreta/);
  assert.match(trecho, /navigator\.clipboard\.writeText\(texto\)/);
  assert.match(trecho, /input\.type=shown\?'text':'password'/);
  assert.doesNotMatch(trecho, /console\./);
});

test('cache v1-5-7 e F-001 intacto', () => {
  assert.match(sw, /salro-vendas-v1-5-7/);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
});
