// Funções utilitárias: datas, formatação, TIR, estatística, sorteio com semente.

export const DAY = 86400000;
export const toDate = (s) => new Date(s + 'T12:00:00Z');
export const iso = (d) => d.toISOString().slice(0, 10);
export const hojeISO = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};
export const dias = (a, b) => Math.round((toDate(b) - toDate(a)) / DAY);
export const ym = (s) => s.slice(0, 7);
export const addMonths = (k, n) => {
  let [y, m] = k.split('-').map(Number);
  m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; }
  return `${y}-${String(m).padStart(2, '0')}`;
};
export const dataBR = (s) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
export const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export const mesBR = (k) => `${MESES[Number(k.slice(5, 7)) - 1]}/${k.slice(2, 4)}`;

const nf = (d) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const NF = [0, 1, 2, 3, 4].map(nf);
export const num = (v, d = 0) => (v == null || !isFinite(v)) ? '—' : NF[d].format(v);
export const brl = (v, d = 0) => (v == null || !isFinite(v)) ? '—' : (v < 0 ? '−R$ ' : 'R$ ') + NF[d].format(Math.abs(v));
export const pct = (v, d = 1, sinal = false) => (v == null || !isFinite(v)) ? '—' : (sinal && v > 0 ? '+' : v < 0 ? '−' : '') + NF[d].format(Math.abs(v * 100)) + '%';
export const kbrl = (v) => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e6) return (v < 0 ? '−' : '') + 'R$ ' + NF[2].format(a / 1e6) + ' mi';
  if (a >= 1e4) return (v < 0 ? '−' : '') + 'R$ ' + NF[0].format(a / 1e3) + ' mil';
  return brl(v);
};
export const parseNum = (x) => {
  if (x == null) return null;
  if (typeof x === 'number') return x;
  const s = String(x).trim().replace('R$', '').trim();
  if (s === '' || s === '-' || s === '--') return null;
  if (s.includes(',')) return Number(s.replace(/\./g, '').replace(',', '.'));
  return Number(s);
};

// TIR anual (XIRR) por bisseção; fluxos = [[dataISO, valor]] (saídas negativas)
export function xirr(fluxos) {
  if (!fluxos.length) return null;
  const t0 = fluxos.reduce((a, [d]) => (d < a ? d : a), fluxos[0][0]);
  const fl = fluxos.map(([d, v]) => [dias(t0, d) / 365, v]);
  const f = (r) => fl.reduce((s, [t, v]) => s + v / Math.pow(1 + r, t), 0);
  let lo = -0.9, hi = 2;
  if (f(lo) * f(hi) > 0) return null;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

export const soma = (a) => a.reduce((s, x) => s + x, 0);
export const media = (a) => a.length ? soma(a) / a.length : null;
export function desvio(a) {
  if (a.length < 2) return null;
  const m = media(a);
  return Math.sqrt(soma(a.map((x) => (x - m) ** 2)) / (a.length - 1));
}
export function percentil(sorted, p) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * p / 100, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

// gerador pseudoaleatório com semente (mulberry32): mesmos resultados a cada execução
export function rng(seed = 42) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
