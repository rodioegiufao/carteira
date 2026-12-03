// Fechamentos diários dos últimos 3 meses na brapi.dev, para o site montar os retornos mensais sozinho.
// Uso: /api/historico?t=BBSE3,^BVSP,XFIX11
import { origemOk, tickers } from './_comum.js';
export default async function handler(req, res) {
  if (!origemOk(req)) return res.status(403).json({ erro: 'origem não permitida' });
  const token = process.env.BRAPI_TOKEN;
  const lista = tickers(req, 45);
  if (!lista.length) return res.status(400).json({ erro: 'Informe os tickers em ?t=' });
  if (!token) return res.status(500).json({ erro: 'Falta a variável BRAPI_TOKEN na Vercel (veja o README).' });
  const busca = async (t) => {
    try {
      const r = await fetch(`https://brapi.dev/api/quote/${encodeURIComponent(t)}?range=3mo&interval=1d&token=${encodeURIComponent(token)}`);
      const j = await r.json();
      const h = j?.results?.[0]?.historicalDataPrice;
      if (!r.ok || !Array.isArray(h)) return [t, { erro: j?.message || `HTTP ${r.status}` }];
      const px = {};
      for (const x of h) if (x.close != null && x.date) px[new Date(x.date * 1000).toISOString().slice(0, 10)] = x.close;
      return [t, { px }];
    } catch (e) { return [t, { erro: String(e) }]; }
  };
  const out = Object.fromEntries(await Promise.all(lista.map(busca)));
  res.setHeader('Cache-Control', 's-maxage=21600, stale-while-revalidate=86400');
  res.status(200).json({ fonte: 'brapi.dev', historico: out });
}
