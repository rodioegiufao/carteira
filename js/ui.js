// Peças de interface: tema claro/escuro, cores dos gráficos, tabelas ordenáveis, avisos e ícones.

export const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export function aplicarTema(t) {
  const tema = t || localStorage.getItem('carteira-b3:tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro');
  document.documentElement.dataset.tema = tema;
  localStorage.setItem('carteira-b3:tema', tema);
  if (window.Chart) {
    Chart.defaults.color = cssVar('--texto-2');
    Chart.defaults.borderColor = cssVar('--linha');
    Chart.defaults.font.family = 'Inter, system-ui, sans-serif';
    Chart.defaults.font.size = 11;
  }
  return tema;
}

// cores dos gráficos lidas do CSS, para funcionarem nos dois temas
export function cores() {
  return {
    serie: [cssVar('--c1'), cssVar('--c2'), cssVar('--c3'), cssVar('--c4'), cssVar('--c5'), cssVar('--c6'), cssVar('--c7'), cssVar('--c8')],
    pos: cssVar('--pos'), neg: cssVar('--neg'), fraco: cssVar('--texto-3'), linha: cssVar('--linha'), fundo: cssVar('--card'),
  };
}

// Tabelas com class="ord": clique no cabeçalho ordena pelas células (usa data-v quando existir)
export function ativarOrdenacao(raiz = document) {
  raiz.querySelectorAll('table.ord').forEach((tb) => {
    const ths = tb.querySelectorAll('thead th');
    ths.forEach((th, i) => {
      if (th.dataset.ok) return; th.dataset.ok = 1; th.classList.add('clicavel');
      th.addEventListener('click', () => {
        const corpo = tb.tBodies[0]; const linhas = [...corpo.rows];
        const asc = th.dataset.dir !== 'asc';
        ths.forEach((x) => { delete x.dataset.dir; });
        th.dataset.dir = asc ? 'asc' : 'desc';
        const val = (tr) => { const c = tr.cells[i]; const v = c?.dataset.v; return v != null && v !== '' ? Number(v) : (c?.textContent || '').trim().toLowerCase(); };
        linhas.sort((a, b) => { const x = val(a), y = val(b); const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR'); return asc ? r : -r; });
        linhas.forEach((l) => corpo.appendChild(l));
      });
    });
  });
}

export function toast(html, tipo = 'ok', ms = 6000) {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = `toast ${tipo}`; el.innerHTML = html;
  el.onclick = () => el.remove();
  box.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

// célula numérica com valor para ordenação
export const td = (v, txt, cls = '') => `<td data-v="${v ?? ''}" class="${cls}">${txt}</td>`;
export const tdSinal = (v, txt) => td(v, txt, v > 0 ? 'pos' : v < 0 ? 'neg' : '');

export const ICONE = {
  painel: '<path d="M3 13h8V3H3zm0 8h8v-6H3zm10 0h8V11h-8zm0-18v6h8V3z"/>',
  rentab: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  proventos: '<path d="M12 2a10 10 0 100 20 10 10 0 000-20zm1 15.9V19h-2v-1.1c-1.7-.3-3-1.4-3.1-3h1.9c.1.9.9 1.5 2.2 1.5 1.4 0 1.9-.7 1.9-1.2 0-.7-.4-1.3-2.1-1.7-2-.5-3.4-1.3-3.4-3 0-1.4 1.2-2.4 2.6-2.7V5h2v1.1c1.5.3 2.5 1.4 2.6 2.8h-1.9c-.1-.9-.6-1.4-1.7-1.4s-1.7.5-1.7 1.2c0 .6.5 1 2.1 1.4 1.6.4 3.4 1.1 3.4 3.2 0 1.5-1.2 2.4-2.8 2.6z"/>',
  diag: '<path d="M12 2L1 21h22L12 2zm1 15h-2v-2h2zm0-4h-2V9h2z"/>',
  onde: '<path d="M12 2a7 7 0 00-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6a2.5 2.5 0 010 5.5z"/>',
  proj: '<path d="M3 3v18h18" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 15l4-5 3 3 5-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  mc: '<path d="M4 4h16v16H4z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="9" r="1.6"/><circle cx="15" cy="15" r="1.6"/><circle cx="15" cy="9" r="1.6"/><circle cx="9" cy="15" r="1.6"/>',
  metodos: '<path d="M4 6h16M4 12h10M4 18h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  dados: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" fill="none" stroke="currentColor" stroke-width="2"/>',
  pdf: '<path d="M6 2h9l5 5v15H6zm8 1.5V8h4.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9 13h6M9 17h6" stroke="currentColor" stroke-width="1.8"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2"/>',
  lua: '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/>',
  atualizar: '<path d="M20 12a8 8 0 11-2.3-5.7M20 4v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};
export const icone = (n, tam = 18) => `<svg width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONE[n] || ''}</svg>`;
