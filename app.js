/* Salro Vendas — controle de lucro por venda de produtos digitais.

   Para cada venda, o app mostra a conta completa: bruto → taxa da
   plataforma → líquido da plataforma → reserva de imposto → lucro
   líquido. Despesas são somadas POR MOEDA (nunca misturadas) e os
   saques têm a taxa registrada à parte.

   Toda a matemática de dinheiro roda em CENTAVOS inteiros (funções
   puras, testáveis em Node — ver test/test-vendas.js). Os registros
   guardam os valores como números em reais (ex.: 47.5) e a conversão
   para centavos acontece dentro das funções de cálculo.

   Dados no aparelho (localStorage, prefixo ven-): uma única chave
   `ven-state` com {vendas, despesas, saques, campanhas, config}.
   Vendas podem ser atribuídas a uma campanha de anúncios
   (campaignId) para medir CAC, ROAS e lucro após anúncios. */
'use strict';

/* ============ Constantes ============ */
var APP_VERSION = '1.5.2'; /* ciclo 16→15, migração única */ /* gate pago 2026-12-24 */ /* publicada 2026-12-20 a pedido dele ("Publicar") */
var LS_KEY = 'ven-state';
var DEFAULT_PRODUCT = 'Miniguia — Chegada ao Japão sem perrengue';
var CHANNELS = { kiwify: 'Kiwify', hotmart: 'Hotmart', eduzz: 'Eduzz' };
var CURRENCIES = ['BRL', 'JPY', 'USD'];
var DEFAULT_CONFIG = {
  taxPct: 20,
  fees: {
    kiwify: { pct: 8.99, fixed: 2.49 },
    hotmart: { pct: 9.9, fixed: 2.49 },
    eduzz: { pct: 4.9, fixed: 2.49 }
  },
  saqueFee: 3.67,
  /* Dias até o dinheiro liberar, por plataforma (v1.3): padrão
     Kiwify Pix = 2 dias; ajustável em Ajustes. */
  payoutDays: { kiwify: 2, hotmart: 2, eduzz: 2 }
};
/* A lista de canais é dirigida pela config: uma plataforma nova é
   uma entrada em DEFAULT_CONFIG.fees (+ o rótulo em CHANNELS). */
var CHANNEL_KEYS = Object.keys(DEFAULT_CONFIG.fees);

/* ============ Utilidades puras ============ */
function pad2(n) { return (n < 10 ? '0' : '') + n; }
function todayISO() {
  var t = new Date();
  return t.getFullYear() + '-' + pad2(t.getMonth() + 1) + '-' + pad2(t.getDate());
}
function newId() {
  return 'ven-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function toCents(n) { return Math.round((Number(n) || 0) * 100); }
function groupThousands(intStr) {
  return String(intStr).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}
/* Formata centavos como R$ 1.234,56. */
function fmtBRL(cents) {
  cents = Math.round(Number(cents) || 0);
  var neg = cents < 0; cents = Math.abs(cents);
  var s = groupThousands(Math.floor(cents / 100)) + ',' + pad2(cents % 100);
  return (neg ? '−R$ ' : 'R$ ') + s;
}
/* Ienes não têm centavos na exibição: ¥1.600. */
function fmtJPY(cents) {
  var yen = Math.round((Number(cents) || 0) / 100);
  var neg = yen < 0; yen = Math.abs(yen);
  return (neg ? '−¥' : '¥') + groupThousands(yen);
}
function fmtUSD(cents) {
  cents = Math.round(Number(cents) || 0);
  var neg = cents < 0; cents = Math.abs(cents);
  var s = groupThousands(Math.floor(cents / 100)) + ',' + pad2(cents % 100);
  return (neg ? '−US$ ' : 'US$ ') + s;
}
function fmtMoney(cents, currency) {
  if (currency === 'JPY') return fmtJPY(cents);
  if (currency === 'USD') return fmtUSD(cents);
  return fmtBRL(cents);
}
function fmtDateBR(iso) {
  if (!iso) return '—';
  var p = String(iso).split('-');
  if (p.length !== 3) return iso;
  return p[2] + '/' + p[1] + '/' + p[0];
}
/* Cor do dinheiro em TOTAL/SALDO (regra dele, 2026-11-28, mesmo
   padrão da Central): negativo é sempre vermelho ('mneg'); positivo
   de total/saldo é verde ('mpos'); zero fica na cor padrão. Usado
   nos KPIs de lucro do painel, que são totais. */
function moneyClass(cents) {
  var v = Number(cents) || 0;
  if (v < 0) return 'mneg';
  if (v > 0) return 'mpos';
  return '';
}
/* Regra da porcentagem (dele, 2026-12-14; spec regra-porcento-por-app
   §2.3/§4/§5): toda quebra de dinheiro mostra a % de cada parte do
   todo nomeado, ao lado do valor absoluto. Função única de exibição:
   1 casa decimal com vírgula, metade para cima sobre o valor real,
   parte ínfima vira "<0,1%" (nunca "0,0%" mentiroso), acima de 100%
   e negativa aparecem como são. Todo zero/ausente devolve null —
   sem venda, sem % (nunca NaN%, ∞% nem 0% de mentira). A % é
   derivada na exibição, nunca gravada. */
function formatarPorcento(parte, todo) {
  if (parte == null || todo == null) return null;
  var p = Number(parte), t = Number(todo);
  if (!isFinite(p) || !isFinite(t) || t === 0) return null;
  var pct = p / t * 100;
  if (pct > 0 && pct < 0.05) return '<0,1%';
  if (pct < 0 && pct > -0.05) return '−<0,1%';
  var r = Math.round(pct * 10) / 10;
  if (r === 0) r = 0; /* evita −0,0% */
  return (r < 0 ? '−' : '') + Math.abs(r).toFixed(1).replace('.', ',') + '%';
}
/* A mesma % como número (fração) para o Excel: célula numérica
   formatada em %, nunca texto. Todo zero/ausente → null (célula
   vazia na planilha). */
function porcentoNumero(parte, todo) {
  if (parte == null || todo == null) return null;
  var p = Number(parte), t = Number(todo);
  if (!isFinite(p) || !isFinite(t) || t === 0) return null;
  return p / t;
}
/* " · 32,0% das vendas brutas" ou '' quando não há base — o rótulo
   do todo vai junto, sempre (o óbvio precisa ser dito). */
function pctTxt(parte, todo, base) {
  var s = formatarPorcento(parte, todo);
  return s == null ? '' : ' · ' + s + (base ? ' ' + base : '');
}

/* ============ Ciclo do mês editável (v1.4.1, correção dele
   2026-12-20 — mesmo padrão de Recibos/Salário/Meu IR) ============
   Cada pessoa começa e fecha o mês num dia diferente: quem fecha
   no dia 25 vive do dia 26 ao dia 25 do mês seguinte, não do dia 1
   ao último dia do calendário. O cartão mora em ⚙️ Ajustes
   ("🗓️ Início e fechamento do seu ciclo") com os DOIS dias
   editáveis e ligados — início é sempre o dia seguinte ao
   fechamento (26→25, 1→31, 31→30) — porque é isso que garante o
   ano inteiro sem buraco e sem dobra: cada dia cai em exatamente
   um período. Mexeu num campo, o outro acompanha na hora, com
   exemplo ao vivo antes de salvar.
   Fica salvo só neste aparelho (ven-cycleStartDay/
   ven-cycleCloseDay, mesmo padrão de ven-decisoes-campanha — não
   entra no backup nem na nuvem: cada aparelho/pessoa pode ter os
   seus dias, e a sincronização/dados ficam intactos).
   SEM configuração, nada muda: período = mês do calendário
   (dia 1 ao último dia), exatamente como sempre foi.
   Com fechamento D, o período de referência "dezembro" vai do dia
   seguinte ao fechamento de novembro até o fechamento de dezembro
   (ex.: D=25 → 26 nov – 25 dez). Mês curto: o fechamento cai no
   último dia do mês (D=31 em fevereiro fecha dia 28/29) e o
   período seguinte começa no dia seguinte ao fechamento.
   A chave do período continua 'AAAA-MM' (mês em que o ciclo
   FECHA). Nenhum lançamento é apagado nem movido: só muda o
   agrupamento dos totais mensais (resumo do mês/período, líquido
   do período, barras de lucro e a linha do período no Excel).
   Campanha continua na conta dela, nunca somada com outra: o
   ciclo não recorta ficha/CPA/decisão de campanha. */
/* Correção única do ciclo (v1.5.2): o holerite fecha dia 15 e paga
   dia 25 — o ciclo certo é 16→15, não 26→25. Quem estava com
   fechamento 25 passa uma única vez para 15 (início 16); a flag
   ven-cycleFix1615 impede repetir, então voltar para 25 nos
   Ajustes depois fica como a pessoa escolher. Dados intactos:
   só as duas chaves do ciclo mudam, nenhum lançamento é tocado. */
(function fixCycle1615Once() {
  try {
    if (localStorage.getItem('ven-cycleFix1615')) return;
    if (localStorage.getItem('ven-cycleCloseDay') === '25') {
      localStorage.setItem('ven-cycleCloseDay', '15');
      localStorage.setItem('ven-cycleStartDay', '16');
    }
    localStorage.setItem('ven-cycleFix1615', '1');
  } catch (e) { /* armazenamento indisponível: segue sem travar a tela */ }
})();
function cycleCloseDay() {
  try {
    var n = parseInt(localStorage.getItem('ven-cycleCloseDay'), 10);
    return (n >= 1 && n <= 31) ? n : null;
  } catch (e) { return null; }
}
function cycleStartDayForClose(D) { return D >= 31 ? 1 : D + 1; }
function cycleCloseDayForStart(S) { return S <= 1 ? 31 : S - 1; }
function cycleStartDay() {
  var D = cycleCloseDay();
  if (!D) return null;
  try {
    var n = parseInt(localStorage.getItem('ven-cycleStartDay'), 10);
    if (n >= 1 && n <= 31 && cycleCloseDayForStart(n) === D) return n;
  } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  return cycleStartDayForClose(D);
}
function toISODate(y, m1, d) { return y + '-' + pad2(m1) + '-' + pad2(d); }
function lastDayOfMonth(y, m) { return new Date(y, m + 1, 0).getDate(); }
/* Dia em que o ciclo fecha no mês (y, m 0..11) com fechamento D. */
function cycleClosingDay(y, m, D) { return Math.min(D, lastDayOfMonth(y, m)); }
/* Chave do período ('AAAA-MM', mês do fechamento) de uma data.
   D omitido = o configurado neste aparelho; D null = calendário. */
function periodKeyOf(iso, D) {
  if (!iso) return '';
  var s = String(iso);
  var y = +s.slice(0, 4), m = (+s.slice(5, 7)) - 1, d = +s.slice(8, 10);
  if (!y || m < 0 || m > 11 || !d) return s.slice(0, 7);
  if (D === undefined) D = cycleCloseDay();
  if (!D) return s.slice(0, 7);
  if (d <= cycleClosingDay(y, m, D)) return y + '-' + pad2(m + 1);
  var nd = new Date(y, m + 1, 1);
  return nd.getFullYear() + '-' + pad2(nd.getMonth() + 1);
}
/* Início e fim (ISO, inclusivos) do período de referência (y, m). */
function periodRange(y, m, D) {
  if (D === undefined) D = cycleCloseDay();
  if (!D) return { start: toISODate(y, m + 1, 1), end: toISODate(y, m + 1, lastDayOfMonth(y, m)) };
  var end = toISODate(y, m + 1, cycleClosingDay(y, m, D));
  var prev = new Date(y, m - 1, 1);
  var py = prev.getFullYear(), pm = prev.getMonth();
  var startDate = new Date(py, pm, cycleClosingDay(py, pm, D) + 1);
  return {
    start: toISODate(startDate.getFullYear(), startDate.getMonth() + 1, startDate.getDate()),
    end: end
  };
}
var MONTH_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun',
  'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/* "26 nov – 25 dez" (com ano quando o período cruza o ano;
   "1–31 dez" quando começa e termina no mesmo mês). */
function periodRangeLabel(y, m, D) {
  var r = periodRange(y, m, D);
  var sd = +r.start.slice(8, 10), sm = +r.start.slice(5, 7) - 1, sy = +r.start.slice(0, 4);
  var ed = +r.end.slice(8, 10), em = +r.end.slice(5, 7) - 1, ey = +r.end.slice(0, 4);
  if (sy !== ey) return sd + ' ' + MONTH_SHORT[sm] + ' ' + sy + ' – ' + ed + ' ' + MONTH_SHORT[em] + ' ' + ey;
  if (sm === em) return sd + '–' + ed + ' ' + MONTH_SHORT[em];
  return sd + ' ' + MONTH_SHORT[sm] + ' – ' + ed + ' ' + MONTH_SHORT[em];
}
/* Período que contém uma data: chave, início, fim e rótulo. */
function periodOfDate(iso, D) {
  if (D === undefined) D = cycleCloseDay();
  var key = periodKeyOf(iso, D) || todayISO().slice(0, 7);
  var y = +key.slice(0, 4), m = (+key.slice(5, 7)) - 1;
  var r = periodRange(y, m, D);
  return { key: key, y: y, m: m, start: r.start, end: r.end,
    label: periodRangeLabel(y, m, D), ciclo: !!D };
}

/* ============ Matemática (pura, em centavos) ============ */
/* Taxa da plataforma: % sobre o bruto (arredondada ao centavo) + fixo. */
function feeFor(channel, grossCents, config) {
  var cfg = (config && config.fees && config.fees[channel]) ||
    DEFAULT_CONFIG.fees[channel] || DEFAULT_CONFIG.fees.kiwify;
  return Math.round(grossCents * (Number(cfg.pct) || 0) / 100) + toCents(cfg.fixed);
}
/* A conta completa de uma venda. Referências (config padrão):
   Kiwify R$ 47,00 → taxa 672, líquido 4028, reserva 806, lucro 3222.
   Hotmart R$ 47,00 → taxa 714, líquido 3986.
   Eduzz R$ 47,00 → taxa 479, líquido 4221. */
function saleBreakdown(venda, config) {
  var cfg = config || DEFAULT_CONFIG;
  var gross = toCents(venda && venda.gross);
  var fee = feeFor(venda && venda.channel, gross, cfg);
  var net = gross - fee;
  var reserva = Math.round(net * (Number(cfg.taxPct) || 0) / 100);
  return {
    gross: gross, fee: fee, netPlataforma: net,
    reserva: reserva, lucro: net - reserva
  };
}
function isRefunded(v) { return !!v && v.status === 'reembolsada'; }
function activeSales(vendas) {
  return (vendas || []).filter(function (v) { return !isRefunded(v); });
}
/* Totais SÓ das vendas ativas: reembolsada sai de todos os totais de
   venda e aparece em linha própria (refundCount/refundGross). */
function totals(vendas, config) {
  var t = { count: 0, gross: 0, fee: 0, netPlataforma: 0, reserva: 0, lucro: 0,
    refundCount: 0, refundGross: 0, refundNet: 0 };
  (vendas || []).forEach(function (v) {
    var b = saleBreakdown(v, config);
    if (isRefunded(v)) {
      t.refundCount++; t.refundGross += b.gross; t.refundNet += b.netPlataforma;
      return;
    }
    t.count++;
    t.gross += b.gross; t.fee += b.fee; t.netPlataforma += b.netPlataforma;
    t.reserva += b.reserva; t.lucro += b.lucro;
  });
  return t;
}
/* Despesas somadas por moeda — NUNCA misturar moedas diferentes. */
function despesasByCurrency(despesas) {
  var out = { BRL: 0, JPY: 0, USD: 0 };
  (despesas || []).forEach(function (d) {
    var cur = CURRENCIES.indexOf(d.currency) >= 0 ? d.currency : 'BRL';
    out[cur] += toCents(d.amount);
  });
  return out;
}
function saquesTotals(saques) {
  var t = { count: 0, amount: 0, fees: 0, received: 0 };
  (saques || []).forEach(function (s) {
    t.count++;
    t.amount += toCents(s.amount);
    t.fees += toCents(s.fee);
  });
  t.received = t.amount - t.fees;
  return t;
}

/* ============ Campanhas de anúncios (puro) ============ */
/* Gasto da campanha convertido para centavos de R$: direto se a
   moeda for BRL; via rateToBRL (quanto 1 unidade vale em R$) quando
   houver taxa; null quando não dá para converter (ex.: campanha em
   ¥ sem taxa) — nesse caso CAC/ROAS/resultado ficam null e o gasto
   aparece só na moeda original. */
function campaignGastoBRL(campaign) {
  if (!campaign) return null;
  if (campaign.moeda === 'BRL') return toCents(campaign.gasto);
  if (typeof campaign.rateToBRL === 'number' && campaign.rateToBRL > 0) {
    return Math.round(campaign.gasto * campaign.rateToBRL * 100);
  }
  return null;
}
/* ---- Lançamentos diários de gasto (v1.3) ----
   Registro: {id, campaignId, date, amountCents, currency, clicks,
   checkouts, source:'meta-auto'|'manual', note}. clicks/checkouts
   null = sem medição (nunca inventar). Trava de duplicado:
   campanha+data+fonte — gravar de novo no mesmo dia ATUALIZA. */
function adSpendKey(a) {
  return a.campaignId + '|' + a.date + '|' + a.source;
}
function sanitizeAdSpend(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  if (typeof raw.campaignId !== 'string' || !raw.campaignId) return null;
  var amount = Number(raw.amountCents);
  if (!isFinite(amount) || amount < 0) return null;
  function countOrNull(x) {
    if (x == null || x === '') return null;
    var n = Number(x);
    return isFinite(n) && n >= 0 ? Math.round(n) : null;
  }
  return {
    id: raw.id,
    campaignId: raw.campaignId,
    date: validISODate(raw.date) ? raw.date : todayISO(),
    amountCents: Math.round(amount),
    currency: CURRENCIES.indexOf(raw.currency) >= 0 ? raw.currency : 'BRL',
    clicks: countOrNull(raw.clicks),
    checkouts: countOrNull(raw.checkouts),
    source: raw.source === 'meta-auto' ? 'meta-auto' : 'manual',
    note: typeof raw.note === 'string' ? raw.note : ''
  };
}
/* Insere ou atualiza pela trava campanha+data+fonte (mantém o id
   existente, para o merge da nuvem não duplicar). Puro. */
function upsertAdSpend(list, entryRaw) {
  var entry = sanitizeAdSpend(entryRaw);
  var out = (list || []).map(sanitizeAdSpend).filter(Boolean);
  if (!entry) return { list: out, action: 'ignored' };
  var key = adSpendKey(entry);
  for (var i = 0; i < out.length; i++) {
    if (adSpendKey(out[i]) === key) {
      entry.id = out[i].id;
      out[i] = entry;
      return { list: out, action: 'updated', entry: entry };
    }
  }
  out.push(entry);
  return { list: out, action: 'added', entry: entry };
}
/* Deduplica uma lista inteira pela trava (última ocorrência vence). */
function dedupeAdSpends(list) {
  var out = [];
  (list || []).forEach(function (a) { out = upsertAdSpend(out, a).list; });
  return out;
}
function campaignAdSpends(campaign, adSpends) {
  if (!campaign) return [];
  return dedupeAdSpends((adSpends || []).filter(function (a) {
    return a && a.campaignId === campaign.id;
  }));
}
/* Converte um lançamento para centavos de R$: BRL direto; moeda da
   campanha via rateToBRL declarado; outra moeda sem taxa = null. */
function adSpendBRL(campaign, a) {
  if (!a) return null;
  if (a.currency === 'BRL') return a.amountCents;
  if (campaign && a.currency === campaign.moeda &&
      typeof campaign.rateToBRL === 'number' && campaign.rateToBRL > 0) {
    return Math.round(a.amountCents / 100 * campaign.rateToBRL * 100);
  }
  return null;
}
/* Gasto efetivo da campanha: havendo lançamentos diários, eles são a
   fonte (o campo legado `gasto` vira só histórico); sem lançamentos,
   vale o gasto legado. Totais por moeda separados, sempre. */
function campaignSpend(campaign, adSpends) {
  var list = campaignAdSpends(campaign, adSpends);
  var byCurrency = { BRL: 0, JPY: 0, USD: 0 };
  if (!list.length) {
    var legacy = campaignGastoBRL(campaign);
    if (campaign) byCurrency[campaign.moeda] = toCents(campaign.gasto);
    return { entries: [], byCurrency: byCurrency, gastoBRL: legacy, fromDaily: false };
  }
  var brl = 0, convertible = true;
  list.forEach(function (a) {
    byCurrency[a.currency] += a.amountCents;
    var v = adSpendBRL(campaign, a);
    if (v == null) convertible = false; else brl += v;
  });
  return { entries: list, byCurrency: byCurrency,
    gastoBRL: convertible ? brl : null, fromDaily: true };
}
function campaignMetrics(campaign, vendas, config, adSpends) {
  var attributedAll = (vendas || []).filter(function (v) {
    return v.campaignId && v.campaignId === campaign.id;
  });
  var attributed = activeSales(attributedAll);
  var receita = 0, lucro = 0, liquido = 0, taxas = 0, reserva = 0;
  attributed.forEach(function (v) {
    var b = saleBreakdown(v, config);
    receita += b.gross;
    lucro += b.lucro;
    liquido += b.netPlataforma;
    taxas += b.fee;
    reserva += b.reserva;
  });
  var reembolsoBruto = 0;
  attributedAll.forEach(function (v) {
    if (isRefunded(v)) reembolsoBruto += saleBreakdown(v, config).gross;
  });
  var spend = campaignSpend(campaign, adSpends);
  var gastoBRL = spend.gastoBRL;
  return {
    numVendas: attributed.length,
    numReembolsos: attributedAll.length - attributed.length,
    receitaBruta: receita,
    /* Base da quebra em % da campanha: vendas brutas incluindo as
       reembolsadas — assim taxas + reserva + reembolsos + lucro
       reconciliam exatamente com o todo exibido (spec §2.3/§8.3). */
    vendasBrutasTotal: receita + reembolsoBruto,
    taxasAtribuidas: taxas,
    reservaAtribuida: reserva,
    reembolsoBruto: reembolsoBruto,
    liquidoAtribuido: liquido,
    lucroAtribuido: lucro,
    gastoOriginalCents: spend.byCurrency[campaign.moeda] || 0,
    gastoByCurrency: spend.byCurrency,
    gastoFromDaily: spend.fromDaily,
    gastoBRL: gastoBRL,
    cac: (gastoBRL != null && attributed.length > 0)
      ? Math.round(gastoBRL / attributed.length) : null,
    roas: (gastoBRL != null && gastoBRL > 0) ? receita / gastoBRL : null,
    resultado: (gastoBRL != null) ? lucro - gastoBRL : null
  };
}
/* Soma do gasto em anúncios já convertido (só campanhas com valor
   em R$ conhecido) — base do KPI "Gasto em anúncios" do painel. */
function adsTotalsBRL(campanhas, adSpends) {
  var total = 0;
  (campanhas || []).forEach(function (c) {
    var g = campaignSpend(c, adSpends).gastoBRL;
    if (g != null) total += g;
  });
  return total;
}
function unattributedCount(vendas) {
  return (vendas || []).filter(function (v) { return !v.campaignId; }).length;
}
/* Resumo por produto: vendas + conta completa + gasto em anúncios
   das campanhas daquele produto (conversível) + lucro após anúncios. */
function productSummaries(vendas, campanhas, config, adSpends) {
  var byProduct = {};
  activeSales(vendas).forEach(function (v) {
    var p = byProduct[v.product];
    if (!p) {
      p = byProduct[v.product] = {
        product: v.product, count: 0, gross: 0, fee: 0,
        netPlataforma: 0, reserva: 0, lucro: 0, gastoAnuncios: 0, lucroAposAnuncios: 0
      };
    }
    var b = saleBreakdown(v, config);
    p.count++; p.gross += b.gross; p.fee += b.fee;
    p.netPlataforma += b.netPlataforma; p.reserva += b.reserva; p.lucro += b.lucro;
  });
  (campanhas || []).forEach(function (c) {
    var p = byProduct[c.produto];
    if (!p) return;
    var g = campaignSpend(c, adSpends).gastoBRL;
    if (g != null) p.gastoAnuncios += g;
  });
  return Object.keys(byProduct).map(function (k) {
    var p = byProduct[k];
    p.lucroAposAnuncios = p.lucro - p.gastoAnuncios;
    return p;
  }).sort(function (a, b) { return b.gross - a.gross; });
}
/* Lucro líquido por período (mês do calendário ou ciclo
   configurado), últimos `months` períodos terminando no período
   que contém refISO — para as barras do painel. D omitido = ciclo
   deste aparelho; D null = calendário. Cada barra carrega
   início/fim/rótulo do período, pra tela escrever o período onde
   o total aparece. */
function monthlyLucro(vendas, config, refISO, months, D) {
  if (D === undefined) D = cycleCloseDay();
  var ref = validISODate(refISO) ? refISO : todayISO();
  var cur = periodOfDate(ref, D);
  var out = [];
  var idx = {};
  for (var i = (months || 6) - 1; i >= 0; i--) {
    var d = new Date(cur.y, cur.m - i, 1);
    var y = d.getFullYear(), m = d.getMonth();
    var key = y + '-' + pad2(m + 1);
    var r = periodRange(y, m, D);
    idx[key] = out.length;
    out.push({ month: key, lucro: 0, count: 0,
      start: r.start, end: r.end, label: periodRangeLabel(y, m, D) });
  }
  activeSales(vendas).forEach(function (v) {
    var key = periodKeyOf(v.date, D);
    if (idx[key] === undefined) return;
    out[idx[key]].lucro += saleBreakdown(v, config).lucro;
    out[idx[key]].count++;
  });
  return out;
}
/* Gasto de anúncios DO PERÍODO (início–fim inclusivos), em
   centavos de R$: só lançamentos diários datados, convertidos
   pela taxa declarada em cada campanha. Lançamento sem conversão
   fica fora e é contado (semConversao) — nunca inventar taxa.
   Gasto legado da campanha (campo `gasto`, sem data) não entra:
   não dá pra saber de que período ele é. Como no KPI do painel,
   isto soma campanhas só como total de gasto (sem %); a conta de
   cada campanha continua separada na ficha dela. */
function periodAdSpendBRL(campanhas, adSpends, startISO, endISO) {
  var gasto = 0, semConversao = 0, lancamentos = 0;
  (campanhas || []).forEach(function (c) {
    campaignAdSpends(c, adSpends).forEach(function (a) {
      if (a.date < startISO || a.date > endISO) return;
      lancamentos++;
      var v = adSpendBRL(c, a);
      if (v == null) semConversao++; else gasto += v;
    });
  });
  return { gastoBRL: gasto, semConversao: semConversao, lancamentos: lancamentos };
}


/* ============ Insights v1.3 (puro) ============ */
function addDaysISO(iso, days) {
  var p = String(iso).split('-');
  var d = new Date(+p[0], +p[1] - 1, +p[2] + (Number(days) || 0));
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
/* Série diária da campanha: gasto (lançamentos), cliques/checkouts
   (null = sem medição naquele dia), vendas atribuídas do dia, CPA do
   dia em R$ (null sem venda ou sem conversão). */
function campaignDailySeries(campaign, vendas, adSpends, config) {
  var byDate = {};
  function slot(date) {
    if (!byDate[date]) byDate[date] = {
      date: date, spendByCurrency: { BRL: 0, JPY: 0, USD: 0 },
      spendBRL: 0, spendConvertible: true, hasSpend: false,
      clicks: null, checkouts: null, sales: 0, receita: 0, lucro: 0
    };
    return byDate[date];
  }
  campaignAdSpends(campaign, adSpends).forEach(function (a) {
    var d = slot(a.date);
    d.hasSpend = true;
    d.spendByCurrency[a.currency] += a.amountCents;
    var v = adSpendBRL(campaign, a);
    if (v == null) d.spendConvertible = false; else d.spendBRL += v;
    if (a.clicks != null) d.clicks = (d.clicks || 0) + a.clicks;
    if (a.checkouts != null) d.checkouts = (d.checkouts || 0) + a.checkouts;
  });
  activeSales(vendas).forEach(function (v) {
    if (!v.campaignId || v.campaignId !== campaign.id) return;
    var d = slot(v.date);
    var b = saleBreakdown(v, config);
    d.sales++; d.receita += b.gross; d.lucro += b.lucro;
  });
  return Object.keys(byDate).sort().map(function (k) {
    var d = byDate[k];
    d.spendBRL = d.spendConvertible ? d.spendBRL : null;
    d.cpa = (d.spendBRL != null && d.sales > 0)
      ? Math.round(d.spendBRL / d.sales) : null;
    return d;
  });
}
/* Por campanha, NUNCA somada com outra: gastou / vendeu / sobrou,
   CPA, margem (líquido médio por venda = lucro médio atribuído;
   sem venda na campanha, usa a média geral como referência e diz
   isso em margemFonte), alerta de CPA acima da margem 2 dias
   seguidos, break-even de hoje e funil. */
function campaignInsights(campaign, vendas, adSpends, config, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var m = campaignMetrics(campaign, vendas, config, adSpends);
  var series = campaignDailySeries(campaign, vendas, adSpends, config);
  var margem = null, margemFonte = null;
  if (m.numVendas > 0) {
    margem = Math.round(m.lucroAtribuido / m.numVendas);
    margemFonte = 'campanha';
  } else {
    var tAll = totals(vendas, config);
    if (tAll.count > 0) {
      margem = Math.round(tAll.lucro / tAll.count);
      margemFonte = 'geral';
    }
  }
  var cpa = (m.gastoBRL != null && m.numVendas > 0)
    ? Math.round(m.gastoBRL / m.numVendas) : null;
  /* Alerta: últimos 2 dias COM gasto, em datas consecutivas, com
     CPA do dia acima da margem (dia com gasto e zero venda conta:
     CPA infinito). Sem margem de referência, não alerta. */
  var spendDays = series.filter(function (d) {
    return d.hasSpend && d.spendBRL != null && d.spendBRL > 0;
  });
  var alerta = false, alertaDias = [];
  if (margem != null && spendDays.length >= 2) {
    var d1 = spendDays[spendDays.length - 2];
    var d2 = spendDays[spendDays.length - 1];
    function acima(d) { return d.sales === 0 || d.cpa > margem; }
    if (addDaysISO(d1.date, 1) === d2.date && acima(d1) && acima(d2)) {
      alerta = true; alertaDias = [d1.date, d2.date];
    }
  }
  /* Break-even de hoje: gasto de hoje (R$) e quanto precisa vender
     em bruto para o lucro cobrir — estimativa pela razão
     lucro/bruto média (campanha, senão geral); sem base, só o lucro
     necessário, sem inventar bruto. */
  var hoje = series.filter(function (d) { return d.date === today; })[0] || null;
  var gastoHojeBRL = hoje ? hoje.spendBRL : null;
  var ratio = null;
  if (m.receitaBruta > 0 && m.lucroAtribuido > 0) ratio = m.lucroAtribuido / m.receitaBruta;
  else {
    var t2 = totals(vendas, config);
    if (t2.gross > 0 && t2.lucro > 0) ratio = t2.lucro / t2.gross;
  }
  var breakEven = {
    gastoHojeBRL: gastoHojeBRL,
    lucroNecessario: gastoHojeBRL,
    brutoEstimado: (gastoHojeBRL != null && ratio)
      ? Math.ceil(gastoHojeBRL / ratio) : null,
    vendasHoje: hoje ? hoje.sales : 0,
    lucroHoje: hoje ? hoje.lucro : 0
  };
  /* Funil: só soma o que foi medido; etapa sem nenhuma medição =
     null ("sem medição" na tela). */
  var clicks = null, checkouts = null;
  campaignAdSpends(campaign, adSpends).forEach(function (a) {
    if (a.clicks != null) clicks = (clicks || 0) + a.clicks;
    if (a.checkouts != null) checkouts = (checkouts || 0) + a.checkouts;
  });
  return {
    metrics: m, series: series, cpa: cpa, margem: margem,
    margemFonte: margemFonte, alertaCPA: alerta, alertaDias: alertaDias,
    breakEven: breakEven,
    funnel: { clicks: clicks, checkouts: checkouts, sales: m.numVendas },
    sobrou: m.resultado
  };
}
/* ============ Caixa de decisões da campanha (puro) ============
   Estudo 9 sites (2026-12-20), ideia 1: pendência vira pergunta
   curta com 2 respostas — "Pausar" ou "Decidir depois". O app NÃO
   executa ação externa nenhuma (não pausa no Meta, não chama API):
   o botão só ANOTA a decisão neste aparelho, ou ADIA a pergunta
   para amanhã. Pausar de verdade é a pessoa, no Gerenciador.
   A anotação vale para AQUELE alerta (campanha + os 2 dias do
   alerta): alerta novo (outros dias) pergunta de novo. Cada
   campanha decide na sua conta — nunca somadas. Registro local
   separado do estado/backup/nuvem (chave ven-decisoes-campanha):
   decisão de aparelho não viaja nem sobrescreve nada. */
function decisaoKey(campaignId, alertaDias) {
  return String(campaignId || '') + '|' + (alertaDias || []).join('|');
}
function sanitizeDecisaoCampanha(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.campaignId !== 'string' || !raw.campaignId) return null;
  if (raw.escolha !== 'pausar' && raw.escolha !== 'depois') return null;
  var dias = Array.isArray(raw.alertaDias)
    ? raw.alertaDias.filter(validISODate) : [];
  if (dias.length !== 2) return null;
  var registradoEm = validISODate(raw.registradoEm) ? raw.registradoEm : null;
  if (!registradoEm) return null;
  var adiarAte = validISODate(raw.adiarAte) ? raw.adiarAte : null;
  if (raw.escolha === 'depois' && !adiarAte) {
    adiarAte = addDaysISO(registradoEm, 1);
  }
  return {
    campaignId: raw.campaignId, alertaDias: dias.slice(),
    escolha: raw.escolha, registradoEm: registradoEm,
    adiarAte: raw.escolha === 'depois' ? adiarAte : null
  };
}
/* Lista higienizada, uma anotação por alerta (a última vence). */
function sanitizeDecisoesCampanha(list) {
  var byKey = {}, order = [];
  (Array.isArray(list) ? list : []).forEach(function (raw) {
    var d = sanitizeDecisaoCampanha(raw);
    if (!d) return;
    var k = decisaoKey(d.campaignId, d.alertaDias);
    if (!byKey[k]) order.push(k);
    byKey[k] = d;
  });
  return order.map(function (k) { return byKey[k]; });
}
/* Anota a escolha (puro): 'pausar' registra a decisão; 'depois'
   adia a pergunta para amanhã. Devolve lista nova + registro. */
function registrarDecisaoCampanha(list, campaignId, alertaDias, escolha, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var registro = sanitizeDecisaoCampanha({
    campaignId: campaignId, alertaDias: alertaDias, escolha: escolha,
    registradoEm: today,
    adiarAte: escolha === 'depois' ? addDaysISO(today, 1) : null
  });
  var out = sanitizeDecisoesCampanha(list);
  if (!registro) return { list: out, registro: null };
  var k = decisaoKey(registro.campaignId, registro.alertaDias);
  out = out.filter(function (d) {
    return decisaoKey(d.campaignId, d.alertaDias) !== k;
  });
  out.push(registro);
  return { list: out, registro: registro };
}
function removerDecisaoCampanha(list, campaignId, alertaDias) {
  var k = decisaoKey(campaignId, alertaDias);
  return sanitizeDecisoesCampanha(list).filter(function (d) {
    return decisaoKey(d.campaignId, d.alertaDias) !== k;
  });
}
/* Estado da pergunta HOJE: 'perguntar' (sem anotação, ou adiamento
   vencido — a pergunta volta), 'pausar-anotado' (decidiu pausar
   este alerta; não pergunta de novo pelos mesmos dias) ou 'adiado'
   (decidiu depois e o prazo ainda não chegou). */
function estadoDecisaoCampanha(list, campaignId, alertaDias, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var k = decisaoKey(campaignId, alertaDias);
  var registro = sanitizeDecisoesCampanha(list).filter(function (d) {
    return decisaoKey(d.campaignId, d.alertaDias) === k;
  })[0] || null;
  if (!registro) return { estado: 'perguntar', registro: null };
  if (registro.escolha === 'pausar') {
    return { estado: 'pausar-anotado', registro: registro };
  }
  if (registro.adiarAte && today < registro.adiarAte) {
    return { estado: 'adiado', registro: registro };
  }
  return { estado: 'perguntar', registro: registro };
}
/* Order bump + ticket + líquido por venda (só vendas ativas). */
function bumpStats(vendas, config) {
  var act = activeSales(vendas);
  var t = totals(act, config);
  var bumps = act.filter(function (v) { return !!v.isBump; }).length;
  return {
    sales: t.count, bumps: bumps,
    bumpRate: t.count > 0 ? bumps / t.count : null,
    ticketMedio: t.count > 0 ? Math.round(t.gross / t.count) : null,
    liquidoPorVenda: t.count > 0 ? Math.round(t.netPlataforma / t.count) : null,
    lucroPorVenda: t.count > 0 ? Math.round(t.lucro / t.count) : null
  };
}
/* Calendário de repasse: liberação = data da venda + dias da
   plataforma (config.payoutDays). "A caminho" = liberação de hoje
   em diante, com data e líquido de cada venda. */
function payoutCalendar(vendas, config, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var cfg = sanitizeConfig(config);
  var items = activeSales(vendas).map(function (v) {
    var days = cfg.payoutDays[v.channel];
    if (typeof days !== 'number') days = 2;
    var b = saleBreakdown(v, cfg);
    return {
      id: v.id, product: v.product, channel: v.channel, date: v.date,
      releaseDate: addDaysISO(v.date, days), payoutDays: days,
      gross: b.gross, netPlataforma: b.netPlataforma
    };
  }).sort(function (a, b) {
    return a.releaseDate < b.releaseDate ? -1 : a.releaseDate > b.releaseDate ? 1 : 0;
  });
  var upcoming = items.filter(function (i) { return i.releaseDate >= today; });
  var released = items.filter(function (i) { return i.releaseDate < today; });
  function sum(list) {
    return list.reduce(function (acc, i) { return acc + i.netPlataforma; }, 0);
  }
  return { items: items, upcoming: upcoming, upcomingTotal: sum(upcoming),
    releasedTotal: sum(released), today: today };
}
/* Semana × semana: últimos 7 dias (incl. hoje) × 7 anteriores.
   Gasto só dos lançamentos diários convertíveis (gasto legado de
   campanha não tem data diária — fica fora, sem inventar quebra). */
function weekCompare(vendas, campanhas, adSpends, config, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var curStart = addDaysISO(today, -6), prevStart = addDaysISO(today, -13);
  var prevEnd = addDaysISO(today, -7);
  function inRange(date, a, b) { return date >= a && date <= b; }
  function salesIn(a, b) {
    var list = activeSales(vendas).filter(function (v) { return inRange(v.date, a, b); });
    var t = totals(list, config);
    return { count: t.count, gross: t.gross, liquido: t.netPlataforma, lucro: t.lucro };
  }
  var campById = {};
  (campanhas || []).forEach(function (c) { campById[c.id] = c; });
  function spendIn(a, b) {
    var total = 0, unconverted = 0;
    dedupeAdSpends(adSpends || []).forEach(function (e) {
      if (!inRange(e.date, a, b)) return;
      var v = adSpendBRL(campById[e.campaignId] || null, e);
      if (v == null) unconverted++; else total += v;
    });
    return { gastoBRL: total, unconverted: unconverted };
  }
  var cur = salesIn(curStart, today), prev = salesIn(prevStart, prevEnd);
  var curSpend = spendIn(curStart, today), prevSpend = spendIn(prevStart, prevEnd);
  function delta(c, p) {
    return { atual: c, anterior: p, diff: c - p,
      dir: c > p ? 'up' : c < p ? 'down' : 'flat' };
  }
  return {
    curStart: curStart, curEnd: today, prevStart: prevStart, prevEnd: prevEnd,
    vendas: delta(cur.count, prev.count),
    liquido: delta(cur.liquido, prev.liquido),
    lucro: delta(cur.lucro, prev.lucro),
    gasto: delta(curSpend.gastoBRL, prevSpend.gastoBRL),
    gastoSemConversao: curSpend.unconverted + prevSpend.unconverted
  };
}
/* Resultado do DIA (redistribuição 2026-12-20): lucro das vendas
   de hoje − gasto de anúncio lançado hoje (convertido pela taxa
   declarada de cada campanha; lançamento sem conversão fica fora
   e é contado à parte, sem inventar valor). É a resposta do
   cartão marinho: "o negócio se paga hoje?". A % é do bruto de
   hoje (sem venda hoje, sem % — nunca sobre zero). Estado:
   'paga' (resultado >= 0 com movimento), 'nao-paga' (< 0) ou
   'sem-movimento' (nenhuma venda nem gasto hoje). O detalhe por
   campanha continua nunca somado — mora na ficha de cada uma. */
function dayResult(vendas, campanhas, adSpends, config, refISO) {
  var today = validISODate(refISO) ? refISO : todayISO();
  var hoje = activeSales(vendas).filter(function (v) { return v.date === today; });
  var t = totals(hoje, config);
  var campById = {};
  (campanhas || []).forEach(function (c) { campById[c.id] = c; });
  var gasto = 0, semConversao = 0, lancamentos = 0;
  dedupeAdSpends(adSpends || []).forEach(function (e) {
    if (e.date !== today) return;
    lancamentos++;
    var v = adSpendBRL(campById[e.campaignId] || null, e);
    if (v == null) semConversao++; else gasto += v;
  });
  var resultado = t.lucro - gasto;
  var movimento = t.count > 0 || lancamentos > 0;
  return {
    date: today, count: t.count, gross: t.gross, lucro: t.lucro,
    gastoBRL: gasto, gastoSemConversao: semConversao,
    resultado: resultado,
    pctDoBruto: formatarPorcento(resultado, t.gross),
    estado: !movimento ? 'sem-movimento' : (resultado >= 0 ? 'paga' : 'nao-paga')
  };
}
/* Quantidade de vendas por produto × plataforma (só ativas). */
function productPlatformCounts(vendas) {
  var by = {};
  activeSales(vendas).forEach(function (v) {
    if (!by[v.product]) {
      by[v.product] = { product: v.product, total: 0, byChannel: {} };
      CHANNEL_KEYS.forEach(function (ch) { by[v.product].byChannel[ch] = 0; });
    }
    by[v.product].total++;
    if (by[v.product].byChannel[v.channel] == null) by[v.product].byChannel[v.channel] = 0;
    by[v.product].byChannel[v.channel]++;
  });
  return Object.keys(by).map(function (k) { return by[k]; })
    .sort(function (a, b) { return b.total - a.total; });
}
/* Origem da venda por plataforma (spec §2.3): Kiwify × Hotmart (×
   Eduzz, se houver) em BALDES SEPARADOS — cada canal com sua conta
   completa; o total geral só entra como base nomeada da % de
   origem, nunca como linha somada no lugar dos baldes. */
function channelSummaries(vendas, config) {
  var by = {};
  CHANNEL_KEYS.forEach(function (ch) {
    by[ch] = { channel: ch, count: 0, gross: 0, fee: 0,
      netPlataforma: 0, reserva: 0, lucro: 0,
      refundCount: 0, refundGross: 0 };
  });
  (vendas || []).forEach(function (v) {
    var c = by[v.channel] || (by[v.channel] = { channel: v.channel,
      count: 0, gross: 0, fee: 0, netPlataforma: 0, reserva: 0,
      lucro: 0, refundCount: 0, refundGross: 0 });
    var b = saleBreakdown(v, config);
    if (isRefunded(v)) { c.refundCount++; c.refundGross += b.gross; return; }
    c.count++; c.gross += b.gross; c.fee += b.fee;
    c.netPlataforma += b.netPlataforma; c.reserva += b.reserva;
    c.lucro += b.lucro;
  });
  return CHANNEL_KEYS.map(function (ch) { return by[ch]; })
    .filter(function (c) { return c.count > 0 || c.refundCount > 0; });
}

/* ============ Importação de relatório da plataforma (puro) ============
   O usuário exporta o relatório de vendas da plataforma (CSV) e o
   app faz o resto: reconhece as colunas por apelidos (sem acento,
   caixa baixa), só importa vendas aprovadas/completas quando há
   coluna de status, converte valores pt-BR e datas flexíveis, e
   deduplica por (canal + txid) ou, sem txid, por (canal + data +
   produto + bruto). Vendas manuais nunca são removidas nem bloqueiam
   a importação. */
var CSV_ALIASES = {
  date: ['data', 'data da venda', 'data de criacao', 'created', 'date', 'data do pedido'],
  product: ['produto', 'product', 'nome do produto', 'item'],
  gross: ['valor', 'preco', 'total', 'amount', 'valor da venda', 'valor bruto', 'preco de venda'],
  status: ['status', 'situacao', 'situacao da venda', 'status da venda'],
  txid: ['transacao', 'id', 'codigo', 'pedido', 'order', 'id da transacao', 'codigo da transacao', 'numero do pedido']
};
var STATUS_APPROVED = ['aprovada', 'aprovado', 'completa', 'completo', 'paga', 'pago',
  'approved', 'paid', 'complete', 'completed', 'aprovada/completa', 'concluida', 'concluido'];

function normalizeHeader(s) {
  return String(s == null ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ').trim();
}
/* Parser CSV tolerante: delimitador ; ou , (detectado no cabeçalho),
   campos entre aspas (com "" escapado), BOM e CRLF. */
function parseCSV(text) {
  var s = String(text == null ? '' : text);
  if (s.charCodeAt(0) === 0xFEFF) s = s.slice(1);
  var firstLine = s.split(/\r\n|\r|\n/, 1)[0] || '';
  var delim = firstLine.indexOf(';') >= 0 ? ';' : ',';
  var rows = [], row = [], field = '', inQuotes = false, i, ch;
  function endField() { row.push(field); field = ''; }
  function endRow() { endField(); rows.push(row); row = []; }
  for (i = 0; i < s.length; i++) {
    ch = s[i];
    if (inQuotes) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      endField();
    } else if (ch === '\n') {
      endRow();
    } else if (ch === '\r') {
      /* CRLF: o \n seguinte fecha a linha; \r sozinho também fecha */
      if (s[i + 1] !== '\n') endRow();
    } else field += ch;
  }
  if (field.length || row.length) endRow();
  return rows.filter(function (r) {
    return r.some(function (c) { return String(c).trim() !== ''; });
  });
}
/* "47,00" | "R$ 47,00" | "47.00" | "1.234,56" → centavos (ou null). */
function parseGrossToCents(raw) {
  if (raw == null) return null;
  var s = String(raw).replace(/R\$\s*/gi, '').replace(/\s+/g, '').trim();
  if (!s) return null;
  if (s.indexOf('.') >= 0 && s.indexOf(',') >= 0) {
    s = s.replace(/\./g, '').replace(',', '.'); /* 1.234,56 → 1234.56 */
  } else if (s.indexOf(',') >= 0) {
    s = s.replace(',', '.');
  }
  var v = parseFloat(s);
  if (!isFinite(v) || v <= 0) return null;
  return Math.round(v * 100);
}
/* dd/mm/yyyy | dd/mm/yyyy hh:mm | yyyy-mm-dd → ISO (ou null). */
function parseDateFlex(raw) {
  if (raw == null) return null;
  var s = String(raw).trim();
  var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + pad2(+m[2]) + '-' + pad2(+m[3]);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) {
    var d = +m[1], mo = +m[2];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return m[3] + '-' + pad2(mo) + '-' + pad2(d);
  }
  return null;
}
function matchColumns(headerRow) {
  var norm = headerRow.map(normalizeHeader);
  var cols = {};
  Object.keys(CSV_ALIASES).forEach(function (key) {
    cols[key] = -1;
    for (var i = 0; i < norm.length; i++) {
      if (CSV_ALIASES[key].indexOf(norm[i]) >= 0) { cols[key] = i; break; }
    }
  });
  return cols;
}
function dedupeKeyTxid(channel, txid) { return channel + '|tx|' + txid; }
function dedupeKeyComposite(channel, date, product, grossCents) {
  return channel + '|cp|' + date + '|' + normalizeHeader(product) + '|' + grossCents;
}
/* Importa as vendas de um CSV de UM canal. Devolve as vendas novas
   (já higienizadas, origin 'import') e os contadores do resumo. */
function importSalesFromCSV(text, channel, existingVendas) {
  var result = { vendas: [], imported: 0, duplicates: 0, skipped: 0 };
  var rows = parseCSV(text);
  if (!rows.length) return result;
  var cols = matchColumns(rows[0]);
  if (cols.gross < 0) { result.skipped = Math.max(0, rows.length - 1); return result; }
  var seen = {};
  (existingVendas || []).forEach(function (v) {
    if (v.txid) seen[dedupeKeyTxid(v.channel, v.txid)] = true;
    if (v.origin === 'import') {
      seen[dedupeKeyComposite(v.channel, v.date, v.product, toCents(v.gross))] = true;
    }
  });
  for (var r = 1; r < rows.length; r++) {
    var row = rows[r];
    function cell(idx) { return idx >= 0 && idx < row.length ? String(row[idx]).trim() : ''; }
    if (cols.status >= 0) {
      var st = normalizeHeader(cell(cols.status));
      if (STATUS_APPROVED.indexOf(st) < 0) { result.skipped++; continue; }
    }
    var grossCents = parseGrossToCents(cell(cols.gross));
    var date = cols.date >= 0 ? parseDateFlex(cell(cols.date)) : todayISO();
    if (grossCents == null || !date) { result.skipped++; continue; }
    var product = cols.product >= 0 ? cell(cols.product) : '';
    var txid = cols.txid >= 0 ? cell(cols.txid) : '';
    var key = txid ? dedupeKeyTxid(channel, txid)
      : dedupeKeyComposite(channel, date, product || DEFAULT_PRODUCT, grossCents);
    if (seen[key]) { result.duplicates++; continue; }
    seen[key] = true;
    var venda = sanitizeVenda({
      id: newId(),
      date: date,
      product: product || DEFAULT_PRODUCT,
      channel: channel,
      gross: grossCents / 100,
      txid: txid || null,
      origin: 'import'
    });
    if (!venda) { result.skipped++; continue; }
    result.vendas.push(venda);
    result.imported++;
  }
  return result;
}

/* ============ Higienização / estado ============ */
function sanitizeConfig(raw) {
  var c = (raw && typeof raw === 'object') ? raw : {};
  var fees = (c.fees && typeof c.fees === 'object') ? c.fees : {};
  function feeOf(ch) {
    var f = (fees[ch] && typeof fees[ch] === 'object') ? fees[ch] : {};
    var d = DEFAULT_CONFIG.fees[ch];
    return {
      pct: (typeof f.pct === 'number' && isFinite(f.pct)) ? f.pct : d.pct,
      fixed: (typeof f.fixed === 'number' && isFinite(f.fixed)) ? round2(f.fixed) : d.fixed
    };
  }
  var feesOut = {};
  CHANNEL_KEYS.forEach(function (ch) { feesOut[ch] = feeOf(ch); });
  var payoutIn = (c.payoutDays && typeof c.payoutDays === 'object') ? c.payoutDays : {};
  var payoutOut = {};
  CHANNEL_KEYS.forEach(function (ch) {
    var d = Number(payoutIn[ch]);
    payoutOut[ch] = (isFinite(d) && d >= 0 && d <= 365)
      ? Math.round(d) : DEFAULT_CONFIG.payoutDays[ch];
  });
  return {
    taxPct: (typeof c.taxPct === 'number' && isFinite(c.taxPct) && c.taxPct >= 0 && c.taxPct <= 100)
      ? c.taxPct : DEFAULT_CONFIG.taxPct,
    payoutDays: payoutOut,
    fees: feesOut,
    saqueFee: (typeof c.saqueFee === 'number' && isFinite(c.saqueFee) && c.saqueFee >= 0)
      ? round2(c.saqueFee) : DEFAULT_CONFIG.saqueFee
  };
}
function validISODate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}
function sanitizeVenda(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  var gross = Number(raw.gross);
  if (!isFinite(gross) || gross <= 0) return null;
  return {
    id: raw.id,
    date: validISODate(raw.date) ? raw.date : todayISO(),
    product: typeof raw.product === 'string' && raw.product ? raw.product : DEFAULT_PRODUCT,
    channel: CHANNELS[raw.channel] ? raw.channel : 'kiwify',
    gross: round2(gross),
    /* txid: id da transação no relatório da plataforma (null em
       venda manual). origin: 'manual' | 'import' — base do dedupe.
       campaignId: campanha de anúncios à qual a venda é atribuída
       (null = sem atribuição; importadas começam sem atribuição). */
    txid: (typeof raw.txid === 'string' && raw.txid.trim()) ? raw.txid.trim() : null,
    origin: raw.origin === 'import' ? 'import' : 'manual',
    campaignId: (typeof raw.campaignId === 'string' && raw.campaignId) ? raw.campaignId : null,
    /* v1.3: order bump e status. Reembolsada sai dos totais de
       venda e aparece em linha própria. */
    isBump: raw.isBump === true,
    status: raw.status === 'reembolsada' ? 'reembolsada' : 'aprovada'
  };
}
function sanitizeDespesa(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  var amount = Number(raw.amount);
  if (!isFinite(amount) || amount === 0) return null;
  return {
    id: raw.id,
    date: validISODate(raw.date) ? raw.date : todayISO(),
    desc: typeof raw.desc === 'string' ? raw.desc : '',
    currency: CURRENCIES.indexOf(raw.currency) >= 0 ? raw.currency : 'BRL',
    amount: round2(amount)
  };
}
function sanitizeSaque(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  var amount = Number(raw.amount);
  if (!isFinite(amount) || amount <= 0) return null;
  var fee = Number(raw.fee);
  return {
    id: raw.id,
    date: validISODate(raw.date) ? raw.date : todayISO(),
    amount: round2(amount),
    fee: isFinite(fee) && fee >= 0 ? round2(fee) : 0
  };
}
function sanitizeCampanha(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'string' || !raw.id) return null;
  var gasto = Number(raw.gasto);
  if (!isFinite(gasto) || gasto < 0) return null;
  var rate = (raw.rateToBRL == null) ? null : Number(raw.rateToBRL);
  return {
    id: raw.id,
    nome: typeof raw.nome === 'string' && raw.nome ? raw.nome : 'Campanha',
    produto: typeof raw.produto === 'string' && raw.produto ? raw.produto : DEFAULT_PRODUCT,
    inicio: validISODate(raw.inicio) ? raw.inicio : todayISO(),
    fim: validISODate(raw.fim) ? raw.fim : null,
    moeda: CURRENCIES.indexOf(raw.moeda) >= 0 ? raw.moeda : 'BRL',
    gasto: round2(gasto),
    rateToBRL: (rate != null && isFinite(rate) && rate > 0) ? rate : null
  };
}
function sanitizeState(raw) {
  var s = (raw && typeof raw === 'object') ? raw : {};
  function list(arr, fn) {
    return Array.isArray(arr) ? arr.map(fn).filter(Boolean) : [];
  }
  return {
    vendas: list(s.vendas, sanitizeVenda),
    despesas: list(s.despesas, sanitizeDespesa),
    saques: list(s.saques, sanitizeSaque),
    campanhas: list(s.campanhas, sanitizeCampanha),
    adSpends: dedupeAdSpends(list(s.adSpends, sanitizeAdSpend)),
    config: sanitizeConfig(s.config)
  };
}
/* Aceita o payload de backup ({app, version, exportedAt, data}) ou o
   estado puro. */
function extractState(raw) {
  if (raw && typeof raw === 'object' && raw.data && typeof raw.data === 'object' &&
      (Array.isArray(raw.data.vendas) || Array.isArray(raw.data.despesas) ||
       Array.isArray(raw.data.saques) || Array.isArray(raw.data.campanhas) ||
       Array.isArray(raw.data.adSpends) || raw.data.config)) {
    return raw.data;
  }
  return raw;
}
/* Resumo que a Salro Central exibe: calculado pelo próprio app, com
   a matemática de breakdown (centavos inteiros). vendasMes conta só
   as vendas cuja data cai no período de referência (mês do
   calendário ou ciclo configurado neste aparelho — D omitido;
   D null força calendário); totais conta todas. `periodo` escreve
   início/fim/rótulo pra quem lê o resumo saber de que período é o
   total. */
function resumoShape(t) {
  return {
    qtd: t.count, bruto: t.gross, liquido: t.netPlataforma,
    reserva: t.reserva, lucro: t.lucro
  };
}
function buildResumo(state, refISO, D) {
  if (D === undefined) D = cycleCloseDay();
  var s = sanitizeState(state);
  var ref = validISODate(refISO) ? refISO : todayISO();
  var per = periodOfDate(ref, D);
  var doMes = s.vendas.filter(function (v) {
    return periodKeyOf(v.date, D) === per.key;
  });
  return {
    mes: per.key,
    periodo: {
      inicio: per.start, fim: per.end, rotulo: per.label,
      ciclo: per.ciclo,
      diaInicio: D ? cycleStartDayForClose(D) : 1,
      diaFechamento: D || null
    },
    vendasMes: resumoShape(totals(doMes, s.config)),
    totais: resumoShape(totals(s.vendas, s.config))
  };
}
function buildBackupPayload(state) {
  var s = sanitizeState(state);
  var data = {
    vendas: s.vendas, despesas: s.despesas, saques: s.saques,
    campanhas: s.campanhas, adSpends: s.adSpends, config: s.config,
    resumo: buildResumo(s)
  };
  return {
    app: 'salro-vendas',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: data
  };
}
/* Junta por id (nunca apaga): item importado com id já existente
   substitui o local; os demais são acrescentados. A config importada
   só substitui a local se o backup trouxer uma. */
function mergeImport(existing, incomingRaw) {
  var cur = sanitizeState(existing);
  var incRaw = extractState(incomingRaw);
  var inc = sanitizeState(incRaw);
  var added = 0, updated = 0;
  function mergeList(curList, incList) {
    var byId = {};
    curList.forEach(function (it) { byId[it.id] = it; });
    incList.forEach(function (it) {
      if (byId[it.id]) updated++; else added++;
      byId[it.id] = it;
    });
    return Object.keys(byId).map(function (k) { return byId[k]; });
  }
  var hasConfig = !!(incRaw && typeof incRaw === 'object' && incRaw.config);
  /* Lançamentos de gasto: merge pela trava campanha+data+fonte —
     importar de novo atualiza, nunca duplica. */
  var mergedSpends = cur.adSpends;
  inc.adSpends.forEach(function (a) {
    var r = upsertAdSpend(mergedSpends, a);
    if (r.action === 'added') added++; else if (r.action === 'updated') updated++;
    mergedSpends = r.list;
  });
  return {
    state: {
      vendas: mergeList(cur.vendas, inc.vendas),
      despesas: mergeList(cur.despesas, inc.despesas),
      saques: mergeList(cur.saques, inc.saques),
      campanhas: mergeList(cur.campanhas, inc.campanhas),
      adSpends: mergedSpends,
      config: hasConfig ? inc.config : cur.config
    },
    added: added, updated: updated
  };
}

/* Junção da NUVEM — semântica diferente do mergeImport de arquivo:
   item da nuvem com id novo entra; id já existente mantém a versão
   LOCAL; nada é apagado; a config fica a local (é preferência do
   aparelho, não dado). */
function mergeCloudDownload(existing, incomingRaw) {
  var cur = sanitizeState(existing);
  var inc = sanitizeState(extractState(incomingRaw));
  var added = 0, updated = 0;
  function addOnly(curList, incList) {
    var ids = {};
    curList.forEach(function (it) { ids[it.id] = true; });
    var out = curList.slice();
    incList.forEach(function (it) {
      if (!ids[it.id]) { out.push(it); ids[it.id] = true; added++; }
    });
    return out;
  }
  /* Lançamentos de gasto são a exceção ao "local vence": a Muse
     grava o gasto do dia na nuvem (fonte meta-auto) e a atualização
     precisa chegar ao aparelho. A trava campanha+data+fonte faz o
     lançamento da nuvem ATUALIZAR o do mesmo dia sem duplicar e sem
     apagar os lançamentos manuais nem os outros dias. */
  var mergedSpends = cur.adSpends;
  inc.adSpends.forEach(function (a) {
    var before = mergedSpends.filter(function (x) {
      return adSpendKey(x) === adSpendKey(a);
    })[0];
    var r = upsertAdSpend(mergedSpends, a);
    if (r.action === 'added') added++;
    else if (r.action === 'updated' && before &&
      JSON.stringify(before) !== JSON.stringify(r.entry)) updated++;
    mergedSpends = r.list;
  });
  return {
    state: {
      vendas: addOnly(cur.vendas, inc.vendas),
      despesas: addOnly(cur.despesas, inc.despesas),
      saques: addOnly(cur.saques, inc.saques),
      campanhas: addOnly(cur.campanhas, inc.campanhas),
      adSpends: mergedSpends,
      config: cur.config
    },
    added: added, updated: updated
  };
}
/* Trava de segurança do envio: nunca sobrescrever em silêncio um
   backup da nuvem com MAIS vendas por um aparelho com MENOS. */
function shouldBlockUpload(localCount, remoteCount) {
  return (Number(remoteCount) || 0) > (Number(localCount) || 0);
}

/* ============ Exportar Excel (.xlsx) ============
   Planilha gerada no próprio aparelho, sem biblioteca: ZIP sem
   compressão (store) + XML das planilhas — mesmo gerador da Salro
   Central v2.7.0. Regra dele (2026-11-29): moedas NUNCA se misturam
   na mesma coluna nem no mesmo total. Por isso: vendas, resumo,
   campanhas (valores já convertidos) e saques são R$; as despesas
   vão numa planilha POR MOEDA (R$, ¥ e US$ separados). Valores
   monetários entram como NÚMEROS em reais (centavos ÷ 100); nas
   planilhas de ¥ o número é o valor em ienes, como o app guarda. */
var EXCEL_CURRENCY_LABEL = { BRL: 'R$', JPY: '¥', USD: 'US$' };
function excelSheets(rawState, D) {
  if (D === undefined) D = cycleCloseDay();
  var s = sanitizeState(rawState);
  var cfg = s.config;
  function n(cents) { return round2((Number(cents) || 0) / 100); }
  /* Célula de %: número real formatado em % (spec §5), ao lado do
     valor; sem base (todo zero) a célula fica vazia, nunca 0%. */
  function pc(parte, todo) {
    var v = porcentoNumero(parte, todo);
    return v == null ? '' : { pct: v };
  }
  var sheets = [];

  /* Vendas — a conta completa de cada uma, em R$ */
  var vRows = [['Data', 'Produto', 'Canal', 'Campanha', 'Bump', 'Status', 'Bruto (R$)', 'Taxa (R$)',
    'Taxa (% do bruto)', 'Líquido plataforma (R$)', 'Líquido (% do bruto)',
    'Reserva (R$)', 'Reserva (% do bruto)', 'Lucro (R$)', 'Lucro (% do bruto)']];
  var campNameById = {};
  s.campanhas.forEach(function (c) { campNameById[c.id] = c.nome; });
  var sorted = s.vendas.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  });
  sorted.forEach(function (v) {
    var b = saleBreakdown(v, cfg);
    vRows.push([v.date, v.product, CHANNELS[v.channel] || v.channel,
      v.campaignId ? (campNameById[v.campaignId] || '') : '',
      v.isBump ? 'sim' : 'não', isRefunded(v) ? 'reembolsada' : 'aprovada',
      n(b.gross), n(b.fee), pc(b.fee, b.gross),
      n(b.netPlataforma), pc(b.netPlataforma, b.gross),
      n(b.reserva), pc(b.reserva, b.gross),
      n(b.lucro), pc(b.lucro, b.gross)]);
  });
  var tv = totals(s.vendas, cfg);
  if (sorted.length) {
    vRows.push(['Total (sem reembolsos)', '', '', '', '', '', n(tv.gross), n(tv.fee),
      pc(tv.fee, tv.gross), n(tv.netPlataforma), pc(tv.netPlataforma, tv.gross),
      n(tv.reserva), pc(tv.reserva, tv.gross), n(tv.lucro), pc(tv.lucro, tv.gross)]);
    if (tv.refundCount) {
      vRows.push(['Reembolsos (' + tv.refundCount + ')', '', '', '', '', '',
        n(tv.refundGross), '', '', n(tv.refundNet), '', '', '', '', '']);
    }
  }
  sheets.push({ name: 'Vendas', rows: vRows });

  /* Resumo — período atual (mês do calendário ou ciclo
     configurado, com o período escrito na linha) e total geral.
     Anúncios do período: só lançamentos diários datados dentro do
     período, convertidos; sem conversão ou gasto legado sem data
     ficam fora (nota no fim da aba). */
  var per = periodOfDate(todayISO(), D);
  var doMes = s.vendas.filter(function (v) {
    return periodKeyOf(v.date, D) === per.key;
  });
  var tm = totals(doMes, cfg);
  var ads = adsTotalsBRL(s.campanhas, s.adSpends);
  var adsPer = periodAdSpendBRL(s.campanhas, s.adSpends, per.start, per.end);
  var adsPerVal = adsPer.lancamentos && !adsPer.semConversao ? adsPer.gastoBRL : null;
  /* Gasto/lucro após anúncios do total geral ficam SEM %: somam
     campanhas, e a % de gasto só existe por campanha separada
     (aba Campanhas) — regra dele, campanhas nunca somadas. */
  var bsX = bumpStats(s.vendas, cfg);
  sheets.push({ name: 'Resumo', rows: [
    ['', 'Vendas', 'Bruto (R$)', 'Taxas (R$)', 'Taxas (% do bruto)',
      'Líquido plataforma (R$)', 'Líquido (% do bruto)',
      'Reserva (R$)', 'Reserva (% do bruto)', 'Lucro (R$)',
      'Lucro (% do bruto)', 'Gasto em anúncios (R$)', 'Lucro após anúncios (R$)'],
    [(D ? 'Período atual (' + per.label + ' · ciclo: começa dia ' +
        cycleStartDayForClose(D) + ', fecha dia ' + D + ')'
        : 'Mês atual (' + per.key + ' · ' + per.label + ')'),
      tm.count, n(tm.gross), n(tm.fee),
      pc(tm.fee, tm.gross), n(tm.netPlataforma), pc(tm.netPlataforma, tm.gross),
      n(tm.reserva), pc(tm.reserva, tm.gross), n(tm.lucro),
      pc(tm.lucro, tm.gross),
      adsPerVal != null ? n(adsPerVal) : '',
      adsPerVal != null ? n(tm.lucro - adsPerVal) : ''],
    ['Total geral', tv.count, n(tv.gross), n(tv.fee), pc(tv.fee, tv.gross),
      n(tv.netPlataforma), pc(tv.netPlataforma, tv.gross),
      n(tv.reserva), pc(tv.reserva, tv.gross), n(tv.lucro),
      pc(tv.lucro, tv.gross), n(ads), n(tv.lucro - ads)],
    [],
    ['Order bump (bumps)', bsX.bumps, 'de (vendas)', bsX.sales,
      'Bump rate (% das vendas)', bsX.bumpRate == null ? '' : { pct: bsX.bumpRate }],
    [],
    ['Anúncios do período: só lançamentos diários datados dentro do período (' +
      per.label + '), convertidos pela taxa declarada em cada campanha.' +
      (adsPer.semConversao
        ? ' ' + adsPer.semConversao + ' lançamento(s) sem taxa de conversão ficaram fora — por isso a célula ficou vazia.'
        : '') +
      ' Gasto antigo de campanha sem data não entra no período; ele continua no total geral.']
  ] });

  /* Origem das vendas — um balde por plataforma, nunca somados;
     a % de origem usa o bruto total só como base nomeada. */
  var oRows = [['Plataforma', 'Vendas', 'Bruto (R$)',
    'Origem (% das vendas brutas totais)', 'Taxas (R$)',
    'Taxas (% do bruto da plataforma)', 'Líquido plataforma (R$)',
    'Líquido (% do bruto da plataforma)', 'Reserva (R$)',
    'Lucro (R$)', 'Lucro (% do bruto da plataforma)',
    'Reembolsos (qtd)', 'Reembolsos bruto (R$)']];
  channelSummaries(s.vendas, cfg).forEach(function (c) {
    oRows.push([CHANNELS[c.channel] || c.channel, c.count, n(c.gross),
      pc(c.gross, tv.gross), n(c.fee), pc(c.fee, c.gross),
      n(c.netPlataforma), pc(c.netPlataforma, c.gross), n(c.reserva),
      n(c.lucro), pc(c.lucro, c.gross), c.refundCount, n(c.refundGross)]);
  });
  sheets.push({ name: 'Origem por plataforma', rows: oRows });

  /* Campanhas — gasto só entra convertido para R$ (sem conversão,
     a célula fica vazia; nunca entra ¥/US$ cru numa coluna de R$) */
  /* Uma linha por campanha, nunca somadas. Base das %: vendas
     brutas da campanha incluindo reembolsadas (taxas + reserva +
     reembolsos + lucro = esse todo). Campanha sem venda: % vazias. */
  var cRows = [['Campanha', 'Produto', 'Início', 'Fim', 'Moeda do gasto',
    'Gasto em R$', 'Vendas atribuídas', 'Receita bruta (R$)',
    'Vendas brutas incl. reembolsos (R$)', 'CAC (R$)', 'ROAS',
    'Gasto (% das vendas brutas da campanha)',
    'Taxas (R$)', 'Taxas (% das vendas brutas)',
    'Reserva (R$)', 'Reserva (% das vendas brutas)',
    'Reembolsos bruto (R$)', 'Reembolsos (% das vendas brutas)',
    'Lucro antes do anúncio (R$)', 'Lucro (% das vendas brutas)',
    'Resultado / sobrou (R$)', 'Sobrou (% das vendas brutas)']];
  s.campanhas.forEach(function (c) {
    var m = campaignMetrics(c, s.vendas, cfg, s.adSpends);
    var todo = m.vendasBrutasTotal;
    cRows.push([c.nome, c.produto, c.inicio, c.fim || '', c.moeda,
      m.gastoBRL != null ? n(m.gastoBRL) : '',
      m.numVendas, n(m.receitaBruta), n(todo),
      m.cac != null ? n(m.cac) : '',
      m.roas != null ? round2(m.roas) : '',
      m.gastoBRL != null ? pc(m.gastoBRL, todo) : '',
      n(m.taxasAtribuidas), pc(m.taxasAtribuidas, todo),
      n(m.reservaAtribuida), pc(m.reservaAtribuida, todo),
      n(m.reembolsoBruto), pc(m.reembolsoBruto, todo),
      n(m.lucroAtribuido), pc(m.lucroAtribuido, todo),
      m.resultado != null ? n(m.resultado) : '',
      m.resultado != null ? pc(m.resultado, todo) : '']);
  });
  sheets.push({ name: 'Campanhas', rows: cRows });

  /* Lançamentos diários de anúncio — uma coluna por moeda, nunca
     somadas entre si; cliques/checkouts vazios = sem medição. */
  if (s.adSpends.length) {
    var aRows = [['Data', 'Campanha', 'Fonte', 'Gasto (R$)', 'Gasto (US$)',
      'Gasto (¥)', 'Cliques', 'Checkouts', 'Nota']];
    var aTotals = { BRL: 0, USD: 0, JPY: 0 };
    s.adSpends.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    }).forEach(function (a) {
      aTotals[a.currency] += a.amountCents;
      aRows.push([a.date, campNameById[a.campaignId] || a.campaignId, a.source,
        a.currency === 'BRL' ? n(a.amountCents) : '',
        a.currency === 'USD' ? n(a.amountCents) : '',
        a.currency === 'JPY' ? n(a.amountCents) : '',
        a.clicks == null ? '' : a.clicks,
        a.checkouts == null ? '' : a.checkouts, a.note || '']);
    });
    aRows.push(['Total por moeda', '', '', n(aTotals.BRL), n(aTotals.USD), n(aTotals.JPY), '', '', '']);
    sheets.push({ name: 'Anúncios por dia', rows: aRows });
  }

  /* Despesas — uma planilha por moeda, com total da própria moeda */
  CURRENCIES.forEach(function (cur) {
    var list = s.despesas.filter(function (d) { return d.currency === cur; });
    if (!list.length) return;
    var label = EXCEL_CURRENCY_LABEL[cur];
    var rows = [['Data', 'Descrição', 'Valor (' + label + ')']];
    var total = 0;
    list.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return a.id < b.id ? -1 : 1;
    }).forEach(function (d) {
      rows.push([d.date, d.desc || '', round2(d.amount)]);
      total += toCents(d.amount);
    });
    rows.push(['Total', '', n(total)]);
    sheets.push({ name: 'Despesas ' + label, rows: rows });
  });

  /* Saques — sempre R$ */
  var sRows = [['Data', 'Valor sacado (R$)', 'Taxa (R$)', 'Recebido (R$)']];
  s.saques.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return a.id < b.id ? -1 : 1;
  }).forEach(function (q) {
    sRows.push([q.date, round2(q.amount), round2(q.fee),
      round2(q.amount - q.fee)]);
  });
  var tq = saquesTotals(s.saques);
  if (s.saques.length) {
    sRows.push(['Total', n(tq.amount), n(tq.fees), n(tq.received)]);
  }
  sheets.push({ name: 'Saques', rows: sRows });

  return sheets;
}
/* Gerador XLSX mínimo (ZIP store + XML), adaptado da Central. */
function buildXlsx(sheets) {
  function escX(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function colRef(i) {
    var s = '', n = i + 1;
    while (n > 0) {
      var r = (n - 1) % 26;
      s = String.fromCharCode(65 + r) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }
  function sheetXml(rows) {
    var body = rows.map(function (row, ri) {
      return '<row r="' + (ri + 1) + '">' + row.map(function (cell, ci) {
        var ref = colRef(ci) + (ri + 1);
        if (cell && typeof cell === 'object' && typeof cell.pct === 'number' && isFinite(cell.pct))
          return '<c r="' + ref + '" s="1"><v>' + cell.pct + '</v></c>';
        if (typeof cell === 'number' && isFinite(cell)) return '<c r="' + ref + '"><v>' + cell + '</v></c>';
        if (cell === '' || cell == null) return '<c r="' + ref + '"/>';
        return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + escX(cell) + '</t></is></c>';
      }).join('') + '</row>';
    }).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
      body + '</sheetData></worksheet>';
  }
  var names = sheets.map(function (s, i) { return s.name || ('Planilha ' + (i + 1)); });
  var files = [
    { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + names.map(function (n, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map(function (n, i) { return '<sheet name="' + escX(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map(function (n, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (names.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    /* Estilo 1 = número formatado em % com 1 casa (0,0%) — a %
       continua número de verdade na planilha (spec §5). */
    { name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="0.0%"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>' }
  ];
  sheets.forEach(function (s, i) {
    files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', data: sheetXml(s.rows || []) });
  });
  var enc = new TextEncoder();
  if (!buildXlsx._crc) {
    var t = [];
    for (var nn = 0; nn < 256; nn++) {
      var c = nn;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[nn] = c >>> 0;
    }
    buildXlsx._crc = t;
  }
  var crcTable = buildXlsx._crc;
  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function u16(v) { return [v & 0xFF, (v >>> 8) & 0xFF]; }
  function u32(v) { return [v & 0xFF, (v >>> 8) & 0xFF, (v >>> 16) & 0xFF, (v >>> 24) & 0xFF]; }
  var chunks = [];
  var central = [];
  var offset = 0;
  files.forEach(function (f) {
    var nameB = enc.encode(f.name);
    var dataB = enc.encode(f.data);
    var crc = crc32(dataB);
    var local = new Uint8Array([].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(dataB.length), u32(dataB.length), u16(nameB.length), u16(0)));
    chunks.push(local, nameB, dataB);
    central.push({ nameB: nameB, crc: crc, size: dataB.length, offset: offset });
    offset += local.length + nameB.length + dataB.length;
  });
  var cdSize = 0;
  central.forEach(function (c) {
    var rec = new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(c.crc), u32(c.size), u32(c.size), u16(c.nameB.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(c.offset)));
    chunks.push(rec, c.nameB);
    cdSize += rec.length + c.nameB.length;
  });
  chunks.push(new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(central.length), u16(central.length), u32(cdSize), u32(offset), u16(0))));
  var total = 0;
  chunks.forEach(function (c) { total += c.length; });
  var out = new Uint8Array(total);
  var p = 0;
  chunks.forEach(function (c) { out.set(c, p); p += c.length; });
  return out;
}
var state = sanitizeState(null);
/* Decisões da caixa (só neste aparelho, fora do backup/nuvem). */
var DECISOES_KEY = 'ven-decisoes-campanha';
var decisoesCampanha = [];
function loadDecisoes() {
  try {
    var raw = localStorage.getItem(DECISOES_KEY);
    if (raw) return sanitizeDecisoesCampanha(JSON.parse(raw));
  } catch (e) { /* ilegível → nenhuma anotação */ }
  return [];
}
function saveDecisoes() {
  try {
    localStorage.setItem(DECISOES_KEY, JSON.stringify(decisoesCampanha));
  } catch (e) {/* dado guardado inválido: segue com o padrão seguro */}
}
function loadState() {
  try {
    var raw = localStorage.getItem(LS_KEY);
    if (raw) return sanitizeState(JSON.parse(raw));
  } catch (e) { /* estado ilegível → começa do padrão */ }
  return sanitizeState(null);
}
function saveState() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {/* dado guardado inválido: segue com o padrão seguro */}
  /* Sincronização automática (v1.2): toda gravação agenda a subida.
     scheduleAutoSync tem as próprias guardas (só agenda depois do
     sync de abertura e nunca enquanto aplica a nuvem).
     v1.3.1: a pendência fica GRAVADA (ven-driveDirty) — se a subida
     falhar ou o app fechar antes, o selo mostra "pendente" e a
     próxima abertura/volta tenta de novo, sem depender de nova
     gravação. */
  if (typeof autoSyncMarkDirty === 'function') autoSyncMarkDirty();
  scheduleAutoSync();
}

/* ============ Interface (navegador) ============ */
function $(id) { return document.getElementById(id); }

function sortedByDateDesc(list) {
  return list.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return a.id < b.id ? 1 : -1;
  });
}

var selectedBarMonth = null; /* mês tocado nas barras do painel */
var editingVendaId = null;   /* venda em edição no formulário */
var openWidget = null;       /* widget da Início com detalhe aberto */
var openHomePanel = null;    /* janelinha aberta no Início (uma por vez) */
var homeCampIdx = 0;         /* ficha de campanha no Início */
var adsCampIdx = 0;          /* ficha de campanha em Anúncios */

function campaignName(id) {
  var c = state.campanhas.filter(function (x) { return x.id === id; })[0];
  return c ? c.nome : '';
}

function fmtPct(rate) {
  var s = formatarPorcento(rate, 1);
  return s == null ? '—' : s;
}
/* Rótulo de KPI com a % do todo nomeado (sem base, só o rótulo). */
function kpiLabel(id, label, parte, todo, base) {
  var el = $(id);
  if (el) el.textContent = label + pctTxt(parte, todo, base);
}
/* Seta de tendência: ▲/▼ com cor pelo significado (subir gasto é
   ruim, subir venda/líquido é bom). */
function trendHTML(d, upIsGood) {
  if (!d || d.dir === 'flat') return '<span class="trend-flat">— igual</span>';
  var good = (d.dir === 'up') === !!upIsGood;
  return '<span class="' + (good ? 'trend-up' : 'trend-down') + '">' +
    (d.dir === 'up' ? '▲' : '▼') + '</span>';
}
function gastoTxtByCurrency(byCurrency, gastoBRL, moedaPrincipal) {
  var parts = CURRENCIES.filter(function (cur) { return byCurrency[cur]; })
    .map(function (cur) { return fmtMoney(byCurrency[cur], cur); });
  if (!parts.length) parts = [fmtMoney(0, moedaPrincipal || 'BRL')];
  var txt = parts.join(' + ');
  var onlyBRL = parts.length === 1 && byCurrency.BRL;
  if (gastoBRL != null && !onlyBRL) txt += ' (≈ ' + fmtBRL(gastoBRL) + ')';
  return txt;
}

function renderHeroDia() {
  var d = dayResult(state.vendas, state.campanhas, state.adSpends, state.config, todayISO());
  var res = $('heroResultado');
  if (!res) return d;
  res.textContent = fmtBRL(d.resultado);
  res.className = 'hero-result' + (moneyClass(d.resultado) ? ' ' + moneyClass(d.resultado) : '');
  var sem = $('heroSemaforo');
  sem.className = 'semaforo ' + d.estado;
  $('heroSemaforoTxt').textContent = d.estado === 'paga'
    ? '🟢 Se paga hoje' : d.estado === 'nao-paga'
    ? '🔴 Não se paga hoje' : 'Sem movimento hoje';
  $('heroPct').textContent = d.pctDoBruto
    ? d.pctDoBruto + ' do bruto de hoje' : '';
  $('heroDetalhe').textContent =
    d.count + ' venda(s) hoje · lucro ' + fmtBRL(d.lucro) +
    ' − anúncio de hoje ' + fmtBRL(d.gastoBRL) +
    (d.gastoSemConversao
      ? ' · ' + d.gastoSemConversao + ' lançamento(s) de hoje sem taxa de conversão ficaram fora da conta.'
      : '') +
    ' O detalhe de cada campanha fica na ficha dela, nunca somado.';
  return d;
}
/* Janelinhas: resumo curto em cada uma; painel aberto é um só. */
function renderJanelinhas() {
  var cal = payoutCalendar(state.vendas, state.config, todayISO());
  var prods = productSummaries(state.vendas, state.campanhas, state.config, state.adSpends);
  var last = sortedByDateDesc(state.vendas)[0];
  function sub(id, txt) { var el = $(id); if (el) el.textContent = txt; }
  sub('jCampanhasSub', state.campanhas.length
    ? state.campanhas.length + ' campanha(s) · uma ficha por vez'
    : 'nenhuma campanha ainda');
  sub('jProdutosSub', prods.length
    ? prods.length + ' produto(s) com venda · origem por plataforma'
    : 'por produto e plataforma');
  sub('jRepasseSub', cal.upcoming.length
    ? fmtBRL(cal.upcomingTotal) + ' a caminho'
    : 'nada a caminho');
  sub('jUltimasSub', last
    ? 'última em ' + fmtDateBR(last.date)
    : 'nenhuma venda ainda');
  document.querySelectorAll('[data-panel]').forEach(function (el) {
    el.classList.toggle('hidden', el.getAttribute('data-panel') !== openHomePanel);
  });
  document.querySelectorAll('[data-home-panel]').forEach(function (el) {
    el.setAttribute('aria-expanded',
      el.getAttribute('data-home-panel') === openHomePanel ? 'true' : 'false');
  });
  var heroLink = document.querySelector('.hero-link');
  if (heroLink) heroLink.textContent = openHomePanel === 'painel'
    ? 'Fechar painel completo ▴' : 'Ver painel completo ▾';
}

function renderHome() {
  var cfg = state.config;
  var t = totals(state.vendas, cfg);
  renderHeroDia();
  renderJanelinhas();
  renderDecisoesHome();
  var adsBRL = adsTotalsBRL(state.campanhas, state.adSpends);
  $('kpiVendasCount').textContent = t.count;
  $('kpiVendasGross').textContent = fmtBRL(t.gross);
  $('kpiTaxas').textContent = fmtBRL(t.fee);
  $('kpiLiquido').textContent = fmtBRL(t.netPlataforma);
  $('kpiReservaPct').textContent = 'Reserva de imposto (' + cfg.taxPct +
    '% do líquido)' + pctTxt(t.reserva, t.gross, 'do bruto');
  kpiLabel('kpiTaxasPct', 'taxas das plataformas', t.fee, t.gross, 'do bruto');
  kpiLabel('kpiLiquidoPct', 'líquido plataforma', t.netPlataforma, t.gross, 'do bruto');
  kpiLabel('kpiLucroPct', 'lucro líquido', t.lucro, t.gross, 'do bruto');
  $('kpiReserva').textContent = fmtBRL(t.reserva);
  $('kpiLucro').textContent = fmtBRL(t.lucro);
  $('kpiLucro').className = 'kpi-value' +
    (moneyClass(t.lucro) ? ' ' + moneyClass(t.lucro) : '');
  $('kpiAds').textContent = fmtBRL(adsBRL);
  $('kpiLucroApos').textContent = fmtBRL(t.lucro - adsBRL);
  $('kpiLucroApos').className = 'kpi-value hero' +
    (moneyClass(t.lucro - adsBRL) ? ' ' + moneyClass(t.lucro - adsBRL) : '');
  $('expCount').textContent = t.count === 1
    ? '1 venda registrada' : t.count + ' vendas registradas';
  /* Bump / ticket / líquido por venda + linha própria de reembolsos */
  var bs = bumpStats(state.vendas, cfg);
  var bumpEl = $('bumpLine');
  if (bumpEl) bumpEl.textContent = t.count
    ? 'Order bump: ' + bs.bumps + ' de ' + bs.sales + ' vendas (' + fmtPct(bs.bumpRate) +
      ' das vendas — de cada 100 vendas, ' + Math.round((bs.bumpRate || 0) * 100) +
      ' levaram bump) · ticket médio ' + fmtBRL(bs.ticketMedio) +
      ' · líquido por venda ' + fmtBRL(bs.liquidoPorVenda) +
      ' · lucro por venda ' + fmtBRL(bs.lucroPorVenda)
    : 'Order bump, ticket médio e líquido por venda aparecem aqui na primeira venda.';
  var refEl = $('refundLine');
  if (refEl) refEl.textContent = t.refundCount
    ? '↩️ Reembolsos: ' + t.refundCount + ' venda(s), ' + fmtBRL(t.refundGross) +
      ' bruto' + pctTxt(t.refundGross, t.gross + t.refundGross,
        'das vendas brutas (incl. reembolsadas)') +
      ' — fora dos totais acima.'
    : '';

  renderWidgets(t, adsBRL);
  renderWeekCompare();
  renderPayout();

  /* Por produto */
  var prods = productSummaries(state.vendas, state.campanhas, cfg, state.adSpends);
  $('byProduct').innerHTML = prods.length ? prods.map(function (p) {
    return '<div class="card subcard"><div class="cardtitle">' + esc(p.product) + '</div>' +
      '<div class="grid2">' +
      miniKPI(p.count + '', 'vendas') + miniKPI(fmtBRL(p.gross), 'bruto') +
      miniKPI(fmtBRL(p.fee), 'taxas' + pctTxt(p.fee, p.gross, 'do bruto')) +
      miniKPI(fmtBRL(p.netPlataforma), 'líquido plataforma' + pctTxt(p.netPlataforma, p.gross, 'do bruto')) +
      miniKPI(fmtBRL(p.reserva), 'reserva' + pctTxt(p.reserva, p.gross, 'do bruto')) +
      miniKPI(fmtBRL(p.lucro), 'lucro líquido' + pctTxt(p.lucro, p.gross, 'do bruto')) +
      miniKPI(fmtBRL(p.gastoAnuncios), 'gasto em anúncios (campanhas do produto)') +
      '</div><div class="highlight">Lucro após anúncios: <strong>' + fmtBRL(p.lucroAposAnuncios) + '</strong></div></div>';
  }).join('') : '<p class="muted">Nenhum produto com vendas ainda.</p>';

  renderProductPlatform();
  renderChannelOrigin(t);

  /* Por campanha: UMA ficha por vez (maiores gastos primeiro; sem
     conversão vão por último), navega pra próxima — nunca somadas. */
  var camps = state.campanhas.map(function (c) {
    return { c: c, m: campaignMetrics(c, state.vendas, cfg, state.adSpends) };
  }).sort(function (a, b) {
    var ga = a.m.gastoBRL == null ? -1 : a.m.gastoBRL;
    var gb = b.m.gastoBRL == null ? -1 : b.m.gastoBRL;
    return gb - ga;
  });
  $('byCampaign').innerHTML = camps.length
    ? fichaNavHTML('home', homeCampIdx, camps.length) +
      campaignCardHTML(camps[clampIdx(homeCampIdx, camps.length)].c,
        camps[clampIdx(homeCampIdx, camps.length)].m)
    : '<p class="muted">Nenhuma campanha ainda. Crie na aba Anúncios.</p>';

  /* Barras: lucro líquido dos últimos 6 períodos (mês do
     calendário ou ciclo; toca para ver o valor). O período fica
     escrito no subtítulo e no detalhe da barra tocada. */
  var cicloD = cycleCloseDay();
  var perAtual = periodOfDate(todayISO(), cicloD);
  var barsTitle = $('monthBarsTitle');
  if (barsTitle) barsTitle.textContent = cicloD
    ? 'Lucro líquido por período' : 'Lucro líquido por mês';
  var barsSub = $('monthBarsSub');
  if (barsSub) barsSub.textContent = cicloD
    ? 'Últimos 6 períodos do seu ciclo (começa dia ' + cycleStartDay() +
      ', fecha dia ' + cicloD + ') — período de agora: ' + perAtual.label +
      '. Toque numa barra para ver o valor exato e o período dela.'
    : 'Últimos 6 meses (mês do calendário; período de agora: ' +
      perAtual.label + ') — toque numa barra para ver o valor exato.';
  var months = monthlyLucro(state.vendas, cfg, todayISO(), 6, cicloD);
  var maxAbs = 0;
  months.forEach(function (mo) { maxAbs = Math.max(maxAbs, Math.abs(mo.lucro)); });
  $('monthBars').innerHTML = months.map(function (mo) {
    var h = maxAbs > 0 ? Math.max(4, Math.round(Math.abs(mo.lucro) / maxAbs * 100)) : 4;
    var sel = selectedBarMonth === mo.month;
    return '<div class="barcol' + (sel ? ' on' : '') + '" data-bar-month="' + mo.month + '">' +
      '<div class="barvalue">' + (sel ? fmtBRL(mo.lucro) : '') + '</div>' +
      '<div class="bar' + (mo.lucro < 0 ? ' neg' : '') + '" style="height:' + h + '%"></div>' +
      '<div class="barlabel">' + mo.month.slice(5) + '/' + mo.month.slice(2, 4) + '</div></div>';
  }).join('');
  var barsDetail = $('monthBarDetail');
  if (barsDetail) {
    var selMo = null;
    months.forEach(function (mo) { if (mo.month === selectedBarMonth) selMo = mo; });
    barsDetail.textContent = selMo
      ? (cicloD ? 'Período ' : 'Mês ') + selMo.label + ': lucro ' +
        fmtBRL(selMo.lucro) + ' · ' + selMo.count + ' venda(s).'
      : '';
  }

  var last = sortedByDateDesc(state.vendas).slice(0, 5);
  $('lastSales').innerHTML = last.length ? last.map(function (v) {
    return saleRowHTML(v, false);
  }).join('') : '<p class="muted">Nenhuma venda ainda. Quando a primeira sair, ela aparece aqui.</p>';
}

/* Cards-widget da Início (hoje / por campanha / líquido do mês):
   número grande, toque abre o detalhe. */
function renderWidgets(t, adsBRL) {
  var host = $('widgetCards');
  if (!host) return;
  var cfg = state.config, today = todayISO();
  var cicloD = cycleCloseDay();
  var per = periodOfDate(today, cicloD);
  var vendasHoje = activeSales(state.vendas).filter(function (v) { return v.date === today; });
  var tHoje = totals(vendasHoje, cfg);
  var gastoHoje = 0, gastoHojeSemConv = 0;
  state.campanhas.forEach(function (c) {
    var ins = campaignInsights(c, state.vendas, state.adSpends, cfg, today);
    if (ins.breakEven.gastoHojeBRL != null) gastoHoje += ins.breakEven.gastoHojeBRL;
  });
  var doMes = state.vendas.filter(function (v) {
    return periodKeyOf(v.date, cicloD) === per.key;
  });
  var tMes = totals(doMes, cfg);
  var adsPer = periodAdSpendBRL(state.campanhas, state.adSpends, per.start, per.end);
  var nomePer = cicloD ? 'período' : 'mês';

  function widget(id, label, value, valueClass, sub, detail) {
    var open = openWidget === id;
    return '<div class="widget" data-widget="' + id + '" role="button">' +
      '<div class="wlabel">' + label + '</div>' +
      '<div class="wvalue' + (valueClass ? ' ' + valueClass : '') + '">' + value + '</div>' +
      '<div class="wsub">' + sub + '</div>' +
      (open ? '<div class="widget-detail">' + detail + '</div>' : '') +
      '<div class="whint">' + (open ? 'toque para fechar ▴' : 'toque para detalhar ▾') + '</div></div>';
  }
  var detalheHoje = '<div class="grid2">' +
    miniKPI(tHoje.count + '', 'vendas hoje') +
    miniKPI(fmtBRL(tHoje.gross), 'bruto hoje') +
    miniKPI(fmtBRL(tHoje.netPlataforma), 'líquido hoje') +
    miniKPI(fmtBRL(gastoHoje), 'anúncio hoje (R$)') + '</div>' +
    '<p class="muted">Gasto de anúncio de hoje soma os lançamentos do dia de todas as campanhas, convertidos pela taxa declarada em cada campanha. O detalhe por campanha nunca é somado — fica no card de cada uma.</p>';
  var detalheCamp = state.campanhas.length ? state.campanhas.map(function (c) {
    var ins = campaignInsights(c, state.vendas, state.adSpends, cfg, today);
    return '<div class="rowitem"><div class="rowmain"><div class="rowtitle">' + esc(c.nome) + '</div>' +
      '<div class="rowsub">gastou ' + esc(gastoTxtByCurrency(ins.metrics.gastoByCurrency, ins.metrics.gastoBRL, c.moeda)) +
      (ins.metrics.vendasBrutasTotal > 0 && ins.metrics.gastoBRL != null
        ? pctTxt(ins.metrics.gastoBRL, ins.metrics.vendasBrutasTotal, 'das vendas brutas')
        : ' · ainda sem venda') +
      ' · vendeu ' + fmtBRL(ins.metrics.receitaBruta) + ' (' + ins.metrics.numVendas + ' venda(s))</div></div>' +
      '<div class="rowside"><div class="rowvalue">' +
      (ins.sobrou != null ? fmtBRL(ins.sobrou) : '—') + '</div>' +
      '<div class="rowsub">sobrou' +
      (ins.sobrou != null
        ? pctTxt(ins.sobrou, ins.metrics.vendasBrutasTotal, 'das vendas brutas') : '') +
      '</div></div></div>';
  }).join('') : '<p class="muted">Nenhuma campanha ainda.</p>';
  var detalheMes = '<p class="muted">' +
    (cicloD
      ? 'Seu ciclo: começa dia ' + cycleStartDay() + ', fecha dia ' + cicloD +
        ' — este período vai de ' + per.label + '. Para mudar, vá em ' +
        '⚙️ Ajustes → 🗓️ Início e fechamento do seu ciclo.'
      : 'Mês do calendário: ' + per.label + '. Se o seu mês começa e ' +
        'fecha em outro dia, ajuste em ⚙️ Ajustes → 🗓️ Início e ' +
        'fechamento do seu ciclo.') + '</p>' +
    '<div class="grid2">' +
    miniKPI(tMes.count + '', 'vendas no ' + nomePer) +
    miniKPI(fmtBRL(tMes.gross), 'bruto no ' + nomePer) +
    miniKPI(fmtBRL(tMes.fee), 'taxas no ' + nomePer +
      pctTxt(tMes.fee, tMes.gross, 'do bruto do ' + nomePer)) +
    miniKPI(fmtBRL(tMes.reserva), 'reserva (' + cfg.taxPct + '% do líquido)' +
      pctTxt(tMes.reserva, tMes.gross, 'do bruto do ' + nomePer)) +
    miniKPI(fmtBRL(tMes.lucro), 'lucro no ' + nomePer +
      pctTxt(tMes.lucro, tMes.gross, 'do bruto do ' + nomePer)) +
    miniKPI(fmtBRL(adsPer.gastoBRL), 'anúncios no ' + nomePer + ' (R$)') + '</div>' +
    '<p class="muted">Anúncios do ' + nomePer + ': só os lançamentos diários ' +
    'datados dentro de ' + per.label + ', convertidos pela taxa declarada ' +
    'em cada campanha' +
    (adsPer.semConversao
      ? '; ' + adsPer.semConversao + ' lançamento(s) sem taxa de conversão ficaram fora'
      : '') +
    '. Gasto antigo de campanha sem data não entra aqui — ele continua no ' +
    'total geral do painel. Cada campanha continua na sua conta, nunca ' +
    'somada com outra na ficha dela.</p>';

  host.innerHTML =
    widget('hoje', 'Hoje · ' + fmtDateBR(today),
      fmtBRL(tHoje.lucro - gastoHoje), moneyClass(tHoje.lucro - gastoHoje),
      tHoje.count + ' venda(s) · lucro ' + fmtBRL(tHoje.lucro) +
        ' − anúncio de hoje ' + fmtBRL(gastoHoje), detalheHoje) +
    widget('campanhas', 'Por campanha · sobrou (lucro − anúncio)',
      state.campanhas.length + (state.campanhas.length === 1 ? ' campanha' : ' campanhas'), '',
      'Cada campanha na sua conta — nunca somadas.', detalheCamp) +
    widget('mes', (cicloD ? 'Líquido do período · ' : 'Líquido do mês · ') + per.label,
      fmtBRL(tMes.netPlataforma), moneyClass(tMes.netPlataforma),
      tMes.count + ' venda(s) · lucro do ' + nomePer + ' ' + fmtBRL(tMes.lucro) +
        ' · anúncios do ' + nomePer + ' ' + fmtBRL(adsPer.gastoBRL), detalheMes);
}

function renderWeekCompare() {
  var host = $('weekCompare');
  if (!host) return;
  var w = weekCompare(state.vendas, state.campanhas, state.adSpends, state.config, todayISO());
  function row(label, d, fmt, upIsGood) {
    return '<div class="rowitem"><div class="rowmain"><div class="rowtitle">' + label + '</div>' +
      '<div class="rowsub">semana anterior: ' + fmt(d.anterior) + '</div></div>' +
      '<div class="rowside"><div class="rowvalue">' + trendHTML(d, upIsGood) + ' ' + fmt(d.atual) + '</div>' +
      '<div class="rowsub">' + (d.diff > 0 ? '+' : '') + fmt(d.diff) + '</div></div></div>';
  }
  host.innerHTML =
    '<p class="muted">' + fmtDateBR(w.curStart) + ' a ' + fmtDateBR(w.curEnd) +
    ' × ' + fmtDateBR(w.prevStart) + ' a ' + fmtDateBR(w.prevEnd) + '</p>' +
    row('Vendas', w.vendas, function (n) { return n + ''; }, true) +
    row('Líquido da plataforma', w.liquido, fmtBRL, true) +
    row('Gasto em anúncios (R$)', w.gasto, fmtBRL, false) +
    (w.gastoSemConversao
      ? '<p class="muted">' + w.gastoSemConversao + ' lançamento(s) sem taxa de conversão ficaram fora do gasto em R$.</p>' : '');
}

function renderPayout() {
  var host = $('payoutList');
  if (!host) return;
  var cal = payoutCalendar(state.vendas, state.config, todayISO());
  if (!cal.items.length) {
    host.innerHTML = '<p class="muted">Nenhuma venda ainda. Quando vender, aqui aparece quando o Pix libera e quanto está a caminho.</p>';
    return;
  }
  host.innerHTML =
    '<div class="highlight">A caminho: <strong>' + fmtBRL(cal.upcomingTotal) + '</strong>' +
    ' · já liberado: ' + fmtBRL(cal.releasedTotal) + '</div>' +
    (cal.upcoming.length ? cal.upcoming.map(function (i) {
      return '<div class="rowitem"><div class="rowmain">' +
        '<div class="rowtitle">' + esc(i.product) + '</div>' +
        '<div class="rowsub">' + esc(CHANNELS[i.channel] || i.channel) + ' · venda ' +
        fmtDateBR(i.date) + ' · libera em ' + i.payoutDays + ' dia(s)</div></div>' +
        '<div class="rowside"><div class="rowvalue">' + fmtBRL(i.netPlataforma) + '</div>' +
        '<div class="rowsub">' + fmtDateBR(i.releaseDate) + '</div></div></div>';
    }).join('') : '<p class="muted">Nada a caminho — tudo já liberou.</p>');
}

/* Gráfico de quantidade por produto, separado por plataforma. */
function renderProductPlatform() {
  var host = $('byProductPlatform');
  if (!host) return;
  var list = productPlatformCounts(state.vendas);
  if (!list.length) {
    host.innerHTML = '<p class="muted">Sem vendas ainda — o gráfico por plataforma aparece na primeira venda.</p>';
    return;
  }
  host.innerHTML = list.map(function (p) {
    var max = 0;
    CHANNEL_KEYS.forEach(function (ch) { max = Math.max(max, p.byChannel[ch] || 0); });
    var cols = CHANNEL_KEYS.map(function (ch) {
      var n = p.byChannel[ch] || 0;
      var h = max > 0 ? Math.max(4, Math.round(n / max * 100)) : 4;
      return '<div class="mc-col"><div class="barvalue" style="position:static">' + n +
        pctTxt(n, p.total, '') + '</div>' +
        '<div class="mc-bar plat" style="height:' + h + '%"></div>' +
        '<div class="mc-label">' + esc(CHANNELS[ch]) + '</div></div>';
    }).join('');
    return '<div class="card subcard"><div class="cardtitle">' + esc(p.product) + '</div>' +
      '<div class="rowsub">' + p.total + ' venda(s) no total</div>' +
      '<div class="minichart"><div class="mc-bars">' + cols + '</div>' +
      '<div class="mc-legend">Quantidade e % das vendas deste produto em cada plataforma.</div></div></div>';
  }).join('');
}

/* Origem das vendas: Kiwify × Hotmart em baldes separados (spec
   §2.3). Cada balde mostra bruto, % das vendas brutas totais (base
   nomeada) e a quebra do próprio balde — valores nunca somados
   numa linha só. */
function renderChannelOrigin(t) {
  var host = $('byChannel');
  if (!host) return;
  var list = channelSummaries(state.vendas, state.config);
  if (!list.length) {
    host.innerHTML = '<p class="muted">Sem vendas ainda — a origem por plataforma aparece na primeira venda.</p>';
    return;
  }
  host.innerHTML = list.map(function (c) {
    return '<div class="card subcard"><div class="cardtitle">' +
      esc(CHANNELS[c.channel] || c.channel) + '</div>' +
      '<div class="rowsub">' + c.count + ' venda(s)' +
      (c.refundCount ? ' · ' + c.refundCount + ' reembolso(s) (' +
        fmtBRL(c.refundGross) + ' bruto, fora da conta)' : '') + '</div>' +
      '<div class="grid2">' +
      miniKPI(fmtBRL(c.gross), 'bruto' +
        pctTxt(c.gross, t.gross, 'das vendas brutas totais')) +
      miniKPI(fmtBRL(c.fee), 'taxas' + pctTxt(c.fee, c.gross, 'do bruto da plataforma')) +
      miniKPI(fmtBRL(c.netPlataforma), 'líquido plataforma' +
        pctTxt(c.netPlataforma, c.gross, 'do bruto da plataforma')) +
      miniKPI(fmtBRL(c.lucro), 'lucro líquido' +
        pctTxt(c.lucro, c.gross, 'do bruto da plataforma')) +
      '</div></div>';
  }).join('');
}

function miniKPI(value, label) {
  return '<div class="minikpi"><div class="minikpi-value">' + esc(value) + '</div>' +
    '<div class="minikpi-label">' + esc(label) + '</div></div>';
}

function funnelHTML(f) {
  function step(value, label) {
    return '<div class="fstep"><div class="fvalue">' +
      (value == null ? 'sem medição' : value) + '</div>' +
      '<div class="flabel">' + label + '</div></div>';
  }
  function conv(a, b) {
    return (a != null && b != null && a > 0)
      ? ' <span class="muted">(' + fmtPct(b / a) + ')</span>' : '';
  }
  return '<div class="funnel">' + step(f.clicks, 'cliques') +
    '<span class="farrow">→</span>' + step(f.checkouts, 'checkouts') +
    '<span class="farrow">→</span>' + step(f.sales, 'vendas') + '</div>' +
    '<p class="muted">Funil: clique→checkout' + conv(f.clicks, f.checkouts) +
    ' · checkout→venda' + conv(f.checkouts, f.sales) +
    ' · clique→venda' + conv(f.clicks, f.sales) + '.</p>';
}
function campaignChartsHTML(ins) {
  var days = ins.series.slice(-14);
  if (!days.length) return '';
  var maxSpend = 0, maxSales = 0, maxCpa = 0;
  days.forEach(function (d) {
    if (d.spendBRL != null) maxSpend = Math.max(maxSpend, d.spendBRL);
    maxSales = Math.max(maxSales, d.sales);
    if (d.cpa != null) maxCpa = Math.max(maxCpa, d.cpa);
  });
  var cols = days.map(function (d) {
    var hs = (d.spendBRL != null && maxSpend > 0)
      ? Math.max(4, Math.round(d.spendBRL / maxSpend * 100)) : 4;
    var hv = maxSales > 0 ? Math.max(4, Math.round(d.sales / maxSales * 100)) : 4;
    return '<div class="mc-col"><div class="mc-pair">' +
      '<div class="mc-bar" style="height:' + hs + '%"></div>' +
      '<div class="mc-bar sales" style="height:' + hv + '%"></div></div>' +
      '<div class="mc-label">' + d.date.slice(8) + '/' + d.date.slice(5, 7) + '</div></div>';
  }).join('');
  var html = '<div class="minichart"><div class="mc-title">Gasto × vendas por dia</div>' +
    '<div class="mc-bars">' + cols + '</div>' +
    '<div class="mc-legend">Laranja = gasto do dia (R$) · creme = vendas do dia.</div></div>';
  if (maxCpa > 0) {
    var cpaCols = days.map(function (d) {
      var h = d.cpa != null ? Math.max(4, Math.round(d.cpa / maxCpa * 100)) : 4;
      return '<div class="mc-col"><div class="mc-bar cpa" style="height:' + h + '%"></div>' +
        '<div class="mc-label">' + d.date.slice(8) + '/' + d.date.slice(5, 7) + '</div></div>';
    }).join('');
    html += '<div class="minichart"><div class="mc-title">CPA por dia (R$ por venda)</div>' +
      '<div class="mc-bars">' + cpaCols + '</div>' +
      '<div class="mc-legend">Dia sem venda não tem CPA — a barra fica mínima.</div></div>';
  }
  return html;
}

/* Quebra das vendas da campanha em % (spec §2.3): gasto, taxas,
   reserva, reembolsos, lucro e sobrou — cada um % das vendas
   brutas DESTA campanha (incl. reembolsadas, para a conta fechar:
   taxas + reserva + reembolsos + lucro = vendas brutas). Sem
   venda: gasto em valor com "ainda sem venda", nenhuma %. Barra de
   proporção na cor do app (versão A): lucro sólido, taxas/reserva
   em tons do acento, reembolso em creme — o acento nunca pinta o
   valor nem a % (só a barra). */
function campaignBreakdownHTML(m) {
  var todo = m.vendasBrutasTotal;
  if (!(todo > 0)) {
    return '<p class="muted mt">Ainda sem venda nesta campanha — a quebra em % ' +
      'das vendas aparece na primeira venda. O gasto acima fica só em valor, sem % sobre zero.</p>';
  }
  function line(label, cents, strong) {
    return '<div class="brow"><span>' + label + '</span><span class="bval' +
      (strong ? ' bstrong' : '') + '">' + fmtBRL(cents) +
      ' <span class="bpct">' + formatarPorcento(cents, todo) + '</span></span></div>';
  }
  function seg(cents, cls) {
    var w = Math.max(0, Math.min(100, cents / todo * 100));
    return w > 0 ? '<span class="propseg ' + cls + '" style="width:' + w + '%"></span>' : '';
  }
  var base = m.reembolsoBruto > 0
    ? 'das vendas brutas da campanha (incl. reembolsadas)'
    : 'das vendas brutas da campanha';
  return '<div class="breakdown"><div class="btitle">Quebra ' + base +
    ' (' + fmtBRL(todo) + ')</div>' +
    '<div class="propbar" aria-hidden="true">' +
    seg(m.taxasAtribuidas, 'seg-taxas') + seg(m.reservaAtribuida, 'seg-reserva') +
    seg(m.reembolsoBruto, 'seg-reembolso') + seg(m.lucroAtribuido, 'seg-lucro') +
    '</div>' +
    line('Taxas da plataforma', m.taxasAtribuidas) +
    line('Reserva de imposto', m.reservaAtribuida) +
    (m.reembolsoBruto > 0 ? line('Reembolsos', m.reembolsoBruto) : '') +
    line('Lucro líquido (antes do anúncio)', m.lucroAtribuido, true) +
    (m.gastoBRL != null
      ? line('Gasto em anúncios', m.gastoBRL) +
        line('Sobrou (lucro − anúncio)', m.resultado, true)
      : '<p class="muted">Gasto sem conversão para R$ — % de gasto e de sobrou ficam indisponíveis.</p>') +
    '</div>';
}
/* Caixa de decisão de UMA campanha em alerta de CPA (nunca soma
   campanhas): pergunta curta + fatos com % nomeada + 2 botões
   grandes. contexto 'home': só a pergunta pendente (respondeu,
   some). contexto 'ficha': pergunta ou a linha dobrada do que foi
   anotado, com desfazer. Sem alerta, nada. */
function decisaoCampanhaHTML(c, ins, contexto) {
  if (!ins || !ins.alertaCPA) return '';
  var st = estadoDecisaoCampanha(decisoesCampanha, c.id, ins.alertaDias, todayISO());
  var diasTxt = ins.alertaDias.map(fmtDateBR).join(' e ');
  if (st.estado !== 'perguntar') {
    if (contexto === 'home') return '';
    var r = st.registro;
    var feitaTxt = st.estado === 'pausar-anotado'
      ? '✔️ Você decidiu pausar esta campanha em ' + fmtDateBR(r.registradoEm) +
        ' — anotado só neste aparelho. O app não pausou nada no Meta: ' +
        'pause lá no Gerenciador de Anúncios quando puder.'
      : '⏰ Decisão adiada até ' + fmtDateBR(r.adiarAte) +
        ' — a pergunta volta se o CPA continuar acima da margem.';
    return '<div class="decisao-feita">' + esc(feitaTxt) + '<br>' +
      '<button class="decisao-desfazer" type="button" data-decisao-desfazer="' +
      esc(c.id) + '" data-decisao-dias="' + esc(ins.alertaDias.join(',')) +
      '">Desfazer anotação</button></div>';
  }
  var fatos;
  if (ins.cpa != null && ins.margem != null && ins.margem > 0) {
    fatos = 'CPA desta campanha: ' + fmtBRL(ins.cpa) + ' por venda · ' +
      'margem (o que sobra por venda): ' + fmtBRL(ins.margem) +
      pctTxt(ins.cpa - ins.margem, ins.margem, 'acima da margem') + '.';
  } else {
    fatos = 'Nestes dias houve gasto de anúncio sem venda que cubra — ' +
      'cada venda está custando mais do que sobra dela.';
  }
  var gastoPct = (ins.metrics.gastoBRL != null && ins.metrics.vendasBrutasTotal > 0)
    ? ' Gasto total da campanha: ' + fmtBRL(ins.metrics.gastoBRL) +
      pctTxt(ins.metrics.gastoBRL, ins.metrics.vendasBrutasTotal,
        'das vendas brutas desta campanha') + '.'
    : '';
  return '<div class="decisao" data-decisao-caixa="' + esc(c.id) + '">' +
    '<div class="decisao-titulo">⚠️ Decisão · ' + esc(c.nome) + '</div>' +
    '<p class="decisao-pergunta">O CPA ficou acima da margem 2 dias seguidos (' +
    esc(diasTxt) + '). Quer pausar esta campanha?</p>' +
    '<p class="decisao-fatos">' + esc(fatos + gastoPct) + '</p>' +
    '<p class="decisao-nota">O app não pausa nada sozinho e não mexe no Meta. ' +
    '“Pausar” só anota a sua decisão neste aparelho, para você pausar lá; ' +
    '“Decidir depois” esconde a pergunta até amanhã.</p>' +
    '<div class="decisao-botoes">' +
    '<button class="primary" type="button" data-decisao-escolha="pausar" ' +
    'data-decisao-camp="' + esc(c.id) + '" data-decisao-dias="' +
    esc(ins.alertaDias.join(',')) + '">Pausar</button>' +
    '<button type="button" data-decisao-escolha="depois" ' +
    'data-decisao-camp="' + esc(c.id) + '" data-decisao-dias="' +
    esc(ins.alertaDias.join(',')) + '">Decidir depois</button>' +
    '</div></div>';
}
/* Início: uma caixa por campanha em alerta pendente, cada uma na
   sua conta (nunca somadas, nunca uma pergunta só para várias). */
function renderDecisoesHome() {
  var host = $('decisoesHome');
  if (!host) return;
  host.innerHTML = state.campanhas.map(function (c) {
    var ins = campaignInsights(c, state.vendas, state.adSpends, state.config, todayISO());
    return decisaoCampanhaHTML(c, ins, 'home');
  }).join('');
}

function campaignCardHTML(c, m) {
  var ins = campaignInsights(c, state.vendas, state.adSpends, state.config, todayISO());
  m = ins.metrics;
  var gastoTxt = gastoTxtByCurrency(m.gastoByCurrency, m.gastoBRL, c.moeda);
  var period = fmtDateBR(c.inicio) + (c.fim ? ' → ' + fmtDateBR(c.fim) : ' → …');
  var rateTxt = (c.moeda !== 'BRL' && typeof c.rateToBRL === 'number' && c.rateToBRL > 0)
    ? '<div class="rowsub">Conversão declarada: 1 ' + (c.moeda === 'USD' ? 'US$' : '¥') +
      ' = R$ ' + String(c.rateToBRL).replace('.', ',') + '</div>' : '';
  var be = ins.breakEven;
  var beTxt = be.gastoHojeBRL == null
    ? 'Hoje: sem lançamento de gasto ainda.'
    : 'Hoje gastou ' + fmtBRL(be.gastoHojeBRL) + ' em anúncio — ' +
      (be.brutoEstimado != null
        ? 'precisa vender ≈ ' + fmtBRL(be.brutoEstimado) + ' em bruto (estimativa pela margem média) pra cobrir o anúncio.'
        : 'precisa de ' + fmtBRL(be.lucroNecessario) + ' de lucro pra cobrir o anúncio.') +
      ' Vendas de hoje: ' + be.vendasHoje + ' · lucro de hoje: ' + fmtBRL(be.lucroHoje) + '.';
  return '<div class="card subcard"><div class="cardtitle">✦ ' + esc(c.nome) + '</div>' +
    '<div class="rowsub">' + esc(c.produto) + ' · ' + period + '</div>' + rateTxt +
    '<div class="grid2">' +
    miniKPI(gastoTxt, 'gastou' + (m.gastoBRL != null && m.vendasBrutasTotal > 0
      ? pctTxt(m.gastoBRL, m.vendasBrutasTotal, 'das vendas brutas')
      : (m.vendasBrutasTotal > 0 ? '' : ' · ainda sem venda'))) +
    miniKPI(fmtBRL(m.receitaBruta), 'vendeu (bruto, ' + m.numVendas + ' venda(s))') +
    miniKPI(m.resultado != null ? fmtBRL(m.resultado) : '—', 'sobrou (lucro − anúncio)' +
      (m.resultado != null ? pctTxt(m.resultado, m.vendasBrutasTotal, 'das vendas brutas') : '')) +
    miniKPI(ins.cpa != null ? fmtBRL(ins.cpa) : '—', 'CPA (gasto ÷ vendas)') +
    miniKPI(ins.margem != null ? fmtBRL(ins.margem) : '—',
      'margem: líquido médio por venda' + (ins.margemFonte === 'geral' ? ' (média geral)' : '')) +
    miniKPI(m.roas != null ? m.roas.toFixed(2).replace('.', ',') + '×' : '—', 'ROAS') +
    '</div>' +
    campaignBreakdownHTML(m) +
    (m.numReembolsos ? '<p class="muted">↩️ ' + m.numReembolsos + ' reembolso(s) nesta campanha — fora das vendas acima.</p>' : '') +
    '<p class="muted mt">' + esc(beTxt) + '</p>' +
    decisaoCampanhaHTML(c, ins, 'ficha') +
    funnelHTML(ins.funnel) +
    campaignChartsHTML(ins) +
    (m.gastoBRL == null ? '<p class="muted">Sem taxa de conversão para R$ — CPA, ROAS e sobrou ficam indisponíveis; o gasto aparece na moeda original. Declare a taxa na campanha para converter.</p>' : '') +
    '</div>';
}

function clampIdx(idx, len) {
  if (!len) return 0;
  return Math.max(0, Math.min(len - 1, idx || 0));
}
/* Navegação da ficha: anterior/próxima + "ficha X de N". */
function fichaNavHTML(where, idx, len) {
  if (len <= 1) return '';
  var i = clampIdx(idx, len);
  return '<div class="ficha-nav">' +
    '<button type="button" data-camp-nav="' + where + ':prev"' + (i === 0 ? ' disabled' : '') + '>← Anterior</button>' +
    '<span class="ficha-count">Ficha ' + (i + 1) + ' de ' + len + '<br>uma por vez, nunca somadas</span>' +
    '<button type="button" data-camp-nav="' + where + ':next"' + (i === len - 1 ? ' disabled' : '') + '>Próxima →</button></div>';
}

function renderAnuncios() {
  $('unattributedLine').textContent = 'Vendas sem atribuição: ' + unattributedCount(state.vendas);
  var sel = $('gCampaign');
  if (sel) {
    var cur = sel.value;
    sel.innerHTML = state.campanhas.length
      ? state.campanhas.map(function (c) {
          return '<option value="' + esc(c.id) + '">' + esc(c.nome) + '</option>';
        }).join('')
      : '<option value="">Crie uma campanha primeiro</option>';
    if (state.campanhas.some(function (c) { return c.id === cur; })) sel.value = cur;
  }
  var listHost = $('adSpendList');
  if (listHost) {
    var entries = dedupeAdSpends(state.adSpends).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return a.id < b.id ? 1 : -1;
    }).slice(0, 30);
    listHost.innerHTML = entries.length
      ? '<h2 class="sectitle">Lançamentos recentes</h2>' + entries.map(function (a) {
          return '<div class="rowitem"><div class="rowmain">' +
            '<div class="rowtitle">' + esc(campaignName(a.campaignId) || a.campaignId) + '</div>' +
            '<div class="rowsub">' + fmtDateBR(a.date) + ' · ' +
            (a.source === 'meta-auto' ? 'automático (Meta)' : 'manual') +
            (a.clicks != null ? ' · ' + a.clicks + ' cliques' : ' · cliques sem medição') +
            (a.checkouts != null ? ' · ' + a.checkouts + ' checkouts' : '') +
            (a.note ? ' · ' + esc(a.note) : '') + '</div></div>' +
            '<div class="rowside"><div class="rowvalue">' + fmtMoney(a.amountCents, a.currency) + '</div>' +
            '<button class="del" type="button" data-del-gasto="' + esc(a.id) + '">apagar</button></div></div>';
        }).join('')
      : '<p class="muted">Nenhum lançamento diário ainda.</p>';
  }
  var list = state.campanhas.slice().sort(function (a, b) {
    return a.inicio < b.inicio ? 1 : -1;
  });
  if (list.length) {
    var cur = list[clampIdx(adsCampIdx, list.length)];
    $('campaignList').innerHTML = fichaNavHTML('ads', adsCampIdx, list.length) +
      campaignCardHTML(cur, campaignMetrics(cur, state.vendas, state.config, state.adSpends)) +
      '<div class="rowactions"><button class="del" type="button" data-del-campanha="' + esc(cur.id) + '">apagar campanha</button></div>';
  } else {
    $('campaignList').innerHTML = '<p class="muted">Nenhuma campanha registrada.</p>';
  }
}

function saleRowHTML(v, withDelete) {
  var b = saleBreakdown(v, state.config);
  return '<div class="rowitem">' +
    '<div class="rowmain">' +
      '<div class="rowtitle">' + esc(v.product) + '</div>' +
      '<div class="rowsub">' + fmtDateBR(v.date) + ' · ' + esc(CHANNELS[v.channel] || v.channel) +
        (v.origin === 'import' ? ' · importada' : '') +
        (v.isBump ? ' · order bump' : '') +
        (isRefunded(v) ? ' · ↩️ reembolsada' : '') +
        (v.campaignId ? ' · ✦ ' + esc(campaignName(v.campaignId)) : '') + '</div>' +
      '<div class="rowmath">' + fmtBRL(b.gross) + ' → líquido ' + fmtBRL(b.netPlataforma) +
        pctTxt(b.netPlataforma, b.gross, 'do bruto') +
        ' → lucro ' + fmtBRL(b.lucro) + pctTxt(b.lucro, b.gross, 'do bruto') + '</div>' +
    '</div>' +
    '<div class="rowside"><div class="rowvalue">' + fmtBRL(b.lucro) + '</div>' +
    (withDelete ? '<button class="del" type="button" data-edit-venda="' + esc(v.id) + '">editar</button>' +
      '<button class="del" type="button" data-del-venda="' + esc(v.id) + '">apagar</button>' : '') +
    '</div></div>';
}

function renderVendas() {
  var list = sortedByDateDesc(state.vendas);
  $('salesList').innerHTML = list.length ? list.map(function (v) {
    return saleRowHTML(v, true);
  }).join('') : '<p class="muted">Nenhuma venda registrada.</p>';
}

function renderDespesas() {
  var list = sortedByDateDesc(state.despesas);
  $('expList').innerHTML = list.length ? list.map(function (d) {
    return '<div class="rowitem"><div class="rowmain">' +
      '<div class="rowtitle">' + esc(d.desc || 'Despesa') + '</div>' +
      '<div class="rowsub">' + fmtDateBR(d.date) + '</div></div>' +
      '<div class="rowside"><div class="rowvalue">' + fmtMoney(toCents(d.amount), d.currency) + '</div>' +
      '<button class="del" type="button" data-del-despesa="' + esc(d.id) + '">apagar</button></div></div>';
  }).join('') : '<p class="muted">Nenhuma despesa registrada.</p>';
  var by = despesasByCurrency(state.despesas);
  $('expTotals').innerHTML = CURRENCIES.map(function (cur) {
    return '<div class="minikpi"><div class="minikpi-value">' + fmtMoney(by[cur], cur) + '</div>' +
      '<div class="minikpi-label">total em ' + (cur === 'BRL' ? 'R$' : cur === 'JPY' ? '¥' : 'US$') + '</div></div>';
  }).join('');
  var sl = sortedByDateDesc(state.saques);
  $('saqueList').innerHTML = sl.length ? sl.map(function (s) {
    return '<div class="rowitem"><div class="rowmain">' +
      '<div class="rowtitle">Saque de ' + fmtBRL(toCents(s.amount)) + '</div>' +
      '<div class="rowsub">' + fmtDateBR(s.date) + ' · taxa ' + fmtBRL(toCents(s.fee)) +
      ' · recebido ' + fmtBRL(toCents(s.amount) - toCents(s.fee)) + '</div></div>' +
      '<div class="rowside"><button class="del" type="button" data-del-saque="' + esc(s.id) + '">apagar</button></div></div>';
  }).join('') : '<p class="muted">Nenhum saque registrado.</p>';
  var st = saquesTotals(state.saques);
  $('saqueTotals').innerHTML =
    '<div class="minikpi"><div class="minikpi-value">' + fmtBRL(st.amount) + '</div><div class="minikpi-label">total sacado</div></div>' +
    '<div class="minikpi"><div class="minikpi-value">' + fmtBRL(st.fees) + '</div><div class="minikpi-label">em taxas de saque</div></div>' +
    '<div class="minikpi"><div class="minikpi-value">' + fmtBRL(st.received) + '</div><div class="minikpi-label">recebido</div></div>';
}

function fillConfigForm() {
  var c = state.config;
  $('cTaxPct').value = c.taxPct;
  $('cKiwifyPct').value = c.fees.kiwify.pct;
  $('cKiwifyFixed').value = c.fees.kiwify.fixed;
  $('cHotmartPct').value = c.fees.hotmart.pct;
  $('cHotmartFixed').value = c.fees.hotmart.fixed;
  $('cEduzzPct').value = c.fees.eduzz.pct;
  $('cEduzzFixed').value = c.fees.eduzz.fixed;
  $('cSaqueFee').value = c.saqueFee;
  if ($('cPayoutKiwify')) $('cPayoutKiwify').value = c.payoutDays.kiwify;
  if ($('cPayoutHotmart')) $('cPayoutHotmart').value = c.payoutDays.hotmart;
  if ($('cPayoutEduzz')) $('cPayoutEduzz').value = c.payoutDays.eduzz;
}

/* ---- Cartão do ciclo (⚙️ Ajustes) ---- */
var MONTH_NAMES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
function fillCycleForm() {
  var cs = $('cfgCycleStartDay'), cd = $('cfgCycleCloseDay');
  if (cs) cs.value = cycleStartDay() || '';
  if (cd) cd.value = cycleCloseDay() || '';
  renderCycleExample();
  var st = $('cfgCycleStatus');
  if (st) st.textContent = cycleCloseDay()
    ? 'Hoje vale o seu ciclo: começa dia ' + cycleStartDay() + ', fecha dia ' +
      cycleCloseDay() + ' — período de agora: ' + periodOfDate(todayISO()).label + '.'
    : 'Hoje vale o mês do calendário (dia 1 ao último dia) — período de agora: ' +
      periodOfDate(todayISO()).label + '.';
}
/* Exemplo ao vivo: o campo que a pessoa mexeu manda, o outro
   acompanha; mostra o período de agora com datas reais, antes de
   salvar. */
function renderCycleExample(source) {
  var el = $('cfgCycleExample');
  var startInput = $('cfgCycleStartDay'), closeInput = $('cfgCycleCloseDay');
  if (!el || !startInput || !closeInput) return;
  if (source === 'start') {
    var sv = parseInt(startInput.value, 10);
    if (sv >= 1 && sv <= 31) closeInput.value = cycleCloseDayForStart(sv);
    else if (!String(startInput.value).trim()) closeInput.value = '';
  } else if (source === 'close') {
    var cv = parseInt(closeInput.value, 10);
    if (cv >= 1 && cv <= 31) startInput.value = cycleStartDayForClose(cv);
    else if (!String(closeInput.value).trim()) startInput.value = '';
  }
  var v = parseInt(closeInput.value, 10);
  if (!(v >= 1 && v <= 31)) {
    el.textContent = 'Sem dias escolhidos: vale o mês do calendário, do dia 1 ao último dia do mês.';
    return;
  }
  var per = periodOfDate(todayISO(), v);
  el.textContent = 'Exemplo: começando no dia ' + cycleStartDayForClose(v) +
    ' e fechando no dia ' + v + ', o período de agora vai de ' +
    (+per.start.slice(8, 10)) + ' de ' + MONTH_NAMES[+per.start.slice(5, 7) - 1] +
    ' a ' + (+per.end.slice(8, 10)) + ' de ' + MONTH_NAMES[+per.end.slice(5, 7) - 1] +
    '. Uma venda do dia de início já entra no período novo.';
}
/* Salva (ou limpa, v = null) o ciclo só neste aparelho e
   redesenha os totais no período novo. Nada é apagado/movido. */
function setCycleCloseDay(v) {
  try {
    if (v) {
      localStorage.setItem('ven-cycleCloseDay', String(v));
      localStorage.setItem('ven-cycleStartDay', String(cycleStartDayForClose(v)));
    } else {
      localStorage.removeItem('ven-cycleCloseDay');
      localStorage.removeItem('ven-cycleStartDay');
    }
  } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  selectedBarMonth = null;
  fillCycleForm();
  renderAll();
  showToast(v
    ? '✔️ Seu mês: começa dia ' + cycleStartDayForClose(v) + ', fecha dia ' + v +
      ' — os totais agora somam nesse período.'
    : '✔️ Voltou pro mês do calendário (dia 1 ao último dia).');
}

function renderAll() {
  renderHome();
  renderVendas();
  renderAnuncios();
  renderDespesas();
  refreshCampaignOptions();
  renderVersionFooter();
}

function showView(name) {
  ['home', 'vendas', 'anuncios', 'despesas', 'ajustes'].forEach(function (v) {
    $('view-' + v).classList.toggle('hidden', v !== name);
    $('tab-' + v).classList.toggle('on', v === name);
  });
  var fab = $('fabWrap');
  if (fab) fab.classList.toggle('hidden', name !== 'home');
  closeFabMenu();
  window.scrollTo(0, 0);
}
/* Confirmação simples do registro (loop deixa→ação→recompensa sem
   casino: sem streak, sem confete, sem notificação). */
var toastTimer = null;
function showToast(msg) {
  var el = $('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 4000);
}
function closeFabMenu() {
  var menu = $('fabMenu'), btn = $('fabPlus');
  if (menu) menu.classList.add('hidden');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}
/* Registrou → volta pro Início com o semáforo e a % já atualizados
   na hora (renderAll roda antes) + confirmação simples. */
function confirmAndGoHome(msg) {
  showView('home');
  showToast(msg);
}

/* Select de campanhas do formulário de venda: só campanhas cujo
   produto bate com o produto escolhido/digitado. */
function refreshCampaignOptions(keepId) {
  var sel = $('vCampaign');
  if (!sel) return;
  var current = keepId !== undefined ? keepId : sel.value;
  var product = $('vProduct').value.trim();
  var opts = state.campanhas.filter(function (c) { return c.produto === product; });
  sel.innerHTML = '<option value="">Sem campanha</option>' + opts.map(function (c) {
    return '<option value="' + esc(c.id) + '">' + esc(c.nome) + '</option>';
  }).join('');
  sel.value = opts.some(function (c) { return c.id === current; }) ? current : '';
}

function startEditVenda(v) {
  editingVendaId = v.id;
  $('vDate').value = v.date;
  $('vProduct').value = v.product;
  $('vChannel').value = v.channel;
  $('vGross').value = v.gross;
  if ($('vStatus')) $('vStatus').value = isRefunded(v) ? 'reembolsada' : 'aprovada';
  if ($('vIsBump')) $('vIsBump').checked = !!v.isBump;
  refreshCampaignOptions(v.campaignId || '');
  $('btnAddVenda').textContent = 'Salvar alterações';
  $('editNote').classList.remove('hidden');
  showView('vendas');
  window.scrollTo(0, 0);
}
function cancelEditVenda() {
  editingVendaId = null;
  $('btnAddVenda').textContent = 'Adicionar venda';
  $('editNote').classList.add('hidden');
  $('vProduct').value = DEFAULT_PRODUCT;
  $('vGross').value = 47;
  if ($('vStatus')) $('vStatus').value = 'aprovada';
  if ($('vIsBump')) $('vIsBump').checked = false;
  refreshCampaignOptions('');
}

function numVal(id) {
  var v = parseFloat(String($(id).value).replace(',', '.'));
  return isFinite(v) ? v : NaN;
}

function bindEvents() {
  ['home', 'vendas', 'anuncios', 'despesas', 'ajustes'].forEach(function (v) {
    $('tab-' + v).addEventListener('click', function () { showView(v); });
  });

  /* Botão ＋ do polegar: abre o menu e leva ao fluxo existente. */
  var fabBtn = $('fabPlus');
  if (fabBtn) fabBtn.addEventListener('click', function () {
    var menu = $('fabMenu');
    var open = menu.classList.contains('hidden');
    menu.classList.toggle('hidden', !open);
    fabBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  document.querySelectorAll('[data-fab-go]').forEach(function (el) {
    el.addEventListener('click', function () {
      var go = el.getAttribute('data-fab-go');
      showView(go);
      var focusId = go === 'vendas' ? 'vGross' : go === 'anuncios' ? 'gAmount' : 'dDesc';
      var f = $(focusId);
      if (f && f.focus) f.focus();
    });
  });
  /* Deslizar a ficha de campanha pra próxima/anterior (toque). */
  var touchX = null;
  document.addEventListener('touchstart', function (ev) {
    touchX = ev.touches && ev.touches[0] ? ev.touches[0].clientX : null;
  }, { passive: true });
  document.addEventListener('touchend', function (ev) {
    if (touchX == null) return;
    var endX = ev.changedTouches && ev.changedTouches[0]
      ? ev.changedTouches[0].clientX : touchX;
    var dx = endX - touchX;
    touchX = null;
    if (Math.abs(dx) < 60) return;
    var card = ev.target && ev.target.closest
      ? ev.target.closest('#byCampaign, #campaignList') : null;
    if (!card) return;
    var dir = dx < 0 ? 1 : -1;
    if (card.id === 'byCampaign') homeCampIdx = clampIdx(homeCampIdx + dir, state.campanhas.length);
    else adsCampIdx = clampIdx(adsCampIdx + dir, state.campanhas.length);
    renderAll();
  }, { passive: true });

  $('vDate').value = todayISO();
  $('vProduct').value = DEFAULT_PRODUCT;
  $('vGross').value = 47;
  $('vProduct').addEventListener('input', function () { refreshCampaignOptions(); });
  $('btnCancelEdit').addEventListener('click', function () { cancelEditVenda(); });
  $('btnAddVenda').addEventListener('click', function () {
    var gross = numVal('vGross');
    if (!isFinite(gross) || gross <= 0) { alert('Informe o valor bruto da venda.'); return; }
    var fields = {
      date: $('vDate').value || todayISO(),
      product: $('vProduct').value.trim() || DEFAULT_PRODUCT,
      channel: $('vChannel').value,
      gross: gross,
      campaignId: $('vCampaign').value || null,
      isBump: !!($('vIsBump') && $('vIsBump').checked),
      status: ($('vStatus') && $('vStatus').value === 'reembolsada')
        ? 'reembolsada' : 'aprovada'
    };
    var eraEdicaoVenda = !!editingVendaId;
    if (editingVendaId) {
      state.vendas = state.vendas.map(function (v) {
        if (v.id !== editingVendaId) return v;
        return sanitizeVenda(Object.assign({}, v, fields));
      });
      cancelEditVenda();
    } else {
      state.vendas.push(sanitizeVenda(Object.assign({
        id: newId(), txid: null, origin: 'manual'
      }, fields)));
      $('vGross').value = 47;
      refreshCampaignOptions();
    }
    var eraEdicao = eraEdicaoVenda;
    saveState(); renderAll();
    confirmAndGoHome(eraEdicao
      ? '✔️ Alterações salvas — semáforo do dia atualizado.'
      : '✔️ Venda registrada — semáforo do dia atualizado.');
  });

  /* Campanhas */
  $('aInicio').value = todayISO();
  $('aProduto').value = DEFAULT_PRODUCT;
  $('btnAddCampanha').addEventListener('click', function () {
    var gasto = numVal('aGasto');
    if (!isFinite(gasto) || gasto < 0) { alert('Informe o gasto da campanha (pode ser 0).'); return; }
    var rate = numVal('aRate');
    state.campanhas.push(sanitizeCampanha({
      id: newId(),
      nome: $('aNome').value.trim() || 'Campanha',
      produto: $('aProduto').value.trim() || DEFAULT_PRODUCT,
      inicio: $('aInicio').value || todayISO(),
      fim: $('aFim').value || null,
      moeda: $('aMoeda').value,
      gasto: gasto,
      rateToBRL: isFinite(rate) && rate > 0 ? rate : null
    }));
    saveState(); renderAll();
    $('aNome').value = ''; $('aGasto').value = ''; $('aRate').value = ''; $('aFim').value = '';
  });

  /* Gasto de anúncio do dia (manual): trava campanha+data+fonte —
     lançar de novo atualiza, nunca duplica. */
  if ($('gDate')) $('gDate').value = todayISO();
  var btnGasto = $('btnAddGastoDia');
  if (btnGasto) btnGasto.addEventListener('click', function () {
    var campaignId = $('gCampaign').value;
    if (!campaignId) { alert('Crie uma campanha primeiro, depois lance o gasto do dia.'); return; }
    var amount = numVal('gAmount');
    if (!isFinite(amount) || amount < 0) { alert('Informe o gasto do dia (pode ser 0).'); return; }
    var clicks = $('gClicks').value === '' ? null : numVal('gClicks');
    var checkouts = $('gCheckouts').value === '' ? null : numVal('gCheckouts');
    var res = upsertAdSpend(state.adSpends, {
      id: newId(),
      campaignId: campaignId,
      date: $('gDate').value || todayISO(),
      amountCents: Math.round(amount * 100),
      currency: $('gCurrency').value,
      clicks: clicks != null && isFinite(clicks) ? clicks : null,
      checkouts: checkouts != null && isFinite(checkouts) ? checkouts : null,
      source: 'manual',
      note: $('gNote').value.trim()
    });
    state.adSpends = res.list;
    saveState(); renderAll();
    var el = $('gastoDiaResult');
    if (el) el.textContent = res.action === 'updated'
      ? '✔️ Gasto do dia atualizado (já existia lançamento manual desta campanha nesta data — nada foi duplicado).'
      : '✔️ Gasto do dia lançado.';
    confirmAndGoHome(res.action === 'updated'
      ? '✔️ Gasto do dia atualizado — semáforo do dia atualizado.'
      : '✔️ Gasto do dia lançado — semáforo do dia atualizado.');
  });

  /* Importação do relatório da plataforma (CSV) */
  $('impFile').addEventListener('change', function () {
    var f = $('impFile').files && $('impFile').files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { $('impText').value = String(reader.result || ''); };
    reader.readAsText(f);
  });
  $('btnImportSales').addEventListener('click', function () {
    var text = $('impText').value;
    if (!text.trim()) { alert('Escolha o arquivo CSV do relatório ou cole o conteúdo dele.'); return; }
    var res = importSalesFromCSV(text, $('impChannel').value, state.vendas);
    if (res.imported > 0) {
      state.vendas = state.vendas.concat(res.vendas);
      saveState(); renderAll();
    }
    $('impResult').textContent = res.imported + ' vendas importadas · ' +
      res.duplicates + ' duplicadas ignoradas · ' + res.skipped + ' linhas puladas';
  });

  $('dDate').value = todayISO();
  $('btnAddDespesa').addEventListener('click', function () {
    var amount = numVal('dAmount');
    if (!isFinite(amount) || amount === 0) { alert('Informe o valor da despesa.'); return; }
    state.despesas.push(sanitizeDespesa({
      id: newId(),
      date: $('dDate').value || todayISO(),
      desc: $('dDesc').value.trim(),
      currency: $('dCurrency').value,
      amount: amount
    }));
    saveState(); renderAll();
    $('dDesc').value = ''; $('dAmount').value = '';
    confirmAndGoHome('✔️ Despesa registrada — semáforo do dia atualizado.');
  });

  $('sDate').value = todayISO();
  $('sFee').value = state.config.saqueFee;
  $('btnAddSaque').addEventListener('click', function () {
    var amount = numVal('sAmount');
    var fee = numVal('sFee');
    if (!isFinite(amount) || amount <= 0) { alert('Informe o valor do saque.'); return; }
    state.saques.push(sanitizeSaque({
      id: newId(),
      date: $('sDate').value || todayISO(),
      amount: amount,
      fee: isFinite(fee) && fee >= 0 ? fee : state.config.saqueFee
    }));
    saveState(); renderAll();
    $('sAmount').value = '';
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.getAttribute) return;
    var decisaoBtn = t.closest ? t.closest('[data-decisao-escolha]') : null;
    if (decisaoBtn) {
      var dCamp = decisaoBtn.getAttribute('data-decisao-camp');
      var dDias = String(decisaoBtn.getAttribute('data-decisao-dias') || '').split(',');
      var dEscolha = decisaoBtn.getAttribute('data-decisao-escolha');
      var dRes = registrarDecisaoCampanha(decisoesCampanha, dCamp, dDias, dEscolha, todayISO());
      if (dRes.registro) {
        decisoesCampanha = dRes.list;
        saveDecisoes();
        renderAll();
        showToast(dEscolha === 'pausar'
          ? '✔️ Decisão anotada neste aparelho — o app não pausou nada no Meta. Pause lá quando puder.'
          : '⏰ Pergunta adiada até amanhã — nada foi alterado no Meta.');
      }
      return;
    }
    var desfazerBtn = t.closest ? t.closest('[data-decisao-desfazer]') : null;
    if (desfazerBtn) {
      decisoesCampanha = removerDecisaoCampanha(decisoesCampanha,
        desfazerBtn.getAttribute('data-decisao-desfazer'),
        String(desfazerBtn.getAttribute('data-decisao-dias') || '').split(','));
      saveDecisoes();
      renderAll();
      showToast('Anotação desfeita — a pergunta voltou.');
      return;
    }
    var footerBtn = t.closest ? t.closest('[data-footer-go]') : null;
    if (footerBtn) {
      showView(footerBtn.getAttribute('data-footer-go'));
      return;
    }
    var panelBtn = t.closest ? t.closest('[data-home-panel]') : null;
    if (panelBtn) {
      var pname = panelBtn.getAttribute('data-home-panel');
      openHomePanel = openHomePanel === pname ? null : pname;
      renderHome();
      if (openHomePanel) {
        var panel = document.querySelector('[data-panel="' + openHomePanel + '"]');
        if (panel && panel.scrollIntoView) {
          try { panel.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {/* erro opcional ignorado de propósito: o fluxo principal segue */}
        }
      }
      return;
    }
    if (t.closest && t.closest('[data-close-panel]')) {
      openHomePanel = null;
      renderHome();
      window.scrollTo(0, 0);
      return;
    }
    var navBtn = t.closest ? t.closest('[data-camp-nav]') : null;
    if (navBtn && !navBtn.disabled) {
      var parts = navBtn.getAttribute('data-camp-nav').split(':');
      var step = parts[1] === 'next' ? 1 : -1;
      if (parts[0] === 'home') homeCampIdx = clampIdx(homeCampIdx + step, state.campanhas.length);
      else adsCampIdx = clampIdx(adsCampIdx + step, state.campanhas.length);
      renderAll();
      return;
    }
    var widgetEl = t.closest ? t.closest('[data-widget]') : null;
    if (widgetEl) {
      var wid = widgetEl.getAttribute('data-widget');
      openWidget = openWidget === wid ? null : wid;
      renderHome();
      return;
    }
    var dg = t.getAttribute('data-del-gasto');
    if (dg) {
      if (!confirm('Apagar este lançamento de gasto? Não dá para desfazer.')) return;
      state.adSpends = state.adSpends.filter(function (a) { return a.id !== dg; });
      saveState(); renderAll();
      return;
    }
    var bar = t.getAttribute('data-bar-month') ||
      (t.parentNode && t.parentNode.getAttribute ? t.parentNode.getAttribute('data-bar-month') : null);
    if (bar) {
      selectedBarMonth = selectedBarMonth === bar ? null : bar;
      renderHome();
      return;
    }
    var edv = t.getAttribute('data-edit-venda');
    if (edv) {
      var v = state.vendas.filter(function (x) { return x.id === edv; })[0];
      if (v) startEditVenda(v);
      return;
    }
    var dv = t.getAttribute('data-del-venda');
    var dd = t.getAttribute('data-del-despesa');
    var ds = t.getAttribute('data-del-saque');
    var dc = t.getAttribute('data-del-campanha');
    /* Apagar é irreversível: pede confirmação antes (auditoria UX
       V1 — ação destrutiva precisa de fricção). */
    if (dv) {
      if (!confirm('Apagar esta venda? Não dá para desfazer.')) return;
      state.vendas = state.vendas.filter(function (v) { return v.id !== dv; });
      if (editingVendaId === dv) cancelEditVenda();
    }
    else if (dd) {
      if (!confirm('Apagar esta despesa? Não dá para desfazer.')) return;
      state.despesas = state.despesas.filter(function (d) { return d.id !== dd; });
    }
    else if (ds) {
      if (!confirm('Apagar este saque? Não dá para desfazer.')) return;
      state.saques = state.saques.filter(function (s) { return s.id !== ds; });
    }
    else if (dc) {
      if (!confirm('Apagar esta campanha? As vendas atribuídas a ela ficam sem campanha e os lançamentos diários de gasto dela são apagados. Não dá para desfazer.')) return;
      state.campanhas = state.campanhas.filter(function (c) { return c.id !== dc; });
      state.adSpends = state.adSpends.filter(function (a) { return a.campaignId !== dc; });
      state.vendas = state.vendas.map(function (v) {
        return v.campaignId === dc ? Object.assign({}, v, { campaignId: null }) : v;
      });
    }
    else return;
    saveState(); renderAll();
  });

  /* Cartão do ciclo (com guarda: HTML antigo em cache não tem os
     campos novos — o resto do app segue funcionando). */
  var cfgCycleStartEl = $('cfgCycleStartDay');
  if (cfgCycleStartEl) cfgCycleStartEl.addEventListener('input', function () { renderCycleExample('start'); });
  var cfgCycleCloseEl = $('cfgCycleCloseDay');
  if (cfgCycleCloseEl) cfgCycleCloseEl.addEventListener('input', function () { renderCycleExample('close'); });
  var cfgSaveCycleEl = $('cfgSaveCycle');
  if (cfgSaveCycleEl) cfgSaveCycleEl.addEventListener('click', function () {
    var rawStart = String(($('cfgCycleStartDay') || {}).value || '').trim();
    var rawClose = String(($('cfgCycleCloseDay') || {}).value || '').trim();
    if (!rawStart && !rawClose) { setCycleCloseDay(null); return; }
    var s = parseInt(rawStart, 10), v = parseInt(rawClose, 10);
    var startOk = s >= 1 && s <= 31 && String(s) === rawStart.replace(/^0+/, '');
    var closeOk = v >= 1 && v <= 31 && String(v) === rawClose.replace(/^0+/, '');
    if ((rawStart && !startOk) || (rawClose && !closeOk)) {
      alert('Digite dias de 1 a 31 — ou deixe vazio pro mês do calendário.');
      return;
    }
    if (startOk && closeOk && cycleCloseDayForStart(s) !== v) {
      alert('O início é o dia seguinte ao fechamento (ex.: começa 26, fecha 25). Ajuste um dos dois.');
      return;
    }
    setCycleCloseDay(closeOk ? v : cycleCloseDayForStart(s));
  });
  var cfgClearCycleEl = $('cfgClearCycle');
  if (cfgClearCycleEl) cfgClearCycleEl.addEventListener('click', function () { setCycleCloseDay(null); });

  $('btnSaveConfig').addEventListener('click', function () {
    var taxPct = numVal('cTaxPct');
    state.config = sanitizeConfig({
      taxPct: isFinite(taxPct) ? taxPct : state.config.taxPct,
      fees: {
        kiwify: { pct: numVal('cKiwifyPct'), fixed: numVal('cKiwifyFixed') },
        hotmart: { pct: numVal('cHotmartPct'), fixed: numVal('cHotmartFixed') },
        eduzz: { pct: numVal('cEduzzPct'), fixed: numVal('cEduzzFixed') }
      },
      saqueFee: numVal('cSaqueFee'),
      payoutDays: {
        kiwify: $('cPayoutKiwify') ? numVal('cPayoutKiwify') : state.config.payoutDays.kiwify,
        hotmart: $('cPayoutHotmart') ? numVal('cPayoutHotmart') : state.config.payoutDays.hotmart,
        eduzz: $('cPayoutEduzz') ? numVal('cPayoutEduzz') : state.config.payoutDays.eduzz
      }
    });
    saveState(); fillConfigForm();
    $('sFee').value = state.config.saqueFee;
    renderAll();
    alert('Ajustes salvos. As contas das vendas usam os valores novos.');
  });

  /* Guarda: HTML antigo em cache não tem o botão e o resto segue. */
  var btnExcel = $('btnExportExcel');
  if (btnExcel) btnExcel.addEventListener('click', function () {
    var bytes = buildXlsx(excelSheets(state));
    var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'salro-vendas-' + todayISO() + '.xlsx';
    document.body.appendChild(a); a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 400);
  });
  $('btnExport').addEventListener('click', function () {
    var text = JSON.stringify(buildBackupPayload(state), null, 1);
    $('backupText').value = text;
    var blob = new Blob([text], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'salro-vendas-backup.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () {
      URL.revokeObjectURL(a.href);
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 400);
  });
  $('backupFile').addEventListener('change', function () {
    var f = $('backupFile').files && $('backupFile').files[0];
    if (!f) return;
    var reader = new FileReader();
    reader.onload = function () { $('backupText').value = String(reader.result || ''); };
    reader.readAsText(f);
  });
  $('btnImport').addEventListener('click', function () {
    var parsed;
    try { parsed = JSON.parse($('backupText').value); }
    catch (e) { alert('O texto não é um backup válido.'); return; }
    var res = mergeImport(state, parsed);
    state = res.state;
    saveState(); fillConfigForm(); renderAll();
    alert('Importação concluída: ' + res.added + ' novo(s), ' + res.updated + ' atualizado(s). Nada foi apagado.');
  });

  /* Nuvem (Google Drive) */
  $('driveSave').addEventListener('click', function () { driveSaveConfig(); });
  $('driveUp').addEventListener('click', function () { driveUpload(false); });
  $('driveUpForce').addEventListener('click', function () { driveUpload(true); });
  $('driveDown').addEventListener('click', function () { driveDownload(); });
}

/* ============ Nuvem (Google Drive) ============ */
/* Mesma ponte dos outros apps Salro: um Apps Script na conta Google
   dele guarda UM arquivo de backup no Drive (salro-vendas-nuvem.json).
   GET ?key=&action=read devolve {ok, exists, updatedAt, data};
   POST ?key=&action=write (corpo = o JSON do backup, como texto puro,
   pra não disparar preflight de CORS) devolve {ok, updatedAt}.
   Link e chave ficam salvos só neste aparelho (ven-driveUrl/
   ven-driveKey, chaves separadas do ven-state) — NUNCA entram no
   payload do backup. */
function driveConfig() {
  return {
    url: String(localStorage.getItem('ven-driveUrl') || '').trim(),
    key: String(localStorage.getItem('ven-driveKey') || '').trim()
  };
}
function driveApiUrl(action) {
  var c = driveConfig();
  var sep = c.url.indexOf('?') >= 0 ? '&' : '?';
  return c.url + sep + 'key=' + encodeURIComponent(c.key) + '&action=' + action;
}
function driveSetStatus(msg) {
  var el = $('driveStatus');
  if (el) el.textContent = msg;
}
function driveFmtWhen(ts) {
  var n = Number(ts || 0);
  return n > 0 ? new Date(n).toLocaleString('pt-BR') : 'nunca';
}
function driveRenderSync() {
  var el = $('driveSync');
  if (el) {
    el.textContent = 'Envio: ' + driveFmtWhen(localStorage.getItem('ven-driveLastUp')) +
      ' · Baixa: ' + driveFmtWhen(localStorage.getItem('ven-driveLastDown'));
  }
  renderSyncPill();
}
/* Selo de sincronização no topo (v1.3.1): visível em todas as
   telas — sincronizado com a hora, pendente, sincronizando ou
   nuvem não ligada. Antes só havia os horários escondidos em
   Ajustes, e uma subida que falhasse não aparecia em lugar nenhum. */
function renderSyncPill() {
  var pill = (typeof document !== 'undefined' && document.getElementById)
    ? document.getElementById('syncPill') : null;
  if (!pill) return;
  if (!autoSyncConfigured()) {
    pill.textContent = '☁️ nuvem não ligada';
    pill.className = 'sync-pill off';
    return;
  }
  if (autoSyncRunning || autoSyncPulling) {
    pill.textContent = '☁️ sincronizando…';
    pill.className = 'sync-pill busy';
    return;
  }
  if (autoSyncIsDirty()) {
    pill.textContent = autoSyncFailed
      ? '⚠️ pendente — sem conexão, tento de novo'
      : '☁️ pendente — enviando já já';
    pill.className = 'sync-pill warn';
    return;
  }
  var last = Math.max(Number(localStorage.getItem('ven-driveLastUp') || 0),
    Number(localStorage.getItem('ven-driveLastDown') || 0));
  pill.textContent = last > 0
    ? '☁️ sincronizado · ' + new Date(last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : '☁️ sincronizado';
  pill.className = 'sync-pill ok';
}
function fillDriveForm() {
  var u = $('driveUrl'), k = $('driveKey');
  if (u) u.value = localStorage.getItem('ven-driveUrl') || '';
  if (k) k.value = localStorage.getItem('ven-driveKey') || '';
  driveRenderSync();
}
function driveSaveConfig() {
  localStorage.setItem('ven-driveUrl', String($('driveUrl').value || '').trim());
  localStorage.setItem('ven-driveKey', String($('driveKey').value || '').trim());
  driveShowForce(false);
  driveSetStatus('✔️ Link e chave salvos neste aparelho.');
  /* Com link+chave no lugar, a sincronização automática já pode
     começar: baixa e junta agora (padrão dos outros apps). */
  autoSyncOnOpen();
}
function driveFetchJson(url, options) {
  var p;
  try { p = fetch(url, options); } catch (e) { p = Promise.reject(e); }
  return p.then(function (res) {
    return res.json().catch(function () { return null; });
  }).then(function (body) {
    if (!body || body.ok !== true) {
      if (body && body.error === 'unauthorized') throw new Error('unauthorized');
      throw new Error('network');
    }
    return body;
  }).catch(function (e) {
    if (e && e.message === 'unauthorized') throw e;
    throw new Error('network');
  });
}
function driveErrorAlert(e) {
  alert(e && e.message === 'unauthorized'
    ? '❌ O script recusou a chave. Confira se a chave salva aqui é igual à chave do script.'
    : '❌ Não consegui falar com o script. Confira o link e a conexão com a internet.');
}
function driveShowForce(show) {
  var b = $('driveUpForce');
  if (b) b.classList.toggle('hidden', !show);
}
/* Enviar: antes de escrever, lê a nuvem. Se lá houver MAIS vendas
   que neste aparelho, trava e pede a confirmação explícita do botão
   "Enviar mesmo assim" (trava do ecossistema: backup maior nunca é
   sobrescrito em silêncio por um menor). */
function driveUpload(force) {
  var c = driveConfig();
  if (!c.url || !c.key) { alert('Primeiro cole o link do script e a chave secreta, e toque em Salvar.'); return; }
  driveShowForce(false);
  driveSetStatus('Consultando a nuvem antes de enviar…');
  driveFetchJson(driveApiUrl('read'), { method: 'GET' }).then(function (r) {
    if (!force && r.exists && r.data) {
      if (r.data.app !== 'salro-vendas') {
        driveSetStatus('⚠️ O que está na nuvem não parece um backup do Salro Vendas. ' +
          'Para sobrescrever mesmo assim, toque em "Enviar mesmo assim".');
        driveShowForce(true);
        return;
      }
      var remoteCount = sanitizeState(extractState(r.data)).vendas.length;
      if (shouldBlockUpload(state.vendas.length, remoteCount)) {
        driveSetStatus('⚠️ A nuvem tem ' + remoteCount + ' venda(s) e este aparelho tem ' +
          state.vendas.length + '. Enviar agora substituiria o backup maior pelo menor. ' +
          'Baixe da nuvem e junte primeiro — ou toque em "Enviar mesmo assim" se tiver certeza.');
        driveShowForce(true);
        return;
      }
    }
    driveSetStatus('Enviando pra nuvem…');
    return driveFetchJson(driveApiUrl('write'), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(buildBackupPayload(state))
    }).then(function (w) {
      localStorage.setItem('ven-driveLastUp', String(Date.now()));
      if (w && w.updatedAt) localStorage.setItem('ven-driveRemoteAt', String(w.updatedAt));
      autoSyncClearDirty(autoSyncDirtySeq);
      driveSetStatus('✔️ Backup enviado pra nuvem com ' + state.vendas.length +
        (state.vendas.length === 1 ? ' venda.' : ' vendas.'));
      driveRenderSync();
    });
  }).catch(function (e) {
    driveSetStatus('');
    driveErrorAlert(e);
  });
}
/* Baixar e juntar: merge por id que só ACRESCENTA (a versão local de
   um id existente vence), nunca apaga, e a config fica a local. */
function driveDownload() {
  var c = driveConfig();
  if (!c.url || !c.key) { alert('Primeiro cole o link do script e a chave secreta, e toque em Salvar.'); return; }
  driveShowForce(false);
  driveSetStatus('Consultando a nuvem…');
  driveFetchJson(driveApiUrl('read'), { method: 'GET' }).then(function (r) {
    if (!r.exists || !r.data) {
      driveSetStatus('Ainda não há backup na nuvem. Envie o primeiro pelo botão de enviar.');
      return;
    }
    if (!r.data || typeof r.data !== 'object' || r.data.app !== 'salro-vendas') {
      driveSetStatus('❌ O que veio da nuvem não é um backup do Salro Vendas. Nada foi alterado.');
      return;
    }
    var res = mergeCloudDownload(state, r.data);
    state = res.state;
    saveState();
    localStorage.setItem('ven-driveLastDown', String(Date.now()));
    if (r.updatedAt) localStorage.setItem('ven-driveRemoteAt', String(r.updatedAt));
    driveRenderSync();
    renderAll();
    driveSetStatus('✔️ Baixado da nuvem: ' + res.added + ' novo(s) juntado(s), ' +
      (res.updated || 0) + ' lançamento(s) de anúncio atualizado(s). Nada foi apagado.');
  }).catch(function (e) {
    driveSetStatus('');
    driveErrorAlert(e);
  });
}

/* ============ Sincronização automática (v1.2) ============
   Mesmo padrão aprovado do Recibos v1.23 / Salário V6.1.6, sem
   tocar nos botões manuais, que continuam funcionando:
   - ABERTURA: baixa a nuvem e junta por id (mergeCloudDownload,
     a mesma junção do botão de baixar: só acrescenta, o local
     vence, nada é apagado), em silêncio; falha de rede não mostra
     erro nem trava o app.
   - MUDANÇA LOCAL: toda gravação (saveState) agenda uma subida
     com espera de 4s (agrupa lançamentos seguidos). Ao esconder
     o app (visibilitychange), a subida pendente acontece na hora.
   - SUBIDA SEGURA: antes de postar, relê a nuvem. Se ela está
     EXATAMENTE como este aparelho viu por último (updatedAt
     guardado em ven-driveRemoteAt), posta o estado local como
     está — é assim que EXCLUSÕES se propagam. Se a nuvem mudou
     (outro aparelho subiu algo), junta primeiro e posta o
     resultado juntado — nunca um backup menor por cima de um
     maior, a regra de sempre. Se o arquivo da nuvem não for do
     Salro Vendas, a subida automática NÃO sobrescreve: o envio
     manual com "Enviar mesmo assim" continua sendo a válvula. */
var autoSyncReady = false;        // true depois do sync de abertura
var autoSyncApplyingRemote = false; // true enquanto aplica a nuvem
var autoSyncRunning = false;
var autoSyncPulling = false;
var autoSyncFailed = false;       // última tentativa automática falhou
var autoSyncTimer = null;
var autoSyncRetryTimer = null;
var autoSyncDirtySeq = 0;         // sobe a cada gravação local
var autoSyncLastPullAt = 0;

/* Pendência persistida (v1.3.1): ven-driveDirty = '1' enquanto há
   mudança local ainda não confirmada na nuvem. */
function autoSyncIsDirty() {
  try { return localStorage.getItem('ven-driveDirty') === '1'; } catch (e) { return false; }
}
function autoSyncMarkDirty() {
  if (!autoSyncReady || autoSyncApplyingRemote || !autoSyncConfigured()) return;
  autoSyncDirtySeq++;
  try { localStorage.setItem('ven-driveDirty', '1'); } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  renderSyncPill();
}
function autoSyncClearDirty(seq) {
  /* Só limpa se nada novo foi gravado durante a subida. */
  if (seq !== autoSyncDirtySeq) return;
  try { localStorage.removeItem('ven-driveDirty'); } catch (e) {/* armazenamento do aparelho indisponível: segue sem travar a tela */}
  autoSyncFailed = false;
}

function autoSyncConfigured() {
  var c = driveConfig();
  return !!(c.url && c.key);
}
function autoSyncValidPayload(data) {
  return !!(data && typeof data === 'object' && data.app === 'salro-vendas');
}
/* Aplica um backup vindo da nuvem sem disparar nova subida. */
function autoSyncApply(data) {
  autoSyncApplyingRemote = true;
  try {
    var res = mergeCloudDownload(state, data);
    if (res.added > 0 || res.updated > 0) {
      state = res.state;
      saveState();
      renderAll();
    }
    return res.added > 0 || res.updated > 0;
  } finally { autoSyncApplyingRemote = false; }
}
/* Baixa e junta. Resolve true se algo entrou. Silencioso. */
function autoSyncPull() {
  if (!autoSyncConfigured() || autoSyncPulling) return Promise.resolve(false);
  autoSyncPulling = true;
  autoSyncLastPullAt = Date.now();
  renderSyncPill();
  return driveFetchJson(driveApiUrl('read'), { method: 'GET' }).then(function (r) {
    autoSyncPulling = false;
    if (!r.exists || !autoSyncValidPayload(r.data)) { driveRenderSync(); return false; }
    var changed = autoSyncApply(r.data);
    localStorage.setItem('ven-driveLastDown', String(Date.now()));
    if (r.updatedAt) localStorage.setItem('ven-driveRemoteAt', String(r.updatedAt));
    driveRenderSync();
    return changed;
  }).catch(function () {
    autoSyncPulling = false;
    if (autoSyncIsDirty()) autoSyncFailed = true;
    renderSyncPill();
    return false;
  });
}
/* Sobe o estado atual, com a leitura de conferência antes. */
function autoSyncPush() {
  if (!autoSyncConfigured() || autoSyncRunning) return Promise.resolve(false);
  autoSyncRunning = true;
  renderSyncPill();
  var seq = autoSyncDirtySeq;
  var finish = function (ok) {
    autoSyncRunning = false;
    if (ok) { autoSyncClearDirty(seq); }
    else if (autoSyncIsDirty()) { autoSyncFailed = true; scheduleAutoSyncRetry(); }
    renderSyncPill();
    return ok;
  };
  return driveFetchJson(driveApiUrl('read'), { method: 'GET' }).then(function (r) {
    if (r && r.exists && r.data && !autoSyncValidPayload(r.data)) {
      return finish(false); /* nuvem de outro app: não sobrescreve */
    }
    var known = String(localStorage.getItem('ven-driveRemoteAt') || '');
    var cloudSame = !!(r && r.exists && r.updatedAt && String(r.updatedAt) === known);
    if (r && r.exists && !cloudSame && autoSyncValidPayload(r.data)) autoSyncApply(r.data);
    return driveFetchJson(driveApiUrl('write'), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(buildBackupPayload(state))
    }).then(function (w) {
      localStorage.setItem('ven-driveLastUp', String(Date.now()));
      if (w && w.updatedAt) localStorage.setItem('ven-driveRemoteAt', String(w.updatedAt));
      driveRenderSync();
      return finish(true);
    });
  }).catch(function () { return finish(false); });
}
function scheduleAutoSync() {
  if (!autoSyncReady || autoSyncApplyingRemote || !autoSyncConfigured()) return;
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(function () {
    autoSyncTimer = null;
    autoSyncPush();
  }, 4000);
  renderSyncPill();
}
/* Subida que falhou (sem rede, por exemplo) tenta de novo em 30s
   com o app aberto — a pendência continua gravada e visível no
   selo até confirmar. */
function scheduleAutoSyncRetry() {
  if (autoSyncRetryTimer) return;
  autoSyncRetryTimer = setTimeout(function () {
    autoSyncRetryTimer = null;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (autoSyncIsDirty()) autoSyncPush();
  }, 30000);
}
/* Voltar pro app (v1.3.1): puxa a nuvem de novo — no máximo uma
   vez por minuto. Se há pendência local, a subida já relê e junta
   antes de postar, então ela tem prioridade. */
function autoSyncOnReturn() {
  if (!autoSyncReady || !autoSyncConfigured()) return;
  if (autoSyncIsDirty()) { autoSyncPush(); return; }
  if (Date.now() - autoSyncLastPullAt > 60000) autoSyncPull();
}
/* Sobe já, se houver subida agendada (app indo pro fundo). */
function flushAutoSync() {
  if (!autoSyncTimer) return;
  clearTimeout(autoSyncTimer);
  autoSyncTimer = null;
  autoSyncPush();
}
/* Abertura do app (e logo após salvar link+chave): baixa e junta,
   e só então libera as subidas automáticas. */
function autoSyncOnOpen() {
  if (!autoSyncConfigured()) { autoSyncReady = true; renderSyncPill(); return Promise.resolve(false); }
  return autoSyncPull().then(function (changed) {
    autoSyncReady = true;
    renderSyncPill();
    /* Pendência de uma sessão anterior (subida que falhou ou app
       fechado antes): sobe agora, sem esperar nova gravação. */
    if (autoSyncIsDirty()) autoSyncPush();
    return changed;
  });
}

/* Rodapé de versão: "Salro Vendas · versão X.Y" no fim das telas
   Início e Ajustes — é assim que o usuário confirma que a
   atualização chegou. A fonte única é APP_VERSION. O texto é
   preenchido pelo JS e, se o HTML em cache for antigo e não tiver
   o elemento, ele é criado aqui (sem duplicar em re-render). */
function renderVersionFooter(doc) {
  var d = doc || (typeof document !== 'undefined' ? document : null);
  if (!d || !d.getElementById || !d.createElement) return '';
  var text = 'Salro Vendas · versão ' + APP_VERSION;
  var views = ['view-home', 'view-ajustes'];
  for (var i = 0; i < views.length; i++) {
    var view = d.getElementById(views[i]);
    if (!view || !view.appendChild) continue;
    var found = null;
    if (view.querySelectorAll) {
      var kids = view.querySelectorAll('.app-version');
      if (kids && kids.length) found = kids[0];
    }
    if (!found) {
      found = d.createElement('div');
      found.className = 'app-version';
      view.appendChild(found);
    }
    found.textContent = text;
  }
  return text;
}

function init() {
  state = loadState();
  decisoesCampanha = loadDecisoes();
  bindEvents();
  fillConfigForm();
  fillCycleForm();
  fillDriveForm();
  renderAll();
  showView('home');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(function () {/* sem service worker: o app segue online do mesmo jeito */});
  }
  /* Sincronização automática (v1.2): baixa e junta ao abrir; app
     indo pro fundo com subida agendada → sobe na hora. */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushAutoSync();
    else autoSyncOnReturn();
  });
  window.addEventListener('focus', autoSyncOnReturn);
  renderSyncPill();
  autoSyncOnOpen();
}

if (typeof document !== 'undefined' && document.getElementById) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}

/* Exporta as funções puras para testes em Node (ignorado no navegador). */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    APP_VERSION: APP_VERSION,
    DEFAULT_CONFIG: DEFAULT_CONFIG,
    DEFAULT_PRODUCT: DEFAULT_PRODUCT,
    CHANNELS: CHANNELS, CURRENCIES: CURRENCIES,
    toCents: toCents, fmtBRL: fmtBRL, fmtJPY: fmtJPY, fmtUSD: fmtUSD,
    fmtMoney: fmtMoney, fmtDateBR: fmtDateBR,
    feeFor: feeFor, saleBreakdown: saleBreakdown, totals: totals,
    despesasByCurrency: despesasByCurrency, saquesTotals: saquesTotals,
    parseCSV: parseCSV, parseGrossToCents: parseGrossToCents,
    parseDateFlex: parseDateFlex, importSalesFromCSV: importSalesFromCSV,
    CHANNEL_KEYS: CHANNEL_KEYS,
    sanitizeCampanha: sanitizeCampanha, campaignGastoBRL: campaignGastoBRL,
    campaignMetrics: campaignMetrics, adsTotalsBRL: adsTotalsBRL,
    unattributedCount: unattributedCount, productSummaries: productSummaries,
    monthlyLucro: monthlyLucro,
    sanitizeConfig: sanitizeConfig, sanitizeVenda: sanitizeVenda,
    sanitizeDespesa: sanitizeDespesa, sanitizeSaque: sanitizeSaque,
    sanitizeState: sanitizeState, buildBackupPayload: buildBackupPayload,
    buildResumo: buildResumo, mergeCloudDownload: mergeCloudDownload,
    shouldBlockUpload: shouldBlockUpload,
    moneyClass: moneyClass, excelSheets: excelSheets, buildXlsx: buildXlsx,
    mergeImport: mergeImport, renderVersionFooter: renderVersionFooter,
    isRefunded: isRefunded, activeSales: activeSales,
    sanitizeAdSpend: sanitizeAdSpend, adSpendKey: adSpendKey,
    upsertAdSpend: upsertAdSpend, dedupeAdSpends: dedupeAdSpends,
    campaignAdSpends: campaignAdSpends, adSpendBRL: adSpendBRL,
    campaignSpend: campaignSpend, addDaysISO: addDaysISO,
    campaignDailySeries: campaignDailySeries,
    campaignInsights: campaignInsights, bumpStats: bumpStats,
    formatarPorcento: formatarPorcento, porcentoNumero: porcentoNumero,
    channelSummaries: channelSummaries,
    payoutCalendar: payoutCalendar, weekCompare: weekCompare,
    dayResult: dayResult,
    sanitizeDecisaoCampanha: sanitizeDecisaoCampanha,
    sanitizeDecisoesCampanha: sanitizeDecisoesCampanha,
    registrarDecisaoCampanha: registrarDecisaoCampanha,
    removerDecisaoCampanha: removerDecisaoCampanha,
    estadoDecisaoCampanha: estadoDecisaoCampanha,
    productPlatformCounts: productPlatformCounts,
    cycleCloseDay: cycleCloseDay, cycleStartDay: cycleStartDay,
    cycleStartDayForClose: cycleStartDayForClose,
    cycleCloseDayForStart: cycleCloseDayForStart,
    lastDayOfMonth: lastDayOfMonth, cycleClosingDay: cycleClosingDay,
    periodKeyOf: periodKeyOf, periodRange: periodRange,
    periodRangeLabel: periodRangeLabel, periodOfDate: periodOfDate,
    periodAdSpendBRL: periodAdSpendBRL
  };
}
