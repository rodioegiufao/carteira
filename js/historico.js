// Séries mensais (fixas + as que o site monta com as cotações diárias) e evolução do patrimônio mês a mês.
import { ym, addMonths, soma, dias } from './lib.js';
import { PROV } from './engine.js';

const fimMes = (k) => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };

// Fechamento de cada mês (último preço disponível no mês) a partir do histórico diário {iso: preço}
function fechamentos(h) {
  const out = {};
  for (const d of Object.keys(h || {}).sort()) out[ym(d)] = { d, px: h[d] };
  return out;
}

// Proventos por ação (em ações de hoje) pagos em cada mês, para somar ao retorno de preço
function proventosPorAcao(C) {
  const out = {};
  for (const x of C.movs) {
    if (!(PROV.includes(x.mov) || x.mov === 'Amortização') || x.io !== 'Credito' || !x.q) continue;
    const bruto = x.mov === 'Juros Sobre Capital Próprio' ? x.v / 0.85 : x.v;
    const f = fatorDepois(C.eventos[x.tk], x.d);
    const k = ym(x.d);
    out[x.tk] = out[x.tk] || {};
    out[x.tk][k] = (out[x.tk][k] || 0) + bruto / x.q / f;
  }
  return out;
}
// produto dos fatores de desdobro/bonificação/grupamento ocorridos depois da data d
export function fatorDepois(ev, d) { let f = 1; for (const e of ev || []) if (e.d > d) f *= e.k; return f; }

// Junta a série fixa (data/mensal.json) com retornos montados das cotações diárias guardadas.
// Devolve { series: {t: {mes: r}}, ate: {t: último mês completo}, ultimoCompleto }
export function montarSeries(MENSAL, histPx, C, ref) {
  const series = {}; const ate = {};
  for (const [t, s] of Object.entries(MENSAL.series)) series[t] = { ...s };
  const D = C ? proventosPorAcao(C) : {};
  const mesRef = ym(ref);
  const alias = { '^BVSP': 'IBOV', 'BOVA11': 'IBOV_ETF', 'XFIX11': 'IFIX' };
  for (const [tk, h] of Object.entries(histPx || {})) {
    const t = alias[tk] || tk;
    const f = fechamentos(h);
    const ks = Object.keys(f).sort();
    series[t] = series[t] || {};
    for (let i = 1; i < ks.length; i++) {
      const k = ks[i], kp = ks[i - 1];
      if (k >= mesRef || addMonths(kp, 1) !== k) continue; // só meses completos e consecutivos
      if (series[t][k] != null && MENSAL.series[t]?.[k] != null) continue; // a série fixa tem prioridade
      // o fechamento anterior precisa ser do fim do mês (até 5 dias antes)
      if (dias(f[kp].d, fimMes(kp)) > 5 || dias(f[k].d, fimMes(k)) > 5) continue;
      series[t][k] = (f[k].px + (D[t]?.[k] || 0)) / f[kp].px - 1;
    }
  }
  if (series.IBOV_ETF) { for (const [k, r] of Object.entries(series.IBOV_ETF)) if (series.IBOV[k] == null) series.IBOV[k] = r; delete series.IBOV_ETF; }
  for (const [t, s] of Object.entries(series)) { const ks = Object.keys(s).sort(); ate[t] = ks[ks.length - 1]; }
  const ultimoCompleto = addMonths(mesRef, -1);
  return { series, ate, ultimoCompleto };
}

// Patrimônio no fim de cada mês, aportes, proventos e rentabilidade por cota (Dietz modificado).
export function evolucao(C, SER, histPx, ref) {
  if (!C.movs.length) return null;
  const S = SER.series;
  const D = proventosPorAcao(C);
  const ini = ym(C.inicio), fim = ym(ref);
  const meses = []; for (let k = ini; k <= fim; k = addMonths(k, 1)) meses.push(k);
  const atual = Object.fromEntries(C.ativos.map((a) => [a.t, a]));
  const tks = [...new Set(C.movs.filter((x) => ['Transferência - Liquidação', '_Subscrição', '_Entrada'].includes(x.mov)).map((x) => x.tk))];

  // quantidade (em unidades de hoje) no fim de cada mês
  const qFim = {}; const q = {};
  let j = 0; const mv = C.movs;
  const F = Array(meses.length).fill(0), I = Array(meses.length).fill(0);
  meses.forEach((k, i) => {
    while (j < mv.length && ym(mv[j].d) <= k) {
      const x = mv[j++]; const t = x.tk, m = x.mov;
      if (m === 'Transferência - Liquidação') {
        if (x.io === 'Credito') { q[t] = (q[t] || 0) + x.q; F[i] += x.v; } else { q[t] = Math.max(0, (q[t] || 0) - x.q); F[i] -= x.v; }
      } else if (m === '_Subscrição') { q[t] = (q[t] || 0) + x.q; F[i] += x.v; }
      else if (m === '_Entrada' || m === 'Bonificação em Ativos' || m === 'Desdobro' || m === 'Cisão') q[t] = (q[t] || 0) + x.q;
      else if (m === 'Fração em Ativos') q[t] = (q[t] || 0) - x.q;
      else if (m === 'Grupamento') q[t] = x.q;
      else if (m === 'Retirada') q[t] = Math.max(0, (q[t] || 0) - x.q);
      else if ((PROV.includes(m) || m === 'Amortização' || m === 'Leilão de Fração') && x.io === 'Credito') I[i] += x.v || 0;
    }
    const fe = fimMes(k);
    for (const t of tks) { (qFim[t] = qFim[t] || [])[i] = (q[t] || 0) * fatorDepois(C.eventos[t], fe); }
  });

  // preço (em unidades de hoje) no fim de cada mês
  const fontePx = {};
  const P = {};
  for (const t of tks) {
    const held = qFim[t].some((x) => x > 0.01);
    if (!held) continue;
    const px = Array(meses.length).fill(null);
    const s = S[t];
    if (atual[t] && s) {
      // de trás para frente a partir da cotação de hoje: P(k−1) = (P(k) + proventos)/(1 + r)
      px[meses.length - 1] = atual[t].px;
      // retorno do mês corrente (parcial): cotação de hoje contra o fechamento do mês anterior, se houver
      const hp = histPx?.[t] ? fechamentos(histPx[t]) : {};
      for (let i = meses.length - 1; i > 0; i--) {
        const k = meses[i];
        let r = s[k];
        if (i === meses.length - 1) {
          const ant = hp[meses[i - 1]];
          r = ant ? (atual[t].px + (D[t]?.[k] || 0)) / ant.px - 1 : (r ?? 0);
        }
        if (r == null) break;
        px[i - 1] = (px[i] + (D[t]?.[k] || 0)) / (1 + r);
      }
      fontePx[t] = 'série mensal';
    }
    // meses sem série: interpola os preços das negociações (e a cotação de hoje)
    if (px.some((v, i) => v == null && qFim[t][i] > 0.01)) {
      const pts = C.movs.filter((x) => x.tk === t && x.mov === 'Transferência - Liquidação' && x.q && x.v).map((x) => [x.d, x.v / x.q / fatorDepois(C.eventos[t], x.d)]);
      if (atual[t]) pts.push([ref, atual[t].px]);
      pts.sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const interp = (d) => {
        if (!pts.length) return 0;
        if (d <= pts[0][0]) return pts[0][1];
        for (let n = 1; n < pts.length; n++) if (d <= pts[n][0]) {
          const [d0, p0] = pts[n - 1], [d1, p1] = pts[n]; const w = dias(d0, d) / Math.max(dias(d0, d1), 1); return p0 + (p1 - p0) * w;
        }
        return pts[pts.length - 1][1];
      };
      meses.forEach((k, i) => { if (px[i] == null) px[i] = interp(i === meses.length - 1 ? ref : fimMes(k)); });
      fontePx[t] = fontePx[t] ? 'série mensal + negociações' : 'negociações (interpolado)';
    }
    P[t] = px;
  }
  const V = meses.map((_, i) => soma(Object.keys(P).map((t) => (qFim[t][i] || 0) * (P[t][i] || 0))));
  // Dietz modificado: fluxos no meio do mês
  const r = meses.map((_, i) => {
    const Vp = i ? V[i - 1] : 0; const den = Vp + 0.5 * F[i];
    return den > 0 ? (V[i] - Vp - F[i] + I[i]) / den : 0;
  });
  let acc = 1; const idx = r.map((x) => (acc *= 1 + x));
  let cf = 0, ci = 0; const aplicado = F.map((f) => (cf += f)); const proventos = I.map((x) => (ci += x));
  return { meses, V, F, I, r, idx, aplicado, proventos, fontePx, diasUltimo: Number(ref.slice(8, 10)) };
}

// Índice acumulado de um benchmark nos mesmos meses (r mensal; mês corrente parcial pode faltar)
export function indiceBench(meses, serie, parcial = {}) {
  let acc = 1; let ok = true;
  return meses.map((k, i) => {
    const r = serie?.[k] ?? parcial[k];
    if (r == null) { if (i === meses.length - 1) return null; ok = false; return null; }
    acc *= 1 + r; return ok ? acc : null;
  });
}

// CDI mensal a partir das taxas diárias do Banco Central
export function cdiMensal(taxas) {
  const out = {};
  for (const [d, r] of taxas || []) { const k = ym(d); out[k] = (1 + (out[k] || 0)) * (1 + r) - 1; }
  return out;
}

// Índices acumulados da carteira e dos benchmarks nos mesmos meses, retorno por ano e meses efetivos.
export function compararBench({ EVO, C, SER, CDI, IPCA, HP, MENSAL }) {
  const M = EVO.meses, n = M.length;
  const ini = C.inicio, diasIni = Number(ini.slice(8, 10));
  const fracIni = (k) => { const [y, m] = k.split('-').map(Number); const nd = new Date(Date.UTC(y, m, 0)).getUTCDate(); return (nd - diasIni + 1) / nd; };
  const ajusta = (serie) => { if (!serie) return null; const o = { ...serie }; if (o[M[0]] != null) o[M[0]] = Math.pow(1 + o[M[0]], fracIni(M[0])) - 1; return o; };
  const parcial = (tk) => {
    const h = HP?.[tk]; if (!h) return {};
    const ds = Object.keys(h).sort(); const ant = ds.filter((d) => d.slice(0, 7) < M[n - 1]).pop(); const ult = ds.filter((d) => d.slice(0, 7) === M[n - 1]).pop();
    return ant && ult ? { [M[n - 1]]: h[ult] / h[ant] - 1 } : {};
  };
  const cdiM = CDI?.taxas ? cdiMensal(CDI.taxas.filter(([d]) => d >= ini)) : ajusta(MENSAL.series.CDI);
  const B = {
    'Sua carteira': EVO.idx,
    CDI: indiceBench(M, cdiM),
    Ibovespa: indiceBench(M, ajusta(SER.series.IBOV), { ...parcial('^BVSP'), ...(HP?.['^BVSP'] ? {} : parcial('BOVA11')) }),
    IFIX: indiceBench(M, ajusta(SER.series.IFIX), parcial('XFIX11')),
    IPCA: IPCA ? indiceBench(M, ajusta(IPCA.mensal)) : null,
  };
  const anos = [...new Set(M.map((k) => k.slice(0, 4)))];
  const retAno = (idx, y) => {
    if (!idx) return null;
    const is = M.map((k, i) => [k, i]).filter(([k]) => k.slice(0, 4) === y).map(([, i]) => i);
    const fi = is.filter((i) => idx[i] != null).pop(); const f = fi != null ? idx[fi] : null, a0 = is[0] > 0 ? idx[is[0] - 1] : 1;
    return f != null && a0 != null ? f / a0 - 1 : null;
  };
  const ultimo = (a) => { if (!a) return null; for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return [a[i], i]; return null; };
  const nMeses = n - 1 + fracIni(M[0]) + (EVO.diasUltimo / 30.4) - 1;
  const anual = (v) => (v != null ? Math.pow(v, 12 / nMeses) - 1 : null);
  return { B, anos, retAno, ultimo, anual, nMeses };
}
