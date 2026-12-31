/* Isotipo oficial do rodapé (v1.5.12, 2026-12-31): os rodapés
   mostravam só a faísca genérica; agora usam icon-192.png, o isotipo
   S-árvore oficial (faísca laranja #D6540A), sozinho. F-001 intacto:
   sem app.js público. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const crypto = require('node:crypto');
const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');

test('rodapés usam o isotipo oficial icon-192.png, sozinho', () => {
  const html = read('index.html');
  const imgs = html.match(/<img class="footer-isotipo" src="icon-192\.png"/g) || [];
  assert.equal(imgs.length, 2, 'Início e Ajustes');
  assert.doesNotMatch(html, /footer-spark/);
  assert.match(html, /Valorizando cada momento\./);
});

test('icon-192.png é o isotipo oficial aprovado (hash)', () => {
  const dados = fs.readFileSync(__dirname + '/../icon-192.png');
  const sha = crypto.createHash('sha256').update(dados).digest('hex');
  assert.equal(sha, 'aca682811c65b0af5d8e4253696c8a04e332d8098ba80f50d73e0c057beeefc2');
});

test('versão 1.5.12: cache, manifest, manual, status; F-001 sem app.js', () => {
  assert.match(read('sw.js'), /salro-vendas-v1-5-12/);
  assert.match(read('manifest.webmanifest'), /icon-192\.png\?v=1\.5\.12/);
  assert.match(read('manual-vendas-v1.5.12.md'), /isotipo oficial/);
  assert.match(read('STATUS.md'), /v1\.5\.12/);
  assert.equal(fs.existsSync(__dirname + '/../app.js'), false, 'sem app.js público');
});
