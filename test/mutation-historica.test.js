'use strict';
/* Mutation histórica (2026-12-24): bugs reais já acontecidos viram teste.
   Gate pago (2026-12-24): visitante novo trava; casal com dados neste
   celular entra direto (aviso discreto); conta com o produto liberado
   entra; conta sem o produto / sessão vencida / erro do servidor NÃO
   entra. O gate.js roda de verdade num DOM mínimo (vm), sem rede:
   fetch é stub. Rodar: node --test test/mutation-historica.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const raiz = path.join(__dirname, '..');
const gateCodigo = fs.readFileSync(path.join(raiz, 'gate.js'), 'utf8');
const PRODUTO = 'vendas';
const PRECO = 'R$ 97,40';
const URL_COMPRA = 'https://salro.com.br/vendas/';
const CHAVE_DADOS = 'ven-state';

const AUTO_IDS = new Set(['salroEmailLink', 'salroEmail', 'salroSenha', 'salroSite',
  'salroMsg', 'salroPedirLink', 'salroEntrar', 'salroCriar', 'salroEsqueci',
  'salroReset', 'salroCodigo', 'salroSenhaNova', 'salroRedefinir',
  'salroAvisoEntrar', 'salroAvisoFechar']);

function rodarGate({ storage = {}, fetchResposta = null } = {}) {
  const registro = new Map();
  const autos = new Map();
  const classes = new Set();
  function elemento() {
    return {
      id: '', className: '', innerHTML: '', textContent: '', value: '', hidden: false,
      style: {}, children: [],
      appendChild(filho) { this.children.push(filho); if (filho.id) registro.set(filho.id, filho); return filho; },
      remove() { if (this.id) registro.delete(this.id); },
      focus() {}, setAttribute() {},
    };
  }
  const document = {
    readyState: 'complete',
    head: elemento(), body: elemento(),
    documentElement: {
      classList: {
        add: (c) => classes.add(c), remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
    },
    createElement: () => elemento(),
    getElementById(id) {
      if (registro.has(id)) return registro.get(id);
      if (AUTO_IDS.has(id)) {
        if (!autos.has(id)) autos.set(id, elemento());
        return autos.get(id);
      }
      return null;
    },
    addEventListener() {},
  };
  const mapa = new Map(Object.entries(storage));
  const localStorage = {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  };
  const sessionStorage = { getItem: () => null, setItem() {} };
  const fetch = async () => {
    if (!fetchResposta) throw new Error('sem rede no teste');
    return { status: fetchResposta.status, json: async () => fetchResposta.body };
  };
  const sandbox = {
    document, localStorage, sessionStorage, fetch, console,
    location: { hash: '', pathname: '/', search: '' },
    history: { replaceState() {} },
  };
  vm.runInNewContext(gateCodigo, sandbox, { filename: 'gate.js' });
  return { classes, registro, mapa, autos };
}
const esperar = () => new Promise((r) => setTimeout(r, 20));
const conta = { 'sm-conta': JSON.stringify({ email: 'a@b.c', token: 'tok' }) };

test('gate: visitante novo (sem dados, sem conta) vê a trava com preço e compra', async () => {
  const g = rodarGate();
  await esperar();
  assert.equal(g.classes.has('salro-travado'), true);
  const trava = g.registro.get('salroTrava');
  assert.ok(trava, 'trava não apareceu');
  assert.match(trava.innerHTML, new RegExp(PRECO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(trava.innerHTML.includes(URL_COMPRA), 'link de compra errado');
});

test('gate: dado vazio ({}/[]) não conta como casal — trava igual', async () => {
  const g = rodarGate({ storage: { [CHAVE_DADOS]: '{}' } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), true);
  assert.ok(g.registro.get('salroTrava'));
});

test('gate: casal com dados neste celular entra direto, só aviso discreto', async () => {
  const g = rodarGate({ storage: { [CHAVE_DADOS]: '{"x":1}' } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), false);
  assert.equal(g.registro.get('salroTrava'), undefined);
  assert.ok(g.registro.get('salroAvisoConta'), 'aviso discreto não apareceu');
});

test('gate: conta com o produto liberado entra (200 + liberados)', async () => {
  const g = rodarGate({ storage: conta, fetchResposta: { status: 200, body: { email: 'a@b.c', liberados: [PRODUTO] } } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), false);
  assert.equal(g.registro.get('salroTrava'), undefined);
});

test('gate: conta SEM este produto não entra (outro produto liberado não basta)', async () => {
  const g = rodarGate({ storage: conta, fetchResposta: { status: 200, body: { email: 'a@b.c', liberados: ['outro-produto'] } } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), true);
  assert.match(g.registro.get('salroTrava').innerHTML, /ainda não tem/);
});

test('gate: sessão vencida (401) não entra', async () => {
  const g = rodarGate({ storage: conta, fetchResposta: { status: 401, body: { liberados: [PRODUTO] } } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), true);
  assert.match(g.registro.get('salroTrava').innerHTML, /sessão venceu/);
});

test('gate: erro do servidor (500) não libera nem com liberados no corpo', async () => {
  const g = rodarGate({ storage: conta, fetchResposta: { status: 500, body: { email: 'a@b.c', liberados: [PRODUTO] } } });
  await esperar();
  assert.equal(g.classes.has('salro-travado'), true);
  assert.match(g.registro.get('salroTrava').innerHTML, /Não deu para conferir/);
});

/* ---- Vendas: campanha nunca somada entre produtos, CPA/break-even, % Excel ---- */
const app = require(path.join(raiz, 'app.js'));
const CFG = app.DEFAULT_CONFIG;
const venda = (id, gross, extra) => app.sanitizeVenda(Object.assign(
  { id, date: '2026-12-20', product: 'Manual', channel: 'kiwify', gross }, extra || {}));
const campanha = (id, produto, gasto, extra) => app.sanitizeCampanha(Object.assign(
  { id, nome: id, produto, inicio: '2026-12-20', moeda: 'BRL', gasto }, extra || {}));
const gastoDia = (id, campaignId, date, amountCents) =>
  app.sanitizeAdSpend({ id, campaignId, date, amountCents, currency: 'BRL', source: 'manual' });

test('Vendas por produto: gasto de campanha fica no produto dela, nunca soma no outro', () => {
  const vendas = [venda('a1', 47, { product: 'Manual' }), venda('b1', 47, { product: 'Salário' })];
  const camps = [campanha('cA', 'Manual', 30), campanha('cB', 'Salário', 10),
    campanha('cC', 'Produto sem venda', 999)];
  const ps = app.productSummaries(vendas, camps, CFG);
  const manual = ps.find((p) => p.product === 'Manual');
  const salario = ps.find((p) => p.product === 'Salário');
  assert.equal(manual.gastoAnuncios, 3000);
  assert.equal(salario.gastoAnuncios, 1000); // nem 4000 somado, nem 999 do sem-venda
  assert.equal(manual.lucroAposAnuncios, manual.lucro - 3000);
  assert.equal(ps.length, 2);
});

test('Vendas CPA/alerta: 2 dias seguidos acima da margem (ou sem venda) alerta', () => {
  const camp = campanha('c1', 'Manual', 0);
  const vendas = [venda('v1', 47, { campaignId: 'c1', date: '2026-12-20' })];
  const spends = [gastoDia('s1', 'c1', '2026-12-22', 4000),
    gastoDia('s2', 'c1', '2026-12-23', 4000), gastoDia('s3', 'c1', '2026-12-24', 3222)];
  const ins = app.campaignInsights(camp, vendas, spends, CFG, '2026-12-24');
  assert.equal(ins.margem, 3222); // lucro médio atribuído (kiwify 47)
  assert.equal(ins.margemFonte, 'campanha');
  assert.equal(ins.cpa, 11222); // gasto total 112,22 / 1 venda
  assert.equal(ins.alertaCPA, true);
  assert.deepEqual(ins.alertaDias, ['2026-12-23', '2026-12-24']);
});

test('Vendas break-even de hoje: bruto estimado cobre o gasto pela margem real', () => {
  const camp = campanha('c1', 'Manual', 0);
  const vendas = [venda('v1', 47, { campaignId: 'c1', date: '2026-12-20' })];
  const spends = [gastoDia('s3', 'c1', '2026-12-24', 3222)];
  const ins = app.campaignInsights(camp, vendas, spends, CFG, '2026-12-24');
  assert.equal(ins.breakEven.gastoHojeBRL, 3222);
  assert.equal(ins.breakEven.lucroNecessario, 3222);
  assert.equal(ins.breakEven.brutoEstimado, 4700); // 3222 / (3222/4700)
  assert.equal(ins.alertaCPA, false); // 1 dia só não alerta
});

test('Vendas CPA sem venda é null (não inventa); margem cai pra geral e diz', () => {
  const camp = campanha('c9', 'Manual', 50);
  const vendas = [venda('v1', 47, {})]; // sem atribuição
  const ins = app.campaignInsights(camp, vendas, [], CFG, '2026-12-24');
  assert.equal(ins.cpa, null);
  assert.equal(ins.margem, 3222);
  assert.equal(ins.margemFonte, 'geral');
  assert.equal(ins.breakEven.brutoEstimado, null); // sem gasto hoje, sem bruto inventado
});

test('Vendas campanha: reembolso entra na base das %, fora das vendas', () => {
  const camp = campanha('c1', 'Manual', 30);
  const vendas = [venda('v1', 47, { campaignId: 'c1' }),
    venda('v2', 47, { campaignId: 'c1', status: 'reembolsada' })];
  const m = app.campaignMetrics(camp, vendas, CFG);
  assert.equal(m.numVendas, 1);
  assert.equal(m.receitaBruta, 4700);
  assert.equal(m.reembolsoBruto, 4700);
  assert.equal(m.vendasBrutasTotal, 9400);
});

test('Vendas %: formatarPorcento e célula % do Excel são fração real', () => {
  assert.equal(app.formatarPorcento(1, 4), '25,0%');
  assert.equal(app.formatarPorcento(10, 0), null);
  assert.equal(app.formatarPorcento(1, 100000), '<0,1%');
  assert.equal(app.porcentoNumero(1, 4), 0.25);
  assert.equal(app.porcentoNumero(1, 0), null);
  const sheets = app.excelSheets({
    vendas: [venda('x1', 47, { campaignId: 'cx' })],
    campanhas: [campanha('cx', 'Manual', 3000, { moeda: 'JPY', rateToBRL: 0.038 })],
  }, null);
  const vRow = sheets.find((s) => s.name === 'Vendas').rows[1];
  assert.ok(Math.abs(vRow[8].pct - 672 / 4700) < 1e-12, 'Taxa (% do bruto)');
  assert.ok(Math.abs(vRow[14].pct - 3222 / 4700) < 1e-12, 'Lucro (% do bruto)');
  const cRow = sheets.find((s) => s.name === 'Campanhas').rows[1];
  assert.equal(cRow[5], 114); // ¥3000 x 0,038 convertido, moeda original à parte
  assert.equal(cRow[4], 'JPY');
  assert.ok(Math.abs(cRow[11].pct - 11400 / 4700) < 1e-12, 'Gasto (% das vendas brutas da campanha)');
  const resumoHead = sheets.find((s) => s.name === 'Resumo').rows[0];
  assert.ok(!resumoHead[11].includes('%') && !resumoHead[12].includes('%'),
    'gasto total somando campanhas não ganha % (regra: % só por campanha)');
});

test('Vendas fonte: chegada/ antiga não voltou nem é referenciada', () => {
  assert.equal(fs.existsSync(path.join(raiz, 'chegada')), false);
  for (const f of ['index.html', 'app.js', 'gate.js', 'sw.js']) {
    const t = fs.readFileSync(path.join(raiz, f), 'utf8');
    assert.ok(!t.includes('chegada/'), f + ' referencia chegada/');
  }
});

test('Vendas período: rótulo do ciclo 26 nov – 25 dez, sem mês trocado', () => {
  assert.equal(app.periodRangeLabel(2026, 11, 25), '26 nov – 25 dez');
  assert.equal(app.periodRangeLabel(2026, 11, null), '1–31 dez');
  assert.equal(app.periodOfDate('2026-12-26', 25).key, '2027-01');
});

test('Vendas gasto diário: zero é lançamento válido, negativo não', () => {
  const zero = app.sanitizeAdSpend({ id: 'z', campaignId: 'c1', date: '2026-12-24', amountCents: 0, currency: 'BRL' });
  assert.ok(zero && zero.amountCents === 0);
  assert.equal(app.sanitizeAdSpend({ id: 'n', campaignId: 'c1', date: '2026-12-24', amountCents: -1, currency: 'BRL' }), null);
});

test('Vendas barras: padrão são 6 meses; semana conta sem-conversão dos dois lados', () => {
  assert.equal(app.monthlyLucro([], CFG, '2026-12-24', undefined, null).length, 6);
  const campJPY = campanha('cj', 'Manual', 0, { moeda: 'JPY', rateToBRL: null });
  const spends = [
    app.sanitizeAdSpend({ id: 'w1', campaignId: 'cj', date: '2026-12-24', amountCents: 100000, currency: 'JPY' }),
    app.sanitizeAdSpend({ id: 'w2', campaignId: 'cj', date: '2026-12-15', amountCents: 100000, currency: 'JPY' })];
  const w = app.weekCompare([], [campJPY], spends, CFG, '2026-12-24');
  assert.equal(w.gastoSemConversao, 2); // atual + anterior, nunca subtraído
  assert.equal(w.gasto.atual, 0); // sem taxa, não inventa R$
});

test('Vendas config/campanha: saqueFee válido vale; produto vazio cai no padrão', () => {
  assert.equal(app.sanitizeConfig({ saqueFee: 0 }).saqueFee, 0);
  assert.equal(app.sanitizeConfig({ saqueFee: -1 }).saqueFee, CFG.saqueFee);
  assert.equal(campanha('cx', '', 10).produto, app.DEFAULT_PRODUCT);
  assert.equal(campanha('cy', 'Manual', 10).produto, 'Manual');
});

test('Vendas Excel: mesma data ordena por id; xlsx fecha a planilha', () => {
  const sheets = app.excelSheets({ vendas: [
    venda('b', 47, { date: '2026-12-20' }), venda('a', 94, { date: '2026-12-20' })] }, null);
  const rows = sheets.find((s) => s.name === 'Vendas').rows;
  assert.equal(rows[1][6], 94); // id 'a' primeiro
  assert.equal(rows[2][6], 47);
  const texto = Buffer.from(app.buildXlsx(sheets)).toString('latin1');
  assert.ok(texto.includes('</sheetData></worksheet>'));
});

test('gate: pedir link mágico mostra o aviso do servidor (texto, não objeto)', async () => {
  const g = rodarGate({ fetchResposta: { status: 200, body: { aviso: 'Link enviado, confira o e-mail.' } } });
  await esperar();
  g.autos.get('salroEmailLink').value = 'a@b.c';
  await g.autos.get('salroPedirLink').onclick();
  await esperar();
  assert.equal(g.autos.get('salroMsg').textContent, 'Link enviado, confira o e-mail.');
});
