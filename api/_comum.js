// Proteção simples: só responde a pedidos vindos do próprio site (ou abertos direto na barra de endereço)
// e só para tickers no formato da B3. Respostas ficam em cache na Vercel para não gastar a cota da brapi.
export function origemOk(req) {
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const ref = req.headers.origin || req.headers.referer || '';
  if (!ref) return true;
  try { return new URL(ref).host === host; } catch { return false; }
}
export const TICKER = /^(\^BVSP|[A-Z0-9]{4}\d{1,2}[A-Z]?)$/;
export function tickers(req, max = 40) {
  return [...new Set(String(req.query.t || '').toUpperCase().split(',').map((s) => s.trim()).filter((s) => TICKER.test(s)))].sort().slice(0, max);
}
