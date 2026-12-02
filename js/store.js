// Armazenamento local (só no seu navegador). Nada é enviado para servidor.
const CHAVE = 'carteira-b3:v1';

export const VAZIO = () => ({
  versao: 1, movs: [], ajustes: [], fundamentos: {}, precos: {}, grupos: {}, historicoPrecos: {},
  config: { aporte: 2000, inflacao: 0.045, yield_alvo: null, anos: 10, metodos_por_aporte: 5, excluir_metodos: [] },
});

export function carregar() {
  try {
    const s = localStorage.getItem(CHAVE);
    if (!s) return VAZIO();
    return { ...VAZIO(), ...JSON.parse(s) };
  } catch { return VAZIO(); }
}

export function salvar(st) {
  try { localStorage.setItem(CHAVE, JSON.stringify(st)); return true; }
  catch (e) { alert('Não foi possível salvar no navegador: ' + e.message); return false; }
}

export function apagarTudo() { localStorage.removeItem(CHAVE); }

export function exportar(st) {
  const blob = new Blob([JSON.stringify({ ...st, exportado_em: new Date().toISOString().slice(0, 10) }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `carteira_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Importa um backup: substitui tudo (modo "substituir") ou junta movimentações (modo "juntar")
export function importarBackup(st, obj, modo = 'substituir') {
  if (!obj || !Array.isArray(obj.movs)) throw new Error('Arquivo não parece um backup desta carteira.');
  if (modo === 'substituir') return { ...VAZIO(), ...obj };
  const r = juntarMovs(st.movs, obj.movs);
  return { ...st, movs: r.movs, fundamentos: { ...obj.fundamentos, ...st.fundamentos }, ajustes: st.ajustes.length ? st.ajustes : obj.ajustes || [] };
}

const chave = (x) => [x.io, x.d, x.mov, x.tk, (x.inst || '').toUpperCase(), Number(x.q || 0).toFixed(4), Number(x.v || 0).toFixed(2)].join('|');

// Junta movimentações sem duplicar: para cada lançamento idêntico, mantém a maior contagem entre o que já existe e o arquivo novo.
// Lançamentos manuais são trocados pelo da B3 quando chega um igual (mesma data, ativo, tipo e quantidade).
export function juntarMovs(existentes, novos) {
  const cont = new Map();
  for (const x of existentes) cont.set(chave(x), (cont.get(chave(x)) || 0) + 1);
  const contNovo = new Map();
  for (const x of novos) contNovo.set(chave(x), (contNovo.get(chave(x)) || 0) + 1);
  const out = [...existentes]; let add = 0;
  const vistos = new Map();
  for (const x of novos) {
    const k = chave(x);
    const n = (vistos.get(k) || 0) + 1; vistos.set(k, n);
    if (n > (cont.get(k) || 0)) { out.push(x); add++; }
  }
  // remove manuais que agora têm equivalente da B3
  let trocados = 0;
  const final = out.filter((x) => {
    if (x.origem !== 'manual') return true;
    const igual = out.some((y) => y !== x && y.origem !== 'manual' && y.d === x.d && y.tk === x.tk && y.mov === x.mov && y.io === x.io && Math.abs((y.q || 0) - (x.q || 0)) < 0.001);
    if (igual) trocados++;
    return !igual;
  });
  return { movs: final, adicionados: add, trocados };
}
