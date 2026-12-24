/* Testes v1.3 — funções puras + DOM real (jsdom) com dispatch.
   Uso: NODE_PATH=~/workspace/domtest/node_modules node test/test-v13.js */
const fs = require('fs');
const path = require('path');
const app = require(path.join(__dirname, '..', 'app.js'));
let pass = 0, fail = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + '  => ' + JSON.stringify(got) +
    (ok ? '' : '  (esperado: ' + JSON.stringify(want) + ')'));
}
const CFG = app.sanitizeConfig(null);
const camp = app.sanitizeCampanha({ id: 'c1', nome: 'Salro experimento', produto: 'Miniguia',
  inicio: '2026-12-07', moeda: 'USD', gasto: 0, rateToBRL: 5 });
function venda(id, date, gross, extra) {
  return app.sanitizeVenda(Object.assign({ id, date, product: 'Miniguia',
    channel: 'kiwify', gross, campaignId: 'c1' }, extra || {}));
}
function gasto(id, date, cents, extra) {
  return app.sanitizeAdSpend(Object.assign({ id, campaignId: 'c1', date,
    amountCents: cents, currency: 'USD', clicks: null, checkouts: null,
    source: 'meta-auto' }, extra || {}));
}

/* Trava duplicado campanha+data+fonte */
let r = app.upsertAdSpend([], gasto('a1', '2026-12-12', 1000, { clicks: 100 }));
check('gasto: primeiro entra', [r.action, r.list.length], ['added', 1]);
r = app.upsertAdSpend(r.list, gasto('a2-novo-id', '2026-12-12', 1200, { clicks: 120 }));
check('gasto: mesmo dia+fonte atualiza sem duplicar', [r.action, r.list.length, r.list[0].amountCents, r.list[0].id],
  ['updated', 1, 1200, 'a1']);
r = app.upsertAdSpend(r.list, gasto('a3', '2026-12-12', 300, { source: 'manual' }));
check('gasto: fonte manual no mesmo dia coexiste', [r.action, r.list.length], ['added', 2]);

/* Merge nuvem: meta-auto atualiza, manual local preservado */
const local = app.sanitizeState({ campanhas: [camp],
  adSpends: [gasto('a1', '2026-12-12', 1000), gasto('m1', '2026-12-12', 300, { source: 'manual' })],
  vendas: [venda('v-local', '2026-12-12', 47)] });
const cloud = app.buildBackupPayload(app.sanitizeState({ campanhas: [camp],
  adSpends: [gasto('outro-id', '2026-12-12', 1500, { clicks: 200 }), gasto('a9', '2026-12-13', 500)],
  vendas: [] }));
const merged = app.mergeCloudDownload(local, cloud);
check('nuvem: gasto atualizado + novo, sem duplicar', [merged.added, merged.updated, merged.state.adSpends.length], [1, 1, 3]);
check('nuvem: valor atualizado', merged.state.adSpends.filter(a => a.id === 'a1')[0].amountCents, 1500);
check('nuvem: manual local intacto', merged.state.adSpends.filter(a => a.id === 'm1')[0].amountCents, 300);
check('nuvem: venda local intacta', merged.state.vendas.length, 1);

/* CPA / margem / alerta 2 dias / break-even / funil */
const vendas = [venda('v1', '2026-12-10', 47), venda('v2', '2026-12-13', 47, { isBump: true }),
  venda('v3', '2026-12-13', 19.9, { isBump: true }),
  venda('v4', '2026-12-13', 47, { status: 'reembolsada' })];
const spends = [gasto('s1', '2026-12-12', 2000, { clicks: 300, checkouts: null }),
  gasto('s2', '2026-12-13', 2000, { clicks: 219, checkouts: null })];
const ins = app.campaignInsights(camp, vendas, spends, CFG, '2026-12-13');
check('gastou US$ (centavos)', ins.metrics.gastoByCurrency.USD, 4000);
check('gastou convertido (taxa 5)', ins.metrics.gastoBRL, 20000);
check('vendeu bruto sem reembolso', ins.metrics.receitaBruta, 4700 + 4700 + 1990);
check('CPA', ins.cpa, Math.round(20000 / 3));
check('alerta CPA>margem 2 dias seguidos', ins.alertaCPA, true);
check('alerta dias', ins.alertaDias, ['2026-12-12', '2026-12-13']);
check('break-even gasto hoje R$', ins.breakEven.gastoHojeBRL, 10000);
check('break-even bruto estimado > gasto', ins.breakEven.brutoEstimado > 10000, true);
check('funil cliques somados', ins.funnel.clicks, 519);
check('funil checkouts sem medição = null', ins.funnel.checkouts, null);
check('funil vendas sem reembolso', ins.funnel.sales, 3);

/* Sem alerta quando CPA abaixo da margem */
const insOk = app.campaignInsights(camp, vendas,
  [gasto('s1', '2026-12-12', 100), gasto('s2', '2026-12-13', 100)], CFG, '2026-12-13');
check('sem alerta com CPA baixo', insOk.alertaCPA, false);

/* Bump / ticket / líquido por venda / reembolso fora do total */
const bs = app.bumpStats(vendas, CFG);
check('bump rate 2/3', Math.round(bs.bumpRate * 1000), 667);
check('ticket médio', bs.ticketMedio, Math.round((4700 + 4700 + 1990) / 3));
const t = app.totals(vendas, CFG);
check('totais sem reembolso', [t.count, t.refundCount, t.refundGross], [3, 1, 4700]);

/* Repasse Pix: venda 13/12 Kiwify 2 dias libera 15/12 */
const cal = app.payoutCalendar(vendas, CFG, '2026-12-13');
check('repasse: libera 15/12', cal.upcoming.map(i => i.releaseDate),
  ['2026-12-12', '2026-12-15', '2026-12-15'].filter(d => d >= '2026-12-13'));
check('repasse: a caminho soma líquido', cal.upcomingTotal > 0, true);
const calCfg = app.payoutCalendar([venda('vx', '2026-12-13', 47)],
  app.sanitizeConfig({ payoutDays: { kiwify: 5 } }), '2026-12-13');
check('repasse: dias configuráveis', calCfg.items[0].releaseDate, '2026-12-18');

/* Semana × semana */
const w = app.weekCompare(
  [venda('w1', '2026-12-13', 47), venda('w2', '2026-12-12', 47), venda('w3', '2026-12-05', 47)],
  [camp], spends, CFG, '2026-12-13');
check('semana: vendas 2 × 1 sobe', [w.vendas.atual, w.vendas.anterior, w.vendas.dir], [2, 1, 'up']);
check('semana: gasto atual convertido', w.gasto.atual, 20000);
check('semana: líquido sobe', w.liquido.dir, 'up');

/* Produto × plataforma */
const pp = app.productPlatformCounts(vendas.concat([
  app.sanitizeVenda({ id: 'h1', date: '2026-12-13', product: 'Miniguia', channel: 'hotmart', gross: 47 })]));
check('produto×plataforma', [pp[0].byChannel.kiwify, pp[0].byChannel.hotmart], [3, 1]);

/* Seed inicial importa sem duplicar */
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lancamentos-iniciais-v1.3.json'), 'utf8'));
const imp1 = app.mergeImport(app.sanitizeState(null), seed);
const imp2 = app.mergeImport(imp1.state, seed);
check('seed: 2 campanhas 2 lançamentos', [imp1.state.campanhas.length, imp1.state.adSpends.length], [2, 2]);
check('seed: reimportar não duplica', [imp2.state.campanhas.length, imp2.state.adSpends.length], [2, 2]);
check('seed: acumulado Salro US$ 18,14 519 cliques',
  [imp1.state.adSpends[0].amountCents, imp1.state.adSpends[0].clicks, imp1.state.adSpends[0].checkouts],
  [1814, 519, null]);

/* ---------- DOM real (jsdom) com dispatch ---------- */
const { JSDOM } = require('jsdom');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const today = new Date();
const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const hoje = iso(today), ontem = iso(new Date(today - 864e5));
const dom = new JSDOM(html, { url: 'https://example.github.io/salro-vendas/', runScripts: 'outside-only' });
const { window } = dom;
window.alert = () => {}; window.confirm = () => true;
window.fetch = () => Promise.reject(new Error('offline'));
window.localStorage.setItem('ven-state', JSON.stringify({
  vendas: [
    { id: 'dv1', date: hoje, product: 'Miniguia', channel: 'kiwify', gross: 47, campaignId: 'c1', isBump: true, status: 'aprovada' },
    { id: 'dv2', date: hoje, product: 'Miniguia', channel: 'kiwify', gross: 47, campaignId: 'c1', status: 'reembolsada' }
  ],
  despesas: [], saques: [],
  campanhas: [{ id: 'c1', nome: 'Salro experimento', produto: 'Miniguia', inicio: ontem, moeda: 'USD', gasto: 0, rateToBRL: 5 }],
  adSpends: [
    { id: 'ds1', campaignId: 'c1', date: ontem, amountCents: 2000, currency: 'USD', clicks: 300, checkouts: null, source: 'meta-auto', note: '' },
    { id: 'ds2', campaignId: 'c1', date: hoje, amountCents: 2000, currency: 'USD', clicks: 219, checkouts: null, source: 'meta-auto', note: '' }
  ],
  config: CFG
}));
window.eval(js);
const doc = window.document;
const click = el => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));

check('DOM: rodapé 1.3', doc.querySelector('.app-version').textContent, 'Salro Vendas · versão 1.5.1');
check('DOM: funil sem medição na tela', doc.getElementById('byCampaign').textContent.includes('sem medição'), true);
check('DOM: alerta CPA na tela', doc.getElementById('byCampaign').textContent.includes('CPA acima da margem 2 dias seguidos'), true);
check('DOM: break-even na tela', doc.getElementById('byCampaign').textContent.includes('pra cobrir o anúncio'), true);
check('DOM: gastou/vendeu/sobrou', ['gastou', 'vendeu', 'sobrou'].every(x =>
  doc.getElementById('byCampaign').textContent.includes(x)), true);
check('DOM: reembolso linha própria', doc.getElementById('refundLine').textContent.includes('Reembolsos: 1'), true);
check('DOM: bump na tela', doc.getElementById('bumpLine').textContent.includes('Order bump: 1 de 1'), true);
check('DOM: repasse a caminho', doc.getElementById('payoutList').textContent.includes('A caminho'), true);
check('DOM: semana×semana com seta', /[▲▼]/.test(doc.getElementById('weekCompare').textContent), true);
check('DOM: produto×plataforma', doc.getElementById('byProductPlatform').textContent.includes('Kiwify'), true);

/* Toque no widget abre/fecha detalhe */
const widget = doc.querySelector('[data-widget="hoje"]');
click(widget);
check('DOM: toque widget abre detalhe', !!doc.querySelector('[data-widget="hoje"] .widget-detail'), true);
click(doc.querySelector('[data-widget="hoje"] .wvalue'));
check('DOM: toque de novo fecha', !doc.querySelector('[data-widget="hoje"] .widget-detail'), true);

/* Lançar gasto manual 2x no mesmo dia atualiza (dispatch real) */
click(doc.getElementById('tab-anuncios'));
doc.getElementById('gCampaign').value = 'c1';
doc.getElementById('gDate').value = hoje;
doc.getElementById('gAmount').value = '10';
doc.getElementById('gCurrency').value = 'USD';
click(doc.getElementById('btnAddGastoDia'));
doc.getElementById('gAmount').value = '12';
click(doc.getElementById('btnAddGastoDia'));
const saved = JSON.parse(window.localStorage.getItem('ven-state'));
const manuais = saved.adSpends.filter(a => a.source === 'manual' && a.date === hoje);
check('DOM: gasto manual não duplica, atualiza', [manuais.length, manuais[0].amountCents], [1, 1200]);
check('DOM: aviso de atualização', doc.getElementById('gastoDiaResult').textContent.includes('atualizado'), true);

/* Registrar venda bump + reembolsada pelo formulário */
click(doc.getElementById('tab-vendas'));
doc.getElementById('vProduct').value = 'Miniguia';
doc.getElementById('vGross').value = '19.90';
doc.getElementById('vIsBump').checked = true;
doc.getElementById('vStatus').value = 'aprovada';
click(doc.getElementById('btnAddVenda'));
const saved2 = JSON.parse(window.localStorage.getItem('ven-state'));
check('DOM: venda bump salva', saved2.vendas[saved2.vendas.length - 1].isBump, true);

console.log('\n==== ' + pass + ' PASS, ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);
