// Leitura dos arquivos Excel de movimentação da Área do Investidor da B3 (Extratos > Movimentação > Baixar Excel).
import { parseNum } from './lib.js';
import { TICKER_RE } from './engine.js';

let XLSX = null;
async function lib() {
  if (!XLSX) XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
  return XLSX;
}

const COLS = ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Instituição', 'Quantidade', 'Preço unitário', 'Valor da Operação'];

function dataISO(v) {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') { // número de série do Excel
    const d = new Date(Math.round((v - 25569) * 86400000));
    return d.toISOString().slice(0, 10);
  }
  const m = String(v || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

// Devolve { movs, ignorados, arquivo }
export async function lerArquivoB3(file) {
  const X = await lib();
  const wb = X.read(await file.arrayBuffer(), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = X.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
  const hi = rows.findIndex((r) => r && r[0] === 'Entrada/Saída');
  if (hi < 0) throw new Error(`${file.name}: não encontrei o cabeçalho "Entrada/Saída". É o extrato de Movimentação da B3?`);
  const h = rows[hi];
  const ix = Object.fromEntries(COLS.map((c) => [c, h.indexOf(c)]));
  if (Object.values(ix).some((i) => i < 0)) throw new Error(`${file.name}: colunas diferentes do esperado (${h.join(', ')}).`);
  const movs = []; const ignorados = [];
  for (const r of rows.slice(hi + 1)) {
    if (!r || !r[ix['Data']]) continue;
    const prod = String(r[ix['Produto']] || '').trim();
    const tk = prod.split(' - ')[0].trim().toUpperCase();
    const x = {
      io: String(r[ix['Entrada/Saída']]).trim(), d: dataISO(r[ix['Data']]), mov: String(r[ix['Movimentação']]).trim(),
      prod, tk, inst: String(r[ix['Instituição']] || '').trim(),
      q: parseNum(r[ix['Quantidade']]) || 0, p: parseNum(r[ix['Preço unitário']]), v: parseNum(r[ix['Valor da Operação']]) || 0,
    };
    if (!x.d) { ignorados.push({ ...x, motivo: 'data inválida' }); continue; }
    if (!TICKER_RE.test(tk)) { ignorados.push({ ...x, motivo: 'produto que não é ação/FII/ETF (ex.: Tesouro, CDB)' }); continue; }
    movs.push(x);
  }
  return { movs, ignorados, arquivo: file.name };
}
