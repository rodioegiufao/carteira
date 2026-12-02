// Projeções (cenários determinísticos) e Monte Carlo (bootstrap em blocos dos retornos mensais reais).
import { rng, percentil, media } from './lib.js';

// V' = V(1+g) + d·reinv + aporte, mês a mês; g = retorno total − yield
export function projetar({ V0, ret, dy, aporte, anos = 10, reinv = 1, aumento = 0, pausa = null, anoIni }) {
  const rm = Math.pow(1 + ret, 1 / 12) - 1, dm = dy / 12, gm = rm - dm;
  let V = V0; const rows = []; let cumAp = 0, cumDiv = 0;
  for (let y = 1; y <= anos; y++) {
    let divy = 0, apy = 0; const Ay = aporte * Math.pow(1 + aumento, y - 1);
    for (let m = 0; m < 12; m++) {
      const mes = (y - 1) * 12 + m;
      const a = pausa && mes >= pausa[0] && mes < pausa[1] ? 0 : Ay;
      const d = V * dm; V = V * (1 + gm) + d * reinv + a; divy += d; apy += a;
    }
    cumAp += apy; cumDiv += divy;
    rows.push({ ano: anoIni + y, V, div: divy, mes: divy / 12, aporte: apy, cumAp, cumDiv });
  }
  return rows;
}

// meses até a renda mensal atingir a meta
export function mesesAteMeta({ V0, ret, dy, aporte, meta, reinv = 1, inflReal = null, max = 600 }) {
  const rm = Math.pow(1 + ret, 1 / 12) - 1, dm = dy / 12, gm = rm - dm; let V = V0;
  for (let m = 1; m <= max; m++) {
    const d = V * dm; V = V * (1 + gm) + d * reinv + aporte;
    const alvo = meta * (inflReal ? Math.pow(1 + inflReal, m / 12) : 1);
    if (d >= alvo) return m;
  }
  return null;
}

export function monteCarlo({ base, V0, alvo, aporte, dy, anos = 10, N = 10000, bloco = 6, infl = 0.045, anoIni, seed = 42 }) {
  const M = anos * 12, rand = rng(seed);
  // desloca a série para que o retorno médio geométrico seja o alvo (ex.: a TIR)
  let lo = -0.05, hi = 0.05, c = 0;
  const lg = Math.log1p(alvo) / 12;
  for (let i = 0; i < 80; i++) { c = (lo + hi) / 2; if (media(base.map((r) => Math.log1p(r + c))) < lg) lo = c; else hi = c; }
  const r0 = base.map((r) => r + c), L = r0.length;
  const Vy = Array.from({ length: anos }, () => new Float64Array(N));
  const Ry = Array.from({ length: anos }, () => new Float64Array(N));
  const mdd = new Float64Array(N); const anual = new Float64Array(N);
  for (let n = 0; n < N; n++) {
    let V = V0, peak = V0, dd = 0, prod = 1, dsum = 0, s = 0, k = bloco;
    for (let m = 0; m < M; m++) {
      if (k >= bloco) { s = Math.floor(rand() * L); k = 0; }
      const r = r0[(s + k) % L]; k++;
      dsum += V * dy / 12;
      V = V * (1 + r) + aporte; prod *= 1 + r;
      if (V > peak) peak = V; const x = V / peak - 1; if (x < dd) dd = x;
      if (m % 12 === 11) { const y = (m - 11) / 12; Vy[y][n] = V; Ry[y][n] = dsum / 12; dsum = 0; }
    }
    mdd[n] = dd; anual[n] = Math.pow(prod, 1 / anos) - 1;
  }
  const P = [10, 25, 50, 75, 90];
  const ord = (a) => Float64Array.from(a).sort();
  const anosL = Array.from({ length: anos }, (_, i) => anoIni + i + 1);
  const defl = anosL.map((y) => Math.pow(1 + infl, y - anoIni));
  const Vp = {}, Vrp = {}, Rp = {};
  for (const p of P) { Vp[p] = []; Vrp[p] = []; Rp[p] = []; }
  for (let y = 0; y < anos; y++) {
    const sv = ord(Vy[y]), sr = ord(Ry[y]);
    for (const p of P) { Vp[p].push(percentil(sv, p)); Vrp[p].push(percentil(sv, p) / defl[y]); Rp[p].push(percentil(sr, p)); }
  }
  const metas = {};
  for (const meta of [1000, 2000, 3000, 5000]) metas[meta] = Ry.map((a, y) => a.filter((v) => v / defl[y] >= meta).length / N);
  const aportado = V0 + aporte * M;
  return {
    anos: anosL, Vp, Vrp, Rp, metas, aportado,
    pAbaixoAportado: Vy[anos - 1].filter((v) => v < aportado).length / N,
    mdd: Object.fromEntries(P.map((p) => [p, percentil(ord(mdd), p)])),
    anual: Object.fromEntries(P.map((p) => [p, percentil(ord(anual), p)])),
  };
}
