// Função da Vercel: busca cotações na brapi.dev usando o token guardado na variável de ambiente BRAPI_TOKEN.
// Uso: /api/cotacoes?t=BBSE3,BBDC3,HGLG11
export default async function handler(req, res) {
  const token = process.env.BRAPI_TOKEN;
  const lista = String(req.query.t || '').toUpperCase().split(',').map((s) => s.trim()).filter((s) => /^[A-Z0-9]{4,6}\d{0,2}[A-Z]?$/.test(s)).slice(0, 60);
  if (!lista.length) return res.status(400).json({ erro: 'Informe os tickers em ?t=' });
  if (!token) return res.status(500).json({ erro: 'Falta a variável BRAPI_TOKEN na Vercel (veja o README).' });
  const busca = async (t) => {
    try {
      const r = await fetch(`https://brapi.dev/api/quote/${t}?token=${encodeURIComponent(token)}`, { headers: { 'User-Agent': 'carteira-b3' } });
      const j = await r.json();
      const q = j?.results?.[0];
      if (!r.ok || !q || q.regularMarketPrice == null) return [t, { erro: j?.message || `HTTP ${r.status}` }];
      return [t, { px: q.regularMarketPrice, variacao: q.regularMarketChangePercent != null ? q.regularMarketChangePercent / 100 : null, hora: q.regularMarketTime, nome: q.longName || q.shortName }];
    } catch (e) { return [t, { erro: String(e) }]; }
  };
  const out = Object.fromEntries(await Promise.all(lista.map(busca)));
  res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
  res.status(200).json({ fonte: 'brapi.dev', consultado: new Date().toISOString(), cotacoes: out });
}
