// Motor da carteira: posições, custo médio, resultado realizado, proventos, reconciliação e TIR.
// Mesma lógica do relatório (v9), generalizada para qualquer extrato de movimentação da B3.
import { xirr, dias, ym, soma, hojeISO } from './lib.js';

export const PROV = ['Dividendo', 'Juros Sobre Capital Próprio', 'Rendimento'];
export const TICKER_RE = /^[A-Z0-9]{4}\d{1,2}[A-Z]?$/;
export const classe = (t, fund) => {
  if (t === 'IVVB11' || /^(BOVA|SMAL|IVVB|HASH|DIVO|NASD|SPXI|XINA|GOLD)11$/.test(t)) return 'ETF';
  if (/11$/.test(t) && !(fund?.[t]?.lpa)) return 'FII';
  return 'Ação';
};
const FIN = new Set(['Bancos', 'Seguros', 'Serviços Financeiros', 'Intermediários Financeiros', 'Financeiro']);
export const ehFinanceiro = (setor) => FIN.has(setor);

// Aplica os ajustes manuais (ignorar lançamentos, subscrições, entradas sem custo) e ordena.
export function prepararMovs(st) {
  const ign = (st.ajustes || []).filter((a) => a.tipo === 'ignorar');
  let movs = (st.movs || []).filter((x) => !ign.some((a) => a.d === x.d && a.tk === x.tk && a.mov === x.mov));
  movs = movs.map((x) => ({ ...x }));
  for (const a of st.ajustes || []) {
    if (a.tipo === 'subscricao') movs.push({ io: 'Credito', d: a.d, mov: '_Subscrição', tk: a.tk, q: +a.q, v: +a.v, ajuste: true });
    if (a.tipo === 'entrada') movs.push({ io: 'Credito', d: a.d, mov: '_Entrada', tk: a.tk, q: +a.q, v: +(a.v || 0), ajuste: true });
  }
  movs.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : (a.io === 'Credito' ? 0 : 1) - (b.io === 'Credito' ? 0 : 1)));
  return movs;
}

export function calcular(st, opts = {}) {
  const fund = st.fundamentos || {};
  const precos = st.precos || {};
  const ref = opts.ref || hojeISO();
  const movs = prepararMovs(st);
  const q = {}, cost = {}, realized = {}, nomes = {}, primeira = {}, ultimaVenda = {};
  const add = (o, k, v) => { o[k] = (o[k] || 0) + v; };
  const cf = [];
  let compras = 0, vendas = 0, prov = 0, leil = 0, subs = 0, amort = 0, custoBonif = 0;
  const eventos = {}; // desdobros, bonificações e grupamentos: fator k (1 ação antiga = k novas)
  const bonifs = [];
  const tot = { div: 0, jcp: 0, rend: 0 };
  const provMes = {}; const provAtivo = {}; const provAno = {};
  const avisos = [];

  for (const x of movs) {
    const t = x.tk, m = x.mov, v = x.v || 0;
    if (x.prod) nomes[t] = nomes[t] || x.prod.split(' - ').slice(1).join(' - ');
    if (m === 'Transferência - Liquidação') {
      if (x.io === 'Credito') {
        add(q, t, x.q); add(cost, t, v); compras += v; cf.push([x.d, -v]);
        if (!primeira[t]) primeira[t] = x.d;
      } else {
        const held = q[t] || 0;
        const sold = Math.min(x.q, held);
        const cb = held > 0 ? (cost[t] || 0) / held * sold : 0;
        add(realized, t, v - cb); cost[t] = (cost[t] || 0) - cb; q[t] = held - sold;
        if (x.q > held + 0.6 && !/^[A-Z]{4}(1|2|9|10)$/.test(t)) avisos.push(`Venda de ${x.q} ${t} em ${x.d} maior que a posição (${held}).`);
        vendas += v; cf.push([x.d, v]); ultimaVenda[t] = x.d;
      }
    } else if (m === '_Subscrição') {
      add(q, t, x.q); add(cost, t, v); subs += v; cf.push([x.d, -v]);
    } else if (m === '_Entrada') {
      add(q, t, x.q); add(cost, t, v);
    } else if (['Bonificação em Ativos', 'Desdobro', 'Cisão'].includes(m)) {
      const held = q[t] || 0;
      if (held > 0 && m !== 'Cisão') (eventos[t] = eventos[t] || []).push({ d: x.d, k: (held + x.q) / held });
      if (m === 'Bonificação em Ativos') {
        const aj = (st.ajustes || []).find((a) => a.tipo === 'custo_bonificacao' && a.tk === t && a.d === x.d);
        const cu = aj ? (+aj.v || 0) * x.q : 0;
        add(cost, t, cu); custoBonif += cu;
        bonifs.push({ t, d: x.d, q: x.q, custoUnit: aj ? +aj.v : null });
      }
      add(q, t, x.q);
    }
    else if (m === 'Fração em Ativos') add(q, t, -x.q);
    else if (m === 'Grupamento') { const held = q[t] || 0; if (held > 0) (eventos[t] = eventos[t] || []).push({ d: x.d, k: x.q / held }); q[t] = x.q; }
    else if (m === 'Leilão de Fração') { add(realized, t, v); leil += v; cf.push([x.d, v]); }
    else if (m === 'Retirada') { add(realized, t, -(cost[t] || 0)); cost[t] = 0; add(q, t, -x.q); }
    else if (PROV.includes(m) || m === 'Amortização') {
      if (x.io !== 'Credito') continue;
      cf.push([x.d, v]); add(provAtivo, t, v); add(provAno, x.d.slice(0, 4), v);
      if (m === 'Amortização') { amort += v; prov += v; continue; }
      prov += v;
      const k = ym(x.d); provMes[k] = provMes[k] || { div: 0, jcp: 0, fii: 0 };
      if (m === 'Dividendo') { provMes[k].div += v; tot.div += v; }
      else if (m === 'Juros Sobre Capital Próprio') { provMes[k].jcp += v; tot.jcp += v; }
      else if (classe(t, fund) === 'Ação') { provMes[k].div += v; tot.rend += v; }
      else { provMes[k].fii += v; tot.rend += v; }
    }
  }

  // últimos 12 meses de proventos
  const l12 = {};
  for (const x of movs) {
    if ((PROV.includes(x.mov)) && x.io === 'Credito' && dias(x.d, ref) < 365 && x.d <= ref) add(l12, x.tk, x.v || 0);
  }

  const ativos = [];
  for (const t of Object.keys(q).sort()) {
    if (q[t] < 0.6) continue;
    const pr = precos[t];
    const px = pr?.px ?? (cost[t] / q[t]);
    if (!pr) avisos.push(`${t}: sem cotação; usando o preço médio.`);
    const f = fund[t] || {};
    const cls = classe(t, fund);
    ativos.push({
      t, nome: f.empresa || nomes[t] || t, qtd: q[t], cls, setor: f.setor || (cls === 'FII' ? 'FII' : cls === 'ETF' ? 'ETF' : 'Sem setor'),
      grupo: st.grupos?.[t] || f.empresa || t, px, pxData: pr?.data, variacao: pr?.variacao, custo: cost[t], pm: cost[t] / q[t],
      valor: q[t] * px, provHist: provAtivo[t] || 0, provL12: l12[t] || 0, realizado: realized[t] || 0, desde: primeira[t],
    });
  }
  const V0 = soma(ativos.map((a) => a.valor));
  for (const a of ativos) {
    a.peso = V0 ? a.valor / V0 : 0; a.valoriz = a.valor - a.custo; a.valorizPct = a.custo ? a.valor / a.custo - 1 : null;
    a.resultado = a.valoriz + a.provHist + a.realizado; a.dyL12 = a.valor ? a.provL12 / a.valor : 0;
  }
  const encerradas = Object.keys(realized).filter((t) => !ativos.find((a) => a.t === t) && Math.abs(realized[t]) > 0.005)
    .map((t) => ({ t, nome: nomes[t] || t, realizado: realized[t], proventos: provAtivo[t] || 0, saida: ultimaVenda[t] }));

  const capital = compras + subs - vendas - prov - leil;
  const custoAtual = soma(ativos.map((a) => a.custo));
  const naoReal = V0 - custoAtual, real = soma(Object.values(realized));
  const fluxos = [...cf, [ref, V0]];
  const TIR = V0 > 0 ? xirr(fluxos) : null;
  const l12tot = soma(Object.values(l12));
  return {
    ref, ativos, encerradas, V0, TIR, fluxos: cf, avisos,
    recon: { compras, subs, vendas, prov, leil, amort, capital, custoAtual, naoReal, real, ganho: V0 - capital, custoBonif, checagem: V0 - capital - (naoReal + real + prov + custoBonif), ...tot },
    provMes, provAno, provAtivo, l12, l12tot, dy: V0 ? l12tot / V0 : 0,
    inicio: movs.length ? movs[0].d : null, nMovs: movs.length, eventos, bonifs, movs,
  };
}

// Benchmark com os mesmos fluxos: cresce cada aporte/retirada pela taxa diária até a data de referência.
// taxas = [[dataISO, taxaDoDia]] em ordem (dias úteis, como a série 12 do Banco Central).
export function benchmarkFluxos(fluxos, ref, taxas) {
  if (!taxas?.length) return null;
  const idx = []; let acc = 1;
  for (const [d, r] of taxas) { idx.push([d, acc]); acc *= 1 + r; }
  const fim = acc;
  const indAntes = (d) => { // índice acumulado até o dia anterior a d
    let lo = 0, hi = idx.length - 1, ans = 1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (idx[m][0] < d) { ans = idx[m][1] * (1 + taxas[m][1]); lo = m + 1; } else hi = m - 1; }
    return ans;
  };
  const ultimo = taxas[taxas.length - 1][0];
  const fimRef = ref > ultimo ? fim : indAntes(ref);
  let V = 0;
  for (const [d, v] of fluxos) V += -v * fimRef / indAntes(d);
  return { final: V, tir: xirr([...fluxos, [ref, V]]), ate: ultimo };
}

// Taxas diárias a partir de retornos mensais (fallback quando a API do Banco Central não responde)
export function taxasDeMensal(mensal, inicio, ref) {
  const out = [];
  for (const [k, r] of Object.entries(mensal).sort()) {
    if (k < inicio.slice(0, 7) || k > ref.slice(0, 7)) continue;
    const [y, m] = k.split('-').map(Number);
    const nd = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const dr = Math.pow(1 + r, 1 / nd) - 1;
    for (let d = 1; d <= nd; d++) out.push([`${k}-${String(d).padStart(2, '0')}`, dr]);
  }
  return out;
}
