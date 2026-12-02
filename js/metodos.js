// Os 14 métodos de seleção do Anexo B, aplicados só às suas ações.
// Simulação 2017–2026: R$ 2 mil/mês (R$ 24 mil/ano), cada método escolhe as K melhores do ano anterior, sem vendas.
import { media, desvio, soma } from './lib.js';

export const METODOS = ['Graham', 'Bazin', 'Graham + Bazin', 'Fórmula Mágica', 'Menor P/L', 'Menor P/VP', 'Maiores dividendos',
  'Momentum (12 meses)', 'Baixa volatilidade', 'Qualidade (ROE alto)', 'Peter Lynch (PEG)', 'John Neff', 'Luiz Barsi', 'Valor + Momentum'];

export const REGRAS = {
  'Graham': 'Desconto sobre o preço justo de Graham, √(22,5 × LPA × VPA). Compra as de maior desconto.',
  'Bazin': 'Preço-teto = média dos proventos de 3 anos ÷ 6%. Compra as de maior margem.',
  'Graham + Bazin': 'Precisa de desconto nos dois; ordena pela média dos dois descontos.',
  'Fórmula Mágica': 'Greenblatt: soma das posições no ranking de P/L (barato) e de ROIC/ROE (qualidade).',
  'Menor P/L': 'Ações com o menor preço/lucro.',
  'Menor P/VP': 'Ações com o menor preço/valor patrimonial.',
  'Maiores dividendos': 'Maior dividend yield do ano.',
  'Momentum (12 meses)': 'As que mais subiram no último ano.',
  'Baixa volatilidade': 'Menor oscilação dos retornos anuais (3 anos).',
  'Qualidade (ROE alto)': 'Maior ROIC (ou ROE quando não há ROIC).',
  'Peter Lynch (PEG)': 'P/L ÷ crescimento do lucro; só PEG < 1.',
  'John Neff': '(crescimento do lucro, limitado a 30%, + dividend yield) ÷ P/L.',
  'Luiz Barsi': 'Setores perenes (bancos, seguros, energia, saneamento, telecom) com yield médio de 3 anos ≥ 6%.',
  'Valor + Momentum': 'Soma das posições no ranking de P/VP e no de alta do último ano.',
};

export function prepararHistorico(H, universo, precosHoje) {
  const S = {};
  for (const t of universo) {
    const h = H.ativos[t]; if (!h) continue;
    const F = {}, D = {}, R = {};
    for (const [y, v] of Object.entries(h.F)) F[+y] = v;
    for (const [y, v] of Object.entries(h.D)) D[+y] = v;
    for (const [y, v] of Object.entries(h.R)) R[+y] = v;
    const N = {}; N[2025] = (h.px + (D[2026] || 0)) / (1 + R[2026]);
    for (let y = 2025; y > 2014; y--) if (R[y] != null && y - 1 >= 2014) N[y - 1] = (N[y] + (D[y] || 0)) / (1 + R[y]);
    S[t] = { F, D, R, N, pxHoje: precosHoje[t] ?? h.px };
  }
  const CDI = {}, IBOV = {};
  for (const [y, v] of Object.entries(H.CDI)) CDI[+y] = v;
  for (const [y, v] of Object.entries(H.IBOV)) IBOV[+y] = v;
  return { S, CDI, IBOV, PERENE: new Set(H.perene) };
}

function ind(S, t, y, lag = 0) {
  const s = S[t], Fy = s.F[y - lag], N = s.N[y];
  if (!Fy || N == null || Fy.lpa == null || Fy.vpa == null || Fy.vpa <= 0 || Fy.lpa === 0) return null;
  const pl = Fy.lpa > 0 ? N / Fy.lpa : null, pvp = N / Fy.vpa;
  const ds = [y - 2, y - 1, y].map((yy) => s.D[yy]).filter((x) => x != null);
  const dy = (s.D[y] || 0) / N, dy3 = ds.length ? media(ds) / N : dy;
  const q = Fy.roic != null && Fy.roic > 0 ? Fy.roic : Fy.roe;
  return { pl, pvp, dy, dy3, q, lpa: Fy.lpa };
}
function growth(S, t, y) {
  const F = S[t].F;
  for (const n of [3, 2]) {
    const a = F[y - n], b = F[y];
    if (a && b && a.lpa > 0 && b.lpa > 0) return Math.pow(b.lpa / a.lpa, 1 / n) - 1;
  }
  return null;
}
const ordena = (c, asc) => Object.keys(c).sort((a, b) => asc ? c[a] - c[b] : c[b] - c[a]);
const rankSoma = (el, k1, k2) => { const a = [...el].sort(k1), b = [...el].sort(k2); return Object.fromEntries(el.map((t) => [t, a.indexOf(t) + b.indexOf(t)])); };

export function pick(D, method, y, lag = 0) {
  const { S, PERENE } = D;
  const rows = {};
  for (const t of Object.keys(S)) { const r = ind(S, t, y, lag); if (r && S[t].R[y + 1] != null) rows[t] = r; }
  const E = Object.entries(rows);
  let c = {}, asc = false;
  switch (method) {
    case 'Graham': for (const [t, r] of E) if (r.pl) { const g = 1 - Math.sqrt(r.pl * r.pvp / 22.5); if (g > 0) c[t] = g; } break;
    case 'Bazin': for (const [t, r] of E) if (r.pl && r.dy3 > 0) { const b = 1 - 0.06 / r.dy3; if (b >= 0) c[t] = b; } break;
    case 'Graham + Bazin': for (const [t, r] of E) {
      if (!r.pl || r.dy3 <= 0) continue;
      const g = 1 - Math.sqrt(r.pl * r.pvp / 22.5), b = 1 - 0.06 / r.dy3; if (g > 0 && b > 0) c[t] = (g + b) / 2;
    } break;
    case 'Fórmula Mágica': { const el = E.filter(([, r]) => r.pl && r.q != null).map(([t]) => t);
      c = rankSoma(el, (a, b) => rows[a].pl - rows[b].pl, (a, b) => rows[b].q - rows[a].q); asc = true; break; }
    case 'Menor P/L': for (const [t, r] of E) if (r.pl) c[t] = r.pl; asc = true; break;
    case 'Menor P/VP': for (const [t, r] of E) if (r.pl) c[t] = r.pvp; asc = true; break;
    case 'Maiores dividendos': for (const [t, r] of E) if (r.pl) c[t] = r.dy; break;
    case 'Momentum (12 meses)': for (const [t] of E) if (S[t].R[y] != null) c[t] = S[t].R[y]; break;
    case 'Baixa volatilidade': for (const [t] of E) {
      const rr = [y - 2, y - 1, y].map((yy) => S[t].R[yy]).filter((x) => x != null); if (rr.length >= 2) c[t] = desvio(rr);
    } asc = true; break;
    case 'Qualidade (ROE alto)': for (const [t, r] of E) if (r.pl && r.q != null) c[t] = r.q; break;
    case 'Peter Lynch (PEG)': for (const [t, r] of E) { const g = growth(S, t, y - lag); if (r.pl && g > 0) { const v = r.pl / (g * 100); if (v < 1) c[t] = v; } } asc = true; break;
    case 'John Neff': for (const [t, r] of E) { const g = growth(S, t, y - lag); if (r.pl && g != null && g > 0) c[t] = (Math.min(g, 0.3) * 100 + r.dy * 100) / r.pl; } break;
    case 'Luiz Barsi': for (const [t, r] of E) if (PERENE.has(t) && r.pl && r.dy3 >= 0.06) c[t] = r.dy3; break;
    case 'Valor + Momentum': { const el = E.filter(([t, r]) => r.pl && S[t].R[y] != null).map(([t]) => t);
      c = rankSoma(el, (a, b) => rows[a].pvp - rows[b].pvp, (a, b) => S[b].R[y] - S[a].R[y]); asc = true; break; }
    default: return [];
  }
  return ordena(c, asc).slice(0, 15);
}

const ANOS = Array.from({ length: 10 }, (_, i) => 2017 + i);
const aporteAno = (y) => (y < 2026 ? 24000 : 22000);
function tirSim(fl, V) {
  let lo = -0.5, hi = 1, r = 0;
  for (let i = 0; i < 200; i++) {
    r = (lo + hi) / 2;
    const fv = soma(fl.map(([y, a]) => a * Math.pow(1 + r, 2026 - y - 0.5 + 11 / 12)));
    if (fv > V) hi = r; else lo = r;
  }
  return r;
}

export function simular(D, method, K = 5) {
  const { S, CDI } = D;
  const pos = {}; let cdi = 0; const fl = []; const picks = [];
  for (const y of ANOS) {
    const A = aporteAno(y);
    let p;
    if (method === 'Igual em todas') p = Object.keys(S).filter((t) => ind(S, t, y - 1) && S[t].R[y] != null);
    else if (method === 'CDI') p = [];
    else p = pick(D, method, y - 1).slice(0, K);
    for (const t of Object.keys(pos)) pos[t] *= 1 + S[t].R[y];
    cdi *= 1 + CDI[y];
    if (p.length) for (const t of p) pos[t] = (pos[t] || 0) + A / p.length * Math.pow(1 + S[t].R[y], 0.5);
    else cdi += A * Math.pow(1 + CDI[y], 0.5);
    fl.push([y, A]); picks.push(p);
  }
  const V = soma(Object.values(pos)) + cdi;
  return { V, pos, cdi, picks, aportado: soma(fl.map((f) => f[1])), tir: tirSim(fl, V) };
}

export function simularTodos(D, K = 5) {
  const res = {};
  for (const m of [...METODOS, 'Igual em todas', 'CDI']) res[m] = simular(D, m, K);
  let V = 0; const fl = [];
  for (const y of ANOS) { const A = aporteAno(y); V = V * (1 + D.IBOV[y]) + A * Math.pow(1 + D.IBOV[y], 0.5); fl.push([y, A]); }
  res['Ibovespa'] = { V, aportado: soma(fl.map((f) => f[1])), tir: tirSim(fl, V) };
  return res;
}

// Escolhas de hoje: dados do último ano fechado (2025), cotação de hoje e alta de 2026 como momentum.
export function escolhasHoje(D, K = 5) {
  const S = D.S;
  for (const t of Object.keys(S)) { S[t].N[2026] = S[t].pxHoje; S[t].R[2027] = 0; }
  const out = {};
  for (const m of METODOS) out[m] = pick(D, m, 2026, 1).slice(0, K);
  for (const t of Object.keys(S)) { delete S[t].N[2026]; delete S[t].R[2027]; }
  return out;
}

export function dividir(valor, tickers, px) {
  const al = {}; let left = valor;
  if (!tickers.length) return { al, left };
  for (const t of tickers) { al[t] = Math.floor(valor / tickers.length / px[t]); left -= al[t] * px[t]; }
  for (const t of [...tickers].sort((a, b) => px[a] - px[b])) if (left >= px[t]) { al[t]++; left -= px[t]; }
  return { al, left };
}
