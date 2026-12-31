'use strict';
/* Guarda v1.5.10: quadradinhos copiar/colar ao lado de CADA campo da
   nuvem (link e chave), sem botao gigante. Copia/cola so aquele campo,
   chave mascarada+olho, aviso de senha, sem console. Rodar:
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

test('quadradinhos pequenos rotulados por campo; sem botao gigante', () => {
  for (const [id, label, word] of [
    ['driveUrlCopy', 'Copiar o link do script', 'Copiar'],
    ['driveUrlPaste', 'Colar no link do script', 'Colar'],
    ['driveKeyCopy', 'Copiar a chave secreta', 'Copiar'],
    ['driveKeyPaste', 'Colar na chave secreta', 'Colar'],
  ]) {
    const m = index.match(new RegExp(`<button id="${id}"[^>]*>[\\s\\S]*?</button>`));
    assert.ok(m, id);
    assert.match(m[0], /class="mini-copy"/);
    assert.match(m[0], new RegExp(`aria-label="${label}"`));
    assert.match(m[0], new RegExp(`title="${label}"`));
    assert.match(m[0], new RegExp(`<span>${word}</span>`));
    assert.doesNotMatch(m[0], /class="[^"]*\bbig\b/);
  }
  /* icone de copiar = dois quadradinhos sobrepostos */
  assert.match(index, /<rect x="9" y="9" width="11" height="11" rx="2"\/>/);
  assert.doesNotMatch(index, /driveCopyAccess|driveCopyUrl|driveCopyKey/);
  assert.doesNotMatch(index, /Copiar acesso|Copiar só o link|Copiar só a chave/);
  assert.match(index, /\.mini-copy\{[^}]*width:44px/);
  assert.match(index, /Copiar a <strong>chave secreta<\/strong> é copiar uma senha/);
  assert.match(index, /id="driveCopyStatus" aria-live="polite"/);
  const key = index.match(/<input id="driveKey"[^>]*>/);
  assert.match(key[0], /type="password"/);
  assert.match(index, /id="driveKeyToggle"[^>]*aria-label="Mostrar a chave secreta"/);
});

test('cache/manifest na versao nova, absoluto, sem app.js (F-001)', () => {
  assert.match(sw, /salro-vendas-v1-5-10/);
  assert.match(manifest, /\/salro-vendas\/icon-192\.png\?v=1\.5\.10/);
  assert.match(manifest, /"start_url": "\/salro-vendas\/"/);
  assert.equal(fs.existsSync(path.join(raiz, 'app.js')), false);
  assert.doesNotMatch(index, /console\./);
});

function montarDom(clip) {
  const els = {};
  function el(id) {
    return els[id] || (els[id] = {
      id, value: '', type: id === 'driveKey' ? 'password' : 'text',
      textContent: '', innerHTML: '', style: {}, listeners: {},
      setAttribute() {}, addEventListener(ev, fn) { this.listeners[ev] = fn; },
      select() {}, setSelectionRange() {}, focus() { this.focused = true; },
      dispatchEvent() { return true; },
    });
  }
  ['driveKey', 'driveKeyToggle', 'driveSave', 'driveUrl',
   'driveUrlCopy', 'driveUrlPaste', 'driveKeyCopy', 'driveKeyPaste',
   'driveCopyStatus'].forEach(el);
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
    navigator: clip === 'ok'
      ? { clipboard: {
          writeText: (t) => { copiado.push(t); return Promise.resolve(); },
          readText: () => Promise.resolve(clip === 'ok' ? sandbox._colar : ''),
        } }
      : {},
    Event: class { constructor(type) { this.type = type; } },
    console: { log() { throw new Error('console proibido'); } },
    _colar: '',
  };
  const ini = index.lastIndexOf('<script>');
  const codigo = index.slice(ini + '<script>'.length, index.indexOf('</script>', ini));
  vm.runInNewContext(codigo, sandbox);
  return { els, copiado, sandbox };
}
const tick = () => new Promise((r) => setImmediate(r));

test('copiar copia SO aquele campo e re-mascara, sem mostrar', async () => {
  const { els, copiado } = montarDom('ok');
  els.driveUrl.value = 'https://script.google.com/macros/s/EXEMPLO/exec';
  els.driveKey.value = 'chave-ficticia-de-teste';
  els.driveKey.type = 'text';
  els.driveKeyCopy.listeners.click();
  await tick();
  assert.deepEqual(copiado, ['chave-ficticia-de-teste']);
  assert.equal(els.driveKey.type, 'password');
  assert.match(els.driveCopyStatus.textContent, /Chave copiada/);
  assert.match(els.driveCopyStatus.textContent, /Trate como senha/);
  assert.doesNotMatch(els.driveCopyStatus.textContent, /chave-ficticia/);
  els.driveUrlCopy.listeners.click();
  await tick();
  assert.deepEqual(copiado, [
    'chave-ficticia-de-teste',
    'https://script.google.com/macros/s/EXEMPLO/exec',
  ]);
});

test('colar cola SO naquele campo, re-mascara e pede Salvar', async () => {
  const { els, sandbox } = montarDom('ok');
  els.driveUrl.value = 'link-antigo';
  sandbox._colar = '  chave-colada-ficticia  ';
  els.driveKey.type = 'text';
  els.driveKeyPaste.listeners.click();
  await tick();
  assert.equal(els.driveKey.value, 'chave-colada-ficticia');
  assert.equal(els.driveUrl.value, 'link-antigo');
  assert.equal(els.driveKey.type, 'password');
  assert.match(els.driveCopyStatus.textContent, /Colado só no campo da chave/);
  assert.match(els.driveCopyStatus.textContent, /Salvar link e chave/);
  assert.doesNotMatch(els.driveCopyStatus.textContent, /chave-colada/);
  sandbox._colar = 'https://script.google.com/macros/s/NOVO/exec';
  els.driveUrlPaste.listeners.click();
  await tick();
  assert.equal(els.driveUrl.value, 'https://script.google.com/macros/s/NOVO/exec');
  assert.equal(els.driveKey.value, 'chave-colada-ficticia');
});

test('vazio nao copia; sem clipboard: fallback copia e colar orienta', async () => {
  const vazio = montarDom('ok');
  vazio.els.driveUrlCopy.listeners.click();
  await tick();
  assert.deepEqual(vazio.copiado, []);
  assert.match(vazio.els.driveCopyStatus.textContent, /Falta o link/);

  const semClip = montarDom('sem');
  semClip.els.driveKey.value = 'chave-ficticia-de-teste';
  semClip.els.driveKeyCopy.listeners.click();
  await tick();
  assert.match(semClip.els.driveCopyStatus.textContent, /Chave copiada/);
  semClip.els.driveKeyPaste.listeners.click();
  await tick();
  assert.match(semClip.els.driveCopyStatus.textContent, /segure dentro do campo da chave/);
  assert.equal(semClip.els.driveKey.focused, true);
});
