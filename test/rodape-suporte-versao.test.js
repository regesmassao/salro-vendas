/* Rodapé padronizado (v1.5.13, 2026-12-31): isotipo oficial sozinho
   (v1.5.11), frase só no rodapé, suporte no canal já publicado no
   site (Instagram @regesmassao, nenhum contato novo) e versão
   legível no shell, sem depender do código do Worker. F-001
   intacto: sem app.js público. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');

test('dois rodapés: isotipo sozinho, frase, suporte e versão legível', () => {
  const html = read('index.html');
  assert.equal((html.match(/class="footer-isotipo"/g) || []).length, 2);
  assert.equal((html.match(/Valorizando cada momento\./g) || []).length, 2, 'frase só nos rodapés');
  assert.equal((html.match(/href="https:\/\/www\.instagram\.com\/regesmassao"/g) || []).length, 2);
  assert.match(html, /Suporte no Instagram @regesmassao/);
  assert.equal((html.match(/Vendas · versão 1\.5\.13/g) || []).length, 2);
  assert.doesNotMatch(html, /footer-spark/);
  assert.equal((html.match(/width="60" height="60"/g) || []).length, 2, 'isotipo 60px nos dois');
  assert.match(html, /img:not\(header img\):not\(\.footer-isotipo\)/, 'olho nao borra o isotipo');
});

test('versão legível e link com cara de botão do rodapé', () => {
  const css = read('styles.css');
  assert.match(css, /\.footer-links button, \.footer-links a/);
  assert.match(css, /\.app-footer \.app-version \{[^}]*font-size: 15px; font-weight: 700/);
  assert.match(css, /\.footer-isotipo \{[^}]*width: 60px; height: 60px;[^}]*margin: 0 auto/);
  assert.match(css, /\.app-footer \{[^}]*text-align: center/);
  assert.match(css, /\.footer-support \{ min-height: 52px; \}/);
});

test('versão 1.5.13: cache, manifest, manual, status; F-001 sem app.js', () => {
  assert.match(read('sw.js'), /salro-vendas-v1-5-13/);
  assert.match(read('manifest.webmanifest'), /icon-192\.png\?v=1\.5\.13/);
  assert.match(read('index.html'), /styles\.css\?v=1\.5\.13/);
  assert.match(read('manual-vendas-v1.5.13.md'), /Suporte no Instagram/);
  assert.match(read('STATUS.md'), /v1\.5\.13/);
  assert.equal(fs.existsSync(__dirname + '/../app.js'), false, 'sem app.js público');
});
