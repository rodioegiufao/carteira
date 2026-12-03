// Indicadores derivados (concentração, quedas, volatilidade) e diagnóstico automático em regras simples.
import { soma, desvio, pct, brl, mesBR, dias, hojeISO } from './lib.js';
import { ehFinanceiro } from './engine.js';
import { ondeAportar } from './onde.js';

export function concentracao(C) {
  const A = [...C.ativos].sort((a, b) => b.valor - a.valor);
  const hhi = soma(A.map((a) => a.peso ** 2));
  const agrupa = (f) => { const o = {}; for (const a of A) o[f(a)] = (o[f(a)] || 0) + a.peso; return Object.entries(o).sort((x, y) => y[1] - x[1]); };
  return {
    top1: A[0], top5: soma(A.slice(0, 5).map((a) => a.peso)), hhi, efetivo: hhi ? 1 / hhi : 0,
    setores: agrupa((a) => a.setor), grupos: agrupa((a) => a.grupo), classes: agrupa((a) => a.cls),
    fin: soma(A.filter((a) => ehFinanceiro(a.setor)).map((a) => a.peso)),
  };
}

// queda a partir do pico numa série de índice (base 1)
export function quedas(idx) {
  let pico = idx[0] ?? 1, max = 0, iMax = 0, atual = 0;
  idx.forEach((v, i) => { if (v > pico) pico = v; const d = v / pico - 1; if (d < max) { max = d; iMax = i; } atual = d; });
  return { max, iMax, atual };
}

export function volAnual(rets) { const s = desvio(rets.filter((x) => x != null)); return s == null ? null : s * Math.sqrt(12); }

// Diagnóstico: lista de { nivel: 'alerta'|'atencao'|'ok', area, titulo, texto }
export function diagnostico({ ST, C, RISCO, EVO, SER, CDI, bench }) {
  const D = [];
  const add = (nivel, area, titulo, texto) => D.push({ nivel, area, titulo, texto });
  if (!C?.ativos?.length) return D;
  const K = concentracao(C);

  // concentração
  if (K.top1.peso > 0.2) add('atencao', 'Concentração', `${K.top1.t} pesa ${pct(K.top1.peso, 0)}`, `A maior posição passa de 20% do patrimônio. Uma queda forte nela pesa na carteira inteira.`);
  if (K.top5 > 0.6) add('atencao', 'Concentração', `5 maiores = ${pct(K.top5, 0)}`, `A carteira se comporta como uma de ${Math.round(K.efetivo)} ativos iguais (índice HHI ${K.hhi.toFixed(3).replace('.', ',')}).`);
  if (K.fin > 0.5) add(K.fin > 0.7 ? 'alerta' : 'atencao', 'Concentração', `Setor financeiro: ${pct(K.fin, 0)}`, `Bancos, seguradoras e serviços financeiros reagem juntos a juros, crédito e regulação.`);
  const g = K.grupos[0];
  if (g && g[1] > 0.25) add('atencao', 'Concentração', `Grupo ${g[0]}: ${pct(g[1], 0)}`, `Ativos do mesmo grupo econômico dependem do mesmo controlador e do mesmo resultado.`);

  // renda
  const l12 = Object.entries(C.l12).sort((a, b) => b[1] - a[1]);
  if (l12.length && C.l12tot > 0 && l12[0][1] / C.l12tot > 0.4) add('atencao', 'Renda', `${l12[0][0]} pagou ${pct(l12[0][1] / C.l12tot, 0)} dos proventos`, `A renda dos últimos 12 meses depende muito de uma única empresa.`);
  const ks = Object.keys(C.provMes).sort().slice(-12);
  const vals = ks.map((k) => { const p = C.provMes[k]; return p.div + p.jcp + p.fii; });
  if (vals.length >= 12) { const mx = Math.max(...vals), md = soma(vals) / 12; if (mx > 3 * md) add('ok', 'Renda', 'Renda concentrada em poucos meses', `O melhor mês (${brl(mx)}) foi mais de 3× a média mensal (${brl(md)}). Normal para quem tem ações que pagam 1–2 vezes por ano; vale guardar parte para os meses fracos.`); }

  // desempenho
  if (bench?.tir != null && C.TIR != null) {
    const dif = C.TIR - bench.tir;
    add(dif >= 0 ? 'ok' : dif > -0.02 ? 'atencao' : 'alerta', 'Desempenho', `TIR ${pct(C.TIR, 1)} vs CDI ${pct(bench.tir, 1)}`, dif >= 0 ? 'A carteira rende mais que o CDI aplicado nas mesmas datas, antes do IR.' : `A carteira está ${pct(-dif, 1)} ao ano abaixo do CDI nas mesmas datas, antes do IR. Depois do IR a diferença diminui, porque dividendos são isentos e o CDI paga até 22,5%.`);
  }
  if (EVO) {
    const q = quedas(EVO.idx);
    if (q.atual < -0.1) add('atencao', 'Risco', `Carteira ${pct(q.atual, 1)} abaixo do pico`, `A maior queda já registrada foi ${pct(q.max, 1)} (${mesBR(EVO.meses[q.iMax])}).`);
  }
  if (RISCO) {
    const ibov = volAnual((RISCO.meses || []).map((k) => SER?.series?.IBOV?.[k]));
    if (ibov && RISCO.volCarteira > ibov * 1.1) add('atencao', 'Risco', `Volatilidade ${pct(RISCO.volCarteira, 1)} (Ibovespa ${pct(ibov, 1)})`, 'A carteira oscila mais que o índice.');
    const maior = Object.entries(RISCO.contrib).sort((a, b) => b[1] - a[1])[0];
    if (maior && maior[1] > 0.3) add('atencao', 'Risco', `${maior[0]} responde por ${pct(maior[1], 0)} do risco`, 'Contribuição ao risco = peso × quanto o ativo balança junto com a carteira.');
  }

  // ativos
  for (const a of C.ativos) {
    if (a.valorizPct != null && a.valorizPct < -0.2 && a.peso > 0.02) add('atencao', 'Ativos', `${a.t}: ${pct(a.valorizPct, 0)} sobre o preço médio`, `Somando proventos, o resultado da posição é ${brl(a.resultado)}. Vale rever se a tese ainda vale.`);
  }
  const O = ondeAportar(C.ativos, ST.fundamentos || {}, RISCO?.beta || {}, 1000);
  const caras = O.rows.filter((r) => r.mz != null && r.mz < -0.15).map((r) => r.t);
  if (caras.length) add('ok', 'Preço', `Acima do teto de Bazin: ${caras.join(', ')}`, 'Mais de 15% acima do preço-teto. A regra de aporte não compra essas agora.');
  const el = O.rows.filter((r) => r.elig).map((r) => r.t);
  add(el.length ? 'ok' : 'atencao', 'Preço', el.length ? `Com margem de segurança: ${el.join(', ')}` : 'Nenhuma ação passa na regra de aporte', el.length ? 'Passam nos critérios do capítulo 16 (aba Onde aportar).' : 'Nenhuma ação tem desconto suficiente; o aporte pode esperar no CDI ou ir para FIIs.');

  // dados
  const semF = C.ativos.filter((a) => a.cls === 'Ação' && !ST.fundamentos?.[a.t]?.lpa).map((a) => a.t);
  if (semF.length) add('atencao', 'Dados', `Sem fundamentos: ${semF.join(', ')}`, 'Preencha LPA, VPA e preços-teto em Dados › Fundamentos para entrarem na regra de aporte.');
  const ultMov = C.movs.filter((x) => !x.ajuste && x.origem !== 'manual').map((x) => x.d).sort().pop();
  if (ultMov && dias(ultMov, hojeISO()) > 40) add('atencao', 'Dados', `Último extrato da B3: ${ultMov.split('-').reverse().join('/')}`, 'Importe o extrato de movimentação mais recente em Dados.');
  const bk = ST.config?.ultimo_backup;
  if (!bk || dias(bk, hojeISO()) > 30) add('atencao', 'Dados', bk ? `Último backup: ${bk.split('-').reverse().join('/')}` : 'Nenhum backup exportado', 'Os dados ficam só neste navegador. Exporte um backup em Dados.');
  const ordem = { alerta: 0, atencao: 1, ok: 2 };
  return D.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
}
