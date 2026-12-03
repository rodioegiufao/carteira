// Risco (covariância dos retornos mensais) e regra de aporte do capítulo 16.
import { media, soma } from './lib.js';

// Retornos mensais da carteira com os pesos de hoje, e β de cada ativo em relação à carteira.
export function risco(ativos, mensal, ate) {
  const comSerie = ativos.filter((a) => mensal[a.t] && Object.keys(mensal[a.t]).length >= 12);
  const meses = [...new Set(comSerie.flatMap((a) => Object.keys(mensal[a.t])))].filter((k) => k >= '2021-04' && k <= ate).sort();
  const T = comSerie.map((a) => a.t);
  const ret = T.map((t) => meses.map((k) => mensal[t][k] ?? null));
  const n = T.length;
  // covariância par a par com os meses disponíveis
  const cov = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
    const pares = meses.map((_, m) => [ret[i][m], ret[j][m]]).filter(([a, b]) => a != null && b != null);
    const mi = media(pares.map((p) => p[0])), mj = media(pares.map((p) => p[1]));
    const c = pares.length > 2 ? soma(pares.map(([a, b]) => (a - mi) * (b - mj))) / (pares.length - 1) : 0;
    cov[i][j] = cov[j][i] = c;
  }
  const vt = soma(comSerie.map((a) => a.valor));
  const w = comSerie.map((a) => a.valor / vt);
  const Cw = cov.map((row) => soma(row.map((c, j) => c * w[j])));
  const sp2 = soma(w.map((x, i) => x * Cw[i]));
  const beta = Object.fromEntries(T.map((t, i) => [t, Cw[i] / sp2]));
  const contrib = Object.fromEntries(T.map((t, i) => [t, w[i] * Cw[i] / sp2]));
  const vol = Object.fromEntries(T.map((t, i) => [t, Math.sqrt(cov[i][i] * 12)]));
  // série da carteira (pesos de hoje, renormalizados nos meses com dado)
  const port = meses.map((_, m) => {
    let s = 0, ws = 0;
    T.forEach((t, i) => { if (ret[i][m] != null) { s += w[i] * ret[i][m]; ws += w[i]; } });
    return ws > 0 ? s / ws : null;
  }).filter((x) => x != null);
  return { T, cov, w, beta, contrib, vol, volCarteira: Math.sqrt(sp2 * 12), port, meses, cobertura: vt / soma(ativos.map((a) => a.valor)) };
}

// Regra de aporte: 4 sinais de preço (margem Dados, margem Bazin, margem Graham, desconto do P/L), média ÷ β.
export function ondeAportar(ativos, fund, beta, valor) {
  const rows = [];
  for (const a of ativos) {
    const f = fund[a.t];
    if (a.cls !== 'Ação' || !f || !f.lpa) continue;
    const px = a.px, lpa = +f.lpa, vpa = +f.vpa || null, plm = +f.plm || null;
    const graham = lpa > 0 && vpa > 0 ? Math.sqrt(22.5 * lpa * vpa) : null;
    const md = f.teto_dados ? 1 - px / f.teto_dados : null;
    const mz = f.teto_bazin ? 1 - px / f.teto_bazin : null;
    const mg = graham ? 1 - px / graham : null;
    const pl = lpa > 0 ? px / lpa : null;
    const dev = pl && plm ? pl / plm - 1 : null;
    const dpl = dev == null ? null : -dev;
    const sig = [md, mz, mg, dpl].filter((s) => s != null);
    const pos = sig.filter((s) => s > 0).length;
    const val = sig.length ? media(sig) : null;
    const b = beta[a.t] ?? 1;
    const elig = md > 0 && mz > 0 && pos >= 3 && val > 0;
    rows.push({ t: a.t, px, teto_dados: f.teto_dados, teto_bazin: f.teto_bazin, graham, md, mz, mg, pl, plm, dev, dpl, pos, val, beta: b, elig,
      score: elig ? val / Math.max(b, 0.2) : 0, dpa: +f.dpa || 0 });
  }
  rows.sort((a, b) => b.score - a.score || (b.val ?? -9) - (a.val ?? -9));
  const el = rows.filter((r) => r.elig);
  const S = soma(el.map((r) => r.score));
  for (const r of rows) r.peso = r.elig ? r.score / S : 0;
  const alloc = {}; let left = valor;
  for (const r of el) { alloc[r.t] = Math.floor(valor * r.peso / r.px); left -= alloc[r.t] * r.px; }
  for (const r of el) while (left >= r.px) { alloc[r.t]++; left -= r.px; }
  const renda = soma(el.map((r) => (alloc[r.t] || 0) * r.dpa));
  return { rows, alloc, left, renda };
}
