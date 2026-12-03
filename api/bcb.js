// Séries do Banco Central (SGS): 12 = CDI diário, 433 = IPCA mensal. Valores em fração.
// Uso: /api/bcb?serie=12&inicio=2021-10-18
import { origemOk } from './_comum.js';
export default async function handler(req, res) {
  if (!origemOk(req)) return res.status(403).json({ erro: 'origem não permitida' });
  const serie = String(req.query.serie || '12');
  if (!['12', '433'].includes(serie)) return res.status(400).json({ erro: 'série não permitida' });
  const ini = String(req.query.inicio || '2021-01-01');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ini)) return res.status(400).json({ erro: 'inicio inválido' });
  const br = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
  const hoje = new Date().toISOString().slice(0, 10);
  const lim = new Date(Date.now() - 3650 * 864e5).toISOString().slice(0, 10); // máximo de 10 anos por consulta
  const de = ini < lim ? lim : ini;
  try {
    const r = await fetch(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${serie}/dados?formato=json&dataInicial=${br(de)}&dataFinal=${br(hoje)}`);
    if (!r.ok) return res.status(502).json({ erro: `Banco Central respondeu HTTP ${r.status}` });
    const j = await r.json();
    const dados = j.map((x) => [`${x.data.slice(6, 10)}-${x.data.slice(3, 5)}-${x.data.slice(0, 2)}`, Number(x.valor) / 100]);
    res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
    res.status(200).json({ fonte: `Banco Central (SGS ${serie})`, dados });
  } catch (e) { res.status(502).json({ erro: String(e) }); }
}
