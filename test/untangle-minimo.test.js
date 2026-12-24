'use strict';
/* Guarda Untangle (F-006/F-007/F-009): produção sem console.log, sem catch
   vazio e sem TODO solto. Rodar: node --test test/untangle-minimo.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const raiz = path.join(__dirname, '..');
function producao(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name === '.git' || e.name === 'test') return [];
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return producao(p);
    return /\.(js|html)$/.test(e.name) && !e.name.endsWith('-data.js') ? [p] : [];
  });
}
const arquivos = producao(raiz).map((p) => [path.relative(raiz, p), fs.readFileSync(p, 'utf8')]);
test('sem console.log/debug/info em produção', () => {
  for (const [nome, t] of arquivos) assert.doesNotMatch(t, /console\.(log|debug|info)\s*\(/, nome);
});
test('sem catch vazio: erro ignorado leva o porquê escrito', () => {
  for (const [nome, t] of arquivos) {
    assert.doesNotMatch(t, /catch\s*(\([^)]*\))?\s*\{\s*\}/, nome);
    assert.doesNotMatch(t, /\.catch\(\s*\(\s*\)\s*=>\s*\{\s*\}\)/, nome);
  }
});
test('sem TODO/FIXME solto em comentário (vira issue)', () => {
  for (const [nome, t] of arquivos) assert.doesNotMatch(t, /(\/\/|\/\*|<!--)\s*(TODO|FIXME)\b/, nome);
});
