/* Harness do Salro Vendas — roda as funções puras do app.js em Node
   e assere os valores de referência.
   Uso: node test-vendas.js */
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
function checkClose(name, got, want, eps) {
  const ok = typeof got === 'number' && Math.abs(got - want) <= (eps || 1e-9);
  if (ok) pass++; else fail++;
  console.log((ok ? 'PASS' : 'FAIL') + '  ' + name + '  => ' + got +
    (ok ? '' : '  (esperado ≈: ' + want + ')'));
}
const CFG = app.DEFAULT_CONFIG;
function venda(id, channel, gross, extra) {
  return app.sanitizeVenda(Object.assign(
    { id: id, date: '2026-11-21', product: 'Miniguia', channel: channel, gross: gross }, extra || {}));
}

/* ---- Referências de breakdown (config padrão) ---- */
let b = app.saleBreakdown(venda('v1', 'kiwify', 47), CFG);
check('kiwify 47: gross', b.gross, 4700);
check('kiwify 47: fee', b.fee, 672);
check('kiwify 47: líquido', b.netPlataforma, 4028);
check('kiwify 47: reserva 20%', b.reserva, 806);
check('kiwify 47: lucro', b.lucro, 3222);

b = app.saleBreakdown(venda('v2', 'hotmart', 47), CFG);
check('hotmart 47: fee', b.fee, 714);
check('hotmart 47: líquido', b.netPlataforma, 3986);

b = app.saleBreakdown(venda('v3', 'eduzz', 47), CFG);
check('eduzz 47: fee', b.fee, 479);
check('eduzz 47: líquido', b.netPlataforma, 4221);
check('eduzz 47: reserva 20%', b.reserva, 844);
check('eduzz 47: lucro', b.lucro, 3377);

/* ---- Totais de 3 vendas mistas ---- */
const t = app.totals([venda('a', 'kiwify', 47), venda('b', 'hotmart', 47), venda('c', 'kiwify', 94)], CFG);
check('totais: count', t.count, 3);
check('totais: gross', t.gross, 18800);
check('totais: fee', t.fee, 2480);
check('totais: líquido', t.netPlataforma, 16320);
check('totais: reserva', t.reserva, 3264);
check('totais: lucro', t.lucro, 13056);

/* ---- Reserva segue o taxPct alterado ---- */
const cfg10 = app.sanitizeConfig({ taxPct: 10 });
b = app.saleBreakdown(venda('v4', 'kiwify', 47), cfg10);
check('taxPct 10: reserva', b.reserva, 403);
check('taxPct 10: lucro', b.lucro, 3625);

/* ---- Despesas por moeda (nunca misturar) ---- */
const byCur = app.despesasByCurrency([
  app.sanitizeDespesa({ id: 'd1', date: '2026-11-21', desc: 'a', currency: 'BRL', amount: 10.50 }),
  app.sanitizeDespesa({ id: 'd2', date: '2026-11-21', desc: 'b', currency: 'BRL', amount: 5.50 }),
  app.sanitizeDespesa({ id: 'd3', date: '2026-11-21', desc: 'c', currency: 'JPY', amount: 1600 }),
  app.sanitizeDespesa({ id: 'd4', date: '2026-11-21', desc: 'd', currency: 'USD', amount: 3.25 })
]);
check('despesas BRL (centavos)', byCur.BRL, 1600);
check('despesas JPY (centavos)', byCur.JPY, 160000);
check('despesas USD (centavos)', byCur.USD, 325);

/* ---- Saques ---- */
const st = app.saquesTotals([
  app.sanitizeSaque({ id: 's1', date: '2026-11-21', amount: 100, fee: 3.67 }),
  app.sanitizeSaque({ id: 's2', date: '2026-11-22', amount: 50, fee: 3.67 })
]);
check('saques: total sacado', st.amount, 15000);
check('saques: total taxas', st.fees, 734);
check('saques: recebido', st.received, 14266);

/* ---- Parsing de valores e datas ---- */
check('gross "47,00"', app.parseGrossToCents('47,00'), 4700);
check('gross "R$ 47,00"', app.parseGrossToCents('R$ 47,00'), 4700);
check('gross "47.00"', app.parseGrossToCents('47.00'), 4700);
check('gross "1.234,56"', app.parseGrossToCents('1.234,56'), 123456);
check('gross "R$ 1.234,56"', app.parseGrossToCents('R$ 1.234,56'), 123456);
check('gross inválido', app.parseGrossToCents('abc'), null);
check('data dd/mm/yyyy', app.parseDateFlex('21/11/2026'), '2026-11-21');
check('data dd/mm/yyyy hh:mm', app.parseDateFlex('21/11/2026 20:15'), '2026-11-21');
check('data yyyy-mm-dd', app.parseDateFlex('2026-11-21'), '2026-11-21');
check('data inválida', app.parseDateFlex('32/13/2026'), null);

/* ---- Importação: fixture estilo Kiwify (;, pt-BR, status, txid) ---- */
const kiwifyCSV = [
  'Data;Produto;Valor;Status;Transação',
  '21/11/2026;Miniguia — Chegada ao Japão sem perrengue;47,00;Aprovada;TX001',
  '21/11/2026;Miniguia — Chegada ao Japão sem perrengue;47,00;Reembolsada;TX002',
  '20/11/2026;Miniguia — Chegada ao Japão sem perrengue;47,00;Aprovada;TX003'
].join('\r\n');
let imp = app.importSalesFromCSV(kiwifyCSV, 'kiwify', []);
check('kiwify csv: importadas', imp.imported, 2);
check('kiwify csv: puladas (reembolso)', imp.skipped, 1);
check('kiwify csv: duplicadas', imp.duplicates, 0);
check('kiwify csv: txid guardado', imp.vendas[0].txid, 'TX001');
check('kiwify csv: origin import', imp.vendas[0].origin, 'import');
check('kiwify csv: sem atribuição', imp.vendas[0].campaignId, null);
check('kiwify csv: data ISO', imp.vendas[0].date, '2026-11-21');
check('kiwify csv: bruto em centavos', app.toCents(imp.vendas[0].gross), 4700);

/* Reimportar o mesmo arquivo: tudo duplicado, nada novo */
const imp2 = app.importSalesFromCSV(kiwifyCSV, 'kiwify', imp.vendas);
check('kiwify csv reimport: importadas', imp2.imported, 0);
check('kiwify csv reimport: duplicadas', imp2.duplicates, 2);
check('kiwify csv reimport: puladas', imp2.skipped, 1);

/* ---- Importação: fixture estilo Hotmart (,, data com hora, sem txid no nome) ---- */
const hotmartCSV = [
  'Data da venda,Produto,Valor da venda,Status,Código',
  '21/11/2026 20:15,Miniguia,47.00,Aprovada,HM-900',
  '19/11/2026 09:02,Miniguia,47.00,Cancelada,HM-901'
].join('\n');
const impH = app.importSalesFromCSV(hotmartCSV, 'hotmart', []);
check('hotmart csv: importadas', impH.imported, 1);
check('hotmart csv: puladas (cancelada)', impH.skipped, 1);
check('hotmart csv: data com hora → ISO', impH.vendas[0].date, '2026-11-21');
check('hotmart csv: txid do código', impH.vendas[0].txid, 'HM-900');
const impH2 = app.importSalesFromCSV(hotmartCSV, 'hotmart', impH.vendas);
check('hotmart csv reimport: duplicadas por txid', impH2.duplicates, 1);

/* Dedupe composto (sem coluna de transação) e venda manual não bloqueia */
const noTxCSV = ['Data,Produto,Valor', '21/11/2026,Miniguia,47,00'].join('\n');
const impN1 = app.importSalesFromCSV(noTxCSV.replace('47,00', '"47,00"'), 'eduzz', []);
check('sem txid: importa sem coluna status', impN1.imported, 1);
const impN2 = app.importSalesFromCSV(noTxCSV.replace('47,00', '"47,00"'), 'eduzz', impN1.vendas);
check('sem txid: dedupe composto', impN2.duplicates, 1);
const manual = venda('m1', 'eduzz', 47, { date: '2026-11-21', product: 'Miniguia', origin: 'manual' });
const impN3 = app.importSalesFromCSV(noTxCSV.replace('47,00', '"47,00"'), 'eduzz', [manual]);
check('sem txid: venda manual não bloqueia import', impN3.imported, 1);

/* ---- Backup: roundtrip + merge sem duplicar ---- */
const state0 = app.sanitizeState({
  vendas: [venda('a', 'kiwify', 47), venda('b', 'eduzz', 47)],
  despesas: [app.sanitizeDespesa({ id: 'd1', date: '2026-11-21', desc: 'anúncio', currency: 'JPY', amount: 3000 })],
  saques: [app.sanitizeSaque({ id: 's1', date: '2026-11-21', amount: 40.28, fee: 3.67 })],
  campanhas: [app.sanitizeCampanha({ id: 'c1', nome: 'Teste', produto: 'Miniguia', inicio: '2026-11-21', moeda: 'BRL', gasto: 30 })],
  config: { taxPct: 15 }
});
const payload = JSON.parse(JSON.stringify(app.buildBackupPayload(state0)));
const m1 = app.mergeImport(app.sanitizeState(null), payload);
check('backup roundtrip: vendas', m1.state.vendas.length, 2);
check('backup roundtrip: campanhas', m1.state.campanhas.length, 1);
check('backup roundtrip: taxPct', m1.state.config.taxPct, 15);
const m2 = app.mergeImport(m1.state, payload);
check('merge de novo: added 0', m2.added, 0);
check('merge de novo: sem duplicar vendas',
  new Set(m2.state.vendas.map(v => v.id)).size, m2.state.vendas.length);

/* ---- Campanhas: métricas ---- */
const camp = app.sanitizeCampanha({
  id: 'camp1', nome: 'Meta Ads teste', produto: 'Miniguia',
  inicio: '2026-12-07', fim: null, moeda: 'BRL', gasto: 30, rateToBRL: null
});
const vendasCamp = [
  venda('ca', 'kiwify', 47, { campaignId: 'camp1' }),
  venda('cb', 'kiwify', 47, { campaignId: 'camp1' }),
  venda('cc', 'kiwify', 47, {}) /* sem atribuição */
];
const cm = app.campaignMetrics(camp, vendasCamp, CFG);
check('campanha: numVendas atribuídas', cm.numVendas, 2);
check('campanha: receita bruta', cm.receitaBruta, 9400);
check('campanha: lucro atribuído', cm.lucroAtribuido, 6444);
check('campanha: gastoBRL (R$ 30)', cm.gastoBRL, 3000);
check('campanha: CAC', cm.cac, 1500);
checkClose('campanha: ROAS', cm.roas, 9400 / 3000, 1e-9);
check('campanha: resultado', cm.resultado, 3444);
check('sem atribuição: contagem', app.unattributedCount(vendasCamp), 1);

const campJPY = app.sanitizeCampanha({
  id: 'camp2', nome: 'Ads JP', produto: 'Miniguia',
  inicio: '2026-12-07', moeda: 'JPY', gasto: 3000, rateToBRL: null
});
const cmJ = app.campaignMetrics(campJPY, vendasCamp, CFG);
check('campanha ¥ sem taxa: gastoBRL null', cmJ.gastoBRL, null);
check('campanha ¥ sem taxa: CAC null', cmJ.cac, null);
check('campanha ¥ sem taxa: ROAS null', cmJ.roas, null);
check('campanha ¥ sem taxa: resultado null', cmJ.resultado, null);
check('campanha ¥ sem taxa: gasto original', cmJ.gastoOriginalCents, 300000);

const campJPYR = app.sanitizeCampanha({
  id: 'camp3', nome: 'Ads JP c/ taxa', produto: 'Miniguia',
  inicio: '2026-12-07', moeda: 'JPY', gasto: 3000, rateToBRL: 0.038
});
check('campanha ¥ com taxa 0,038: gastoBRL', app.campaignGastoBRL(campJPYR), 11400);
check('adsTotalsBRL soma só conversíveis', app.adsTotalsBRL([camp, campJPY, campJPYR]), 3000 + 11400);

/* ---- Dashboard: por produto e meses ---- */
const ps = app.productSummaries(vendasCamp, [camp], CFG);
check('por produto: 1 produto', ps.length, 1);
check('por produto: lucro', ps[0].lucro, 9666);
check('por produto: gasto anúncios', ps[0].gastoAnuncios, 3000);
check('por produto: lucro após anúncios', ps[0].lucroAposAnuncios, 6666);

const ml = app.monthlyLucro([
  venda('m-a', 'kiwify', 47, { date: '2026-11-05' }),
  venda('m-b', 'kiwify', 47, { date: '2026-09-10' })
], CFG, '2026-11-30', 6);
check('barras: 6 meses', ml.length, 6);
check('barras: último mês é 2026-11', ml[5].month, '2026-11');
check('barras: lucro 2026-11', ml[5].lucro, 3222);
check('barras: lucro 2026-09', ml.filter(x => x.month === '2026-09')[0].lucro, 3222);

/* ---- Versão: APP_VERSION × cache do SW ---- */
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const cacheName = (sw.match(/salro-vendas-v[0-9-]+/) || [])[0];
check('APP_VERSION', app.APP_VERSION, '1.5.1');
check('cache do sw bate com APP_VERSION', cacheName, 'salro-vendas-v' + app.APP_VERSION.replace(/\./g, '-'));

/* ---- Rodapé de versão (DOM mínimo) ---- */
function fakeDoc() {
  function makeView() {
    return {
      children: [],
      appendChild: function (el) { this.children.push(el); },
      querySelectorAll: function () {
        return this.children.filter(c => c.className === 'app-version');
      }
    };
  }
  const views = { 'view-home': makeView(), 'view-ajustes': makeView() };
  return {
    views: views,
    getElementById: function (id) { return views[id] || null; },
    createElement: function () { return { className: '', textContent: '' }; }
  };
}
const doc = fakeDoc();
check('rodapé: texto', app.renderVersionFooter(doc), 'Salro Vendas · versão 1.5.1');
app.renderVersionFooter(doc);
check('rodapé: não duplica no Início', doc.views['view-home'].children.length, 1);
check('rodapé: não duplica nos Ajustes', doc.views['view-ajustes'].children.length, 1);
check('rodapé: texto no elemento', doc.views['view-home'].children[0].textContent, 'Salro Vendas · versão 1.5.1');

/* ---- Nuvem: envelope do payload ---- */
check('payload: app', payload.app, 'salro-vendas');
check('payload: version', payload.version, 1);
check('payload: exportedAt é string ISO', typeof payload.exportedAt, 'string');
check('payload: data.vendas é lista', Array.isArray(payload.data.vendas), true);
check('payload: data.despesas é lista', Array.isArray(payload.data.despesas), true);
check('payload: data.saques é lista', Array.isArray(payload.data.saques), true);
check('payload: data.campanhas é lista', Array.isArray(payload.data.campanhas), true);
check('payload: data.config presente', typeof payload.data.config, 'object');
const hoje = new Date();
const mesAtual = hoje.getFullYear() + '-' + String(hoje.getMonth() + 1).padStart(2, '0');
check('payload: resumo.mes é o mês atual', payload.data.resumo.mes, mesAtual);
check('payload: resumo.totais.qtd', payload.data.resumo.totais.qtd, 2);

/* ---- Nuvem: chaves da ponte NUNCA entram no payload ---- */
const payloadStr = JSON.stringify(payload);
check('payload sem driveUrl', payloadStr.includes('driveUrl'), false);
check('payload sem driveKey', payloadStr.includes('driveKey'), false);
check('payload sem ven-drive', payloadStr.includes('ven-drive'), false);

/* ---- Nuvem: resumo (2 vendas no mês de ref + 1 no mês anterior) ---- */
const stateResumo = app.sanitizeState({
  vendas: [
    venda('r1', 'kiwify', 47, { date: '2026-11-05' }),
    venda('r2', 'kiwify', 47, { date: '2026-11-20' }),
    venda('r3', 'kiwify', 47, { date: '2026-10-15' })
  ]
});
const resumo = app.buildResumo(stateResumo, '2026-11-21');
check('resumo: mes', resumo.mes, '2026-11');
check('resumo: vendasMes.qtd', resumo.vendasMes.qtd, 2);
check('resumo: vendasMes.bruto', resumo.vendasMes.bruto, 9400);
check('resumo: vendasMes.liquido', resumo.vendasMes.liquido, 8056);
check('resumo: vendasMes.reserva', resumo.vendasMes.reserva, 1612);
check('resumo: vendasMes.lucro', resumo.vendasMes.lucro, 6444);
check('resumo: totais.qtd', resumo.totais.qtd, 3);
check('resumo: totais.bruto', resumo.totais.bruto, 14100);
check('resumo: totais.liquido', resumo.totais.liquido, 12084);
check('resumo: totais.reserva', resumo.totais.reserva, 2418);
check('resumo: totais.lucro', resumo.totais.lucro, 9666);

/* ---- Nuvem: baixar e juntar (só acrescenta; local vence; config local) ---- */
const localCloud = app.sanitizeState({
  vendas: [venda('a', 'kiwify', 47), venda('z', 'kiwify', 47)],
  despesas: [app.sanitizeDespesa({ id: 'd1', date: '2026-11-21', desc: 'local', currency: 'BRL', amount: 10 })],
  config: { taxPct: 33 }
});
const remotePayload = app.buildBackupPayload(app.sanitizeState({
  vendas: [venda('a', 'kiwify', 99), venda('b', 'hotmart', 47)],
  despesas: [app.sanitizeDespesa({ id: 'd2', date: '2026-11-21', desc: 'nuvem', currency: 'BRL', amount: 20 })],
  campanhas: [app.sanitizeCampanha({ id: 'c9', nome: 'Remota', produto: 'Miniguia', inicio: '2026-11-21', moeda: 'BRL', gasto: 10 })],
  config: { taxPct: 99 }
}));
const mc = app.mergeCloudDownload(localCloud, JSON.parse(JSON.stringify(remotePayload)));
check('nuvem merge: vendas juntadas', mc.state.vendas.length, 3);
check('nuvem merge: id existente mantém o LOCAL',
  mc.state.vendas.filter(v => v.id === 'a')[0].gross, 47);
check('nuvem merge: item só-local preservado',
  mc.state.vendas.some(v => v.id === 'z'), true);
check('nuvem merge: despesas juntadas', mc.state.despesas.length, 2);
check('nuvem merge: campanhas juntadas', mc.state.campanhas.length, 1);
check('nuvem merge: added conta só os novos', mc.added, 3);
check('nuvem merge: config fica a LOCAL', mc.state.config.taxPct, 33);
const mc2 = app.mergeCloudDownload(mc.state, JSON.parse(JSON.stringify(remotePayload)));
check('nuvem merge de novo: added 0', mc2.added, 0);
check('nuvem merge de novo: sem duplicar vendas', mc2.state.vendas.length, 3);

/* ---- Nuvem: trava de segurança do envio ---- */
check('trava: remoto maior bloqueia', app.shouldBlockUpload(2, 3), true);
check('trava: local maior libera', app.shouldBlockUpload(3, 2), false);
check('trava: empate libera', app.shouldBlockUpload(3, 3), false);
check('trava: zero x zero libera', app.shouldBlockUpload(0, 0), false);
check('trava: zero x um bloqueia', app.shouldBlockUpload(0, 1), true);
check('trava: local cheio x nuvem vazia libera', app.shouldBlockUpload(5, 0), false);

/* ---- v1.2: cor do dinheiro em total/saldo ---- */
check('moneyClass: negativo é mneg', app.moneyClass(-100), 'mneg');
check('moneyClass: positivo de total é mpos', app.moneyClass(100), 'mpos');
check('moneyClass: zero é padrão', app.moneyClass(0), '');
check('moneyClass: inválido é padrão', app.moneyClass(NaN), '');

/* ---- v1.2: Excel — planilhas e separação de moedas ---- */
const stateX = app.sanitizeState({
  vendas: [
    venda('x1', 'kiwify', 47, { date: '2026-11-21', campaignId: 'cx' }),
    venda('x2', 'hotmart', 47, { date: '2026-11-22' })
  ],
  despesas: [
    app.sanitizeDespesa({ id: 'dx1', date: '2026-11-21', desc: 'ferramenta', currency: 'BRL', amount: 25.50 }),
    app.sanitizeDespesa({ id: 'dx2', date: '2026-11-21', desc: 'anúncio JP', currency: 'JPY', amount: 1600 }),
    app.sanitizeDespesa({ id: 'dx3', date: '2026-11-22', desc: 'ads US', currency: 'USD', amount: 10 })
  ],
  saques: [app.sanitizeSaque({ id: 'sx1', date: '2026-11-25', amount: 40.28, fee: 3.67 })],
  campanhas: [app.sanitizeCampanha({
    id: 'cx', nome: 'Meta teste', produto: 'Miniguia', inicio: '2026-11-20',
    moeda: 'JPY', gasto: 3000, rateToBRL: 0.038
  })]
});
const sheets = app.excelSheets(stateX);
const sheetNames = sheets.map(s => s.name);
check('excel: tem Vendas', sheetNames.includes('Vendas'), true);
check('excel: tem Resumo', sheetNames.includes('Resumo'), true);
check('excel: tem Campanhas', sheetNames.includes('Campanhas'), true);
check('excel: tem Saques', sheetNames.includes('Saques'), true);
check('excel: despesas R$ separada', sheetNames.includes('Despesas R$'), true);
check('excel: despesas ¥ separada', sheetNames.includes('Despesas ¥'), true);
check('excel: despesas US$ separada', sheetNames.includes('Despesas US$'), true);
const shVendas = sheets.filter(s => s.name === 'Vendas')[0];
check('excel vendas: cabeçalho + 2 vendas + total', shVendas.rows.length, 4);
check('excel vendas: linha da venda kiwify (bruto/taxa/líquido/reserva/lucro)',
  [shVendas.rows[1][6], shVendas.rows[1][7], shVendas.rows[1][9], shVendas.rows[1][11], shVendas.rows[1][13]], [47, 6.72, 40.28, 8.06, 32.22]);
check('excel vendas: total bruto', shVendas.rows[3][6], 94);
check('excel vendas: total lucro', shVendas.rows[3][13], 64.11);
const shJPY = sheets.filter(s => s.name === 'Despesas ¥')[0];
check('excel ¥: só a despesa em iene', shJPY.rows.length, 3);
check('excel ¥: valor em ienes (não convertido)', shJPY.rows[1][2], 1600);
check('excel ¥: total em ienes', shJPY.rows[2][2], 1600);
const shBRL = sheets.filter(s => s.name === 'Despesas R$')[0];
check('excel R$: total só das despesas em real', shBRL.rows[2][2], 25.5);
const shCamp = sheets.filter(s => s.name === 'Campanhas')[0];
check('excel campanha: gasto convertido entra em R$', shCamp.rows[1][5], 114);
check('excel campanha: moeda original registrada à parte', shCamp.rows[1][4], 'JPY');
const shSaq = sheets.filter(s => s.name === 'Saques')[0];
check('excel saques: recebido = valor − taxa', shSaq.rows[1][3], 36.61);
const shResumo = sheets.filter(s => s.name === 'Resumo')[0];
check('excel resumo: total geral lucro após anúncios', shResumo.rows[2][12], -49.89);

/* ---- v1.2: buildXlsx gera um ZIP íntegro ---- */
const xlsx = app.buildXlsx(sheets);
check('xlsx: é Uint8Array', xlsx instanceof Uint8Array, true);
check('xlsx: assinatura PK', String.fromCharCode(xlsx[0], xlsx[1], xlsx[2], xlsx[3]), 'PK\x03\x04');
const xlsxText = Buffer.from(xlsx).toString('latin1');
check('xlsx: contém workbook.xml', xlsxText.includes('xl/workbook.xml'), true);
check('xlsx: contém as planilhas', xlsxText.includes('xl/worksheets/sheet1.xml'), true);
check('xlsx: nome da aba ¥ no workbook', Buffer.from(xlsx).toString('utf8').includes('Despesas ¥'), true);

console.log('\n==== ' + pass + ' PASS, ' + fail + ' FAIL ====');
process.exit(fail ? 1 : 0);
