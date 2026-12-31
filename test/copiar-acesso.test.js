'use strict';
/* Guarda v1.5.7 (issue #12): botao Copiar acesso em Ajustes -> Nuvem.
   Copia link + chave (ou so um) sem mostrar a chave, sem console e com
   aviso de que inclui a chave secreta. Rodar:
   node --test test/copiar-acesso.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const raiz = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(raiz, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
const manifest = fs.readFileSync(path.join(raiz, 'manifest.webmanifest'), 'utf8');

test('botoes copiar acesso/link/chave com aviso claro', () => {
  assert.match(index, /<button id="driveCopyAccess"[^>]*>📋 Copiar acesso \(link \+ chave\)<\/button>/);
  assert.match(index, /<button id="driveCopyUrl"[^>]*>Copiar só o link<\/button>/);
  assert.match(index, /<button id="driveCopyKey"[^>]*>Copiar só a chave<\/button>/);
  assert.match(index, /incluem a <strong>chave secreta<\/strong>: trate como senha/);
  assert.match(index, /Cole só na <strong>sua Central<\/strong>/);
  assert.match(index, /id="driveCopyStatus" aria-live="polite"/);
  const m = index.match(/<input id="driveKey"[^>]*>/);
  assert.match(m[0], /type="password"/);
});

test('cache/manifest na versao nova, absoluto, sem app.js (F-001)', () => {
  assert.match(sw, /salro-vendas-v1-5-7/);
  assert.match(manifest, /\/salro-vendas\/icon-192\.png\?v=1\.5\.7/);
  assert.match(manifest, /"start_url": "\/salro-vendas\/"/);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
  assert.doesNotMatch(index, /console\./);
});

function montarDom(clipboardOk) {
  const els = {};
  function el(id) {
    return els[id] || (els[id] = {
      id, value: '', type: id === 'driveKey' ? 'password' : 'text',
      textContent: '', innerHTML: '', style: {}, listeners: {},
      setAttribute() {}, addEventListener(ev, fn) { this.listeners[ev] = fn; },
      select() {}, setSelectionRange() {},
    });
  }
  ['driveKey', 'driveKeyToggle', 'driveSave', 'driveUrl',
   'driveCopyAccess', 'driveCopyUrl', 'driveCopyKey', 'driveCopyStatus'].forEach(el);
  const copiado = [];
  const sandbox = {
    document: {
      getElementById: el,
      addEventListener() {},
      createElement: () => el('ta-' + Math.random()),
      body: { appendChild() {}, removeChild() {} },
      execCommand: () => true,
      hidden: false,
    },
    navigator: clipboardOk
      ? { clipboard: { writeText: (t) => { copiado.push(t); return Promise.resolve(); } } }
      : {},
    console: { log() { throw new Error('console proibido'); } },
  };
  const ini = index.lastIndexOf('<script>');
  const codigo = index.slice(ini + '<script>'.length, index.indexOf('</script>', ini));
  vm.runInNewContext(codigo, sandbox);
  return { els, copiado };
}

test('copiar acesso copia link + chave e re-mascara, sem mostrar', async () => {
  const { els, copiado } = montarDom(true);
  els.driveUrl.value = 'https://script.google.com/macros/s/EXEMPLO/exec';
  els.driveKey.value = 'chave-ficticia-de-teste';
  els.driveKey.type = 'text'; /* estava mostrando: copiar esconde de novo */
  els.driveCopyAccess.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(copiado, [
    'Link do script: https://script.google.com/macros/s/EXEMPLO/exec\n' +
    'Chave secreta: chave-ficticia-de-teste',
  ]);
  assert.equal(els.driveKey.type, 'password');
  assert.match(els.driveCopyStatus.textContent, /Acesso copiado/);
  assert.doesNotMatch(els.driveCopyStatus.textContent, /chave-ficticia/);
});

test('copiar so a chave / so o link (campos separados da Central)', async () => {
  const { els, copiado } = montarDom(true);
  els.driveUrl.value = 'https://script.google.com/macros/s/EXEMPLO/exec';
  els.driveKey.value = 'chave-ficticia-de-teste';
  els.driveCopyKey.listeners.click();
  els.driveCopyUrl.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(copiado, [
    'chave-ficticia-de-teste',
    'https://script.google.com/macros/s/EXEMPLO/exec',
  ]);
});

test('sem link/chave nao copia nada e avisa; fallback sem clipboard', async () => {
  const vazio = montarDom(true);
  vazio.els.driveCopyAccess.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(vazio.copiado, []);
  assert.match(vazio.els.driveCopyStatus.textContent, /Falta o link ou a chave/);

  const semClip = montarDom(false);
  semClip.els.driveKey.value = 'chave-ficticia-de-teste';
  semClip.els.driveCopyKey.listeners.click();
  await new Promise((r) => setImmediate(r));
  assert.match(semClip.els.driveCopyStatus.textContent, /Chave copiada/);
});
