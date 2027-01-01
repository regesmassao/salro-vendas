/* Aviso opcional de atualização (Vendas v1.5.14, 2027-01-01):
   banner só quando a versão remota é maior, "Agora não" cala por
   3 dias para aquela versão, versão mais nova avisa de novo, texto
   garante dados salvos e ninguém é forçado. Só lê texto dos arquivos
   e executa o próprio aviso-atualizacao.js (autossuficiente). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const ler = (f) => fs.readFileSync(__dirname + '/../' + f, 'utf8');
const aviso = require('../aviso-atualizacao.js');

test('comparação numérica de versões', () => {
  assert.ok(aviso.compararVersoes('1.35.19', '1.35.18') > 0);
  assert.ok(aviso.compararVersoes('6.7.19', '6.7.9') > 0, '19 maior que 9 (número, não texto)');
  assert.ok(aviso.compararVersoes('1.5.13', '1.5.14') < 0);
  assert.equal(aviso.compararVersoes('v1.5.14', '1.5.14'), 0);
});

test('banner só quando a remota é maior', () => {
  const agora = Date.now();
  assert.equal(aviso.deveMostrar('99.0.0', aviso.VERSAO_ATUAL, null, agora), true);
  assert.equal(aviso.deveMostrar(aviso.VERSAO_ATUAL, aviso.VERSAO_ATUAL, null, agora), false);
  assert.equal(aviso.deveMostrar('0.0.1', aviso.VERSAO_ATUAL, null, agora), false);
  assert.equal(aviso.deveMostrar('', aviso.VERSAO_ATUAL, null, agora), false);
});

test('"Agora não" cala 3 dias; versão mais nova avisa de novo', () => {
  const agora = Date.now();
  const dia = 24 * 60 * 60 * 1000;
  const dispensa = { versao: '99.0.0', quando: agora };
  assert.equal(aviso.deveMostrar('99.0.0', aviso.VERSAO_ATUAL, dispensa, agora + 2 * dia), false);
  assert.equal(aviso.deveMostrar('99.0.0', aviso.VERSAO_ATUAL, dispensa, agora + 3 * dia + 1), true);
  assert.equal(aviso.deveMostrar('99.0.1', aviso.VERSAO_ATUAL, dispensa, agora + 1 * dia), true);
});

test('texto leigo: dados salvos, sem forçar, botões grandes', () => {
  const src = ler('aviso-atualizacao.js');
  for (const trecho of [
    "'Tem uma versão nova do ' + PRODUTO",
    "var PRODUTO = 'Vendas';",
    'já está pronta. Atualizar é grátis e seus dados ',
    'continuam salvos neste aparelho. Você decide: nada muda se esperar.',
    'Atualizar agora',
    'Agora não',
    'min-height:52px',
    '#FFFCF5',
    '#091835',
    '#D6540A',
    "role', 'status'",
    'salro-aviso-atualizacao-vendas',
    "fetch('./versao.json?t=' + Date.now(), { cache: 'no-store' })",
    'visibilitychange',
    '30 * 60 * 1000',
    '?atualizado=',
  ]) assert.ok(src.includes(trecho) || src.includes(trecho.replace('?atualizado=', "set('atualizado'")), trecho);
  assert.ok(!src.includes('console.log'), 'sem console.log');
  assert.ok(!/localStorage\.(clear|removeItem)/.test(src), 'nunca apaga dados');
});

test('versao.json em sincronia com a versão do app', () => {
  const v = JSON.parse(ler('versao.json'));
  assert.equal(v.versao, '1.5.14');
  assert.equal(v.versao, aviso.VERSAO_ATUAL);
  assert.equal(v.novidade, 'Aviso quando sair versão nova, sem forçar: você decide quando atualizar.');
  assert.ok(ler('index.html').includes('Vendas · versão 1.5.14'), 'rodapé com a versão');
});

test('index carrega o aviso e o SW não cacheia versao.json', () => {
  assert.ok(ler('index.html').includes('<script src="aviso-atualizacao.js" defer></script>'));
  const sw = ler('sw.js');
  assert.ok(sw.includes('salro-vendas-v1-5-14'), 'cache novo');
  assert.ok(sw.includes('aviso-atualizacao.js'), 'aviso no shell');
  const shell = sw.split('const SHELL = [')[1].split('];')[0];
  assert.ok(!shell.includes('versao.json'), 'versao.json fora do shell');
  assert.ok(sw.includes("endsWith('/versao.json')"), 'guarda: versao.json nunca entra no cache');
});
