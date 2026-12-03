import { brl, kbrl, pct, num, dataBR, mesBR, hojeISO, soma, esc, addMonths, dias } from './lib.js';
import { carregar, salvar, exportar, importarBackup, juntarMovs, apagarTudo, VAZIO } from './store.js';
import { calcular, benchmarkFluxos, taxasDeMensal, ehFinanceiro, PROV } from './engine.js';
import { lerArquivoB3 } from './importB3.js';
import { risco, ondeAportar } from './onde.js';
import { projetar, mesesAteMeta, monteCarlo } from './proj.js';
import { METODOS, REGRAS, prepararHistorico, simularTodos, escolhasHoje, dividir } from './metodos.js';
import { montarSeries, evolucao, indiceBench, cdiMensal } from './historico.js';

let ST = carregar();
let C = null;          // resultado do motor
let RISCO = null;
let MENSAL = null, HIST = null, CDI = null, IPCA = null, SER = null, EVO = null, HP = null;
let aba = location.hash.slice(1) || 'painel';
const $ = (s) => document.querySelector(s);
const main = $('#conteudo');
const charts = {};
const COR = { azul: '#1b2a4a', azul2: '#2f4b7c', azul3: '#7f95bd', dourado: '#c9a227', cinza: '#aab3c5', verde: '#1f8a4c', vermelho: '#c0392b' };
const PALETA = ['#1b2a4a', '#c9a227', '#2f4b7c', '#7f95bd', '#8c6d1f', '#4f6d9e', '#b9c5dc', '#e0c766', '#5d6b85', '#a3814a', '#3d5a80', '#d8b84a'];

function grafico(id, cfg) {
  if (charts[id]) charts[id].destroy();
  const el = document.getElementById(id);
  if (!el || !window.Chart) return;
  cfg.options = { responsive: true, maintainAspectRatio: false, ...cfg.options };
  cfg.options.plugins = { legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: 'Inter' } } }, ...(cfg.options.plugins || {}) };
  charts[id] = new Chart(el, cfg);
}
const eixoR$ = { ticks: { callback: (v) => kbrl(v) } };
const tip$ = { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${brl(c.parsed.y)}` } } };

async function carregarDados() {
  const [m, h] = await Promise.all([fetch('data/mensal.json').then((r) => r.json()), fetch('data/historico.json').then((r) => r.json())]);
  MENSAL = m; HIST = h;
}

function recalcular() {
  C = calcular(ST);
  HP = historicoPx();
  SER = MENSAL ? montarSeries(MENSAL, HP, C, C.ref) : null;
  RISCO = C.ativos.length && SER ? risco(C.ativos, SER.series, SER.ultimoCompleto) : null;
  try { EVO = C.ativos.length && SER ? evolucao(C, SER, HP, C.ref) : null; } catch (e) { console.error(e); EVO = null; }
  const datas = Object.values(ST.precos || {}).map((p) => p.data).filter(Boolean).sort();
  $('#refdata').textContent = datas.length ? `cotações de ${dataBR(datas[datas.length - 1])}` : '';
}

// histórico diário de preços: o que o site guardou + fechamentos de 30/11/2026 que vêm com o site
function historicoPx() {
  const h = {};
  for (const [d, o] of Object.entries(MENSAL?.fechamentos || {})) for (const [t, p] of Object.entries(o)) (h[t] = h[t] || {})[d] = p;
  for (const [t, o] of Object.entries(ST.histPx || {})) h[t] = { ...(h[t] || {}), ...o };
  return h;
}
async function bcb(serie, inicio) {
  const chave = `carteira-b3:bcb${serie}`;
  const cache = JSON.parse(localStorage.getItem(chave) || 'null');
  if (cache && cache.em === hojeISO() && cache.inicio <= inicio) return cache;
  const r = await fetch(`/api/bcb?serie=${serie}&inicio=${inicio}`);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  const o = { em: hojeISO(), inicio, dados: j.dados, fonte: j.fonte };
  localStorage.setItem(chave, JSON.stringify(o));
  return o;
}
async function carregarCDI() {
  if (!C?.inicio) return;
  try { const o = await bcb(12, C.inicio); CDI = { taxas: o.dados, fonte: o.fonte }; }
  catch { CDI = { taxas: taxasDeMensal(MENSAL.series.CDI, C.inicio, C.ref), fonte: 'série mensal salva no site (até nov/2026)' }; }
  try { const o = await bcb(433, C.inicio.slice(0, 8) + '01'); IPCA = { mensal: Object.fromEntries(o.dados.map(([d, v]) => [d.slice(0, 7), v])), fonte: o.fonte }; }
  catch { IPCA = null; }
}

function mudarAba(a) {
  aba = a; location.hash = a;
  document.querySelectorAll('#abas button').forEach((b) => b.classList.toggle('ativa', b.dataset.aba === a));
  render();
}
document.querySelectorAll('#abas button').forEach((b) => b.addEventListener('click', () => mudarAba(b.dataset.aba)));

function vazio() {
  return `<div class="card"><h1>Comece pelos seus dados</h1>
  <p class="lead">Ainda não há movimentações neste navegador. Vá em <b>Dados</b> e carregue o backup (carteira_backup_….json) ou os arquivos Excel de movimentação da Área do Investidor da B3.</p>
  <button class="btn" onclick="location.hash='dados';location.reload()">Ir para Dados</button></div>`;
}

function render() {
  Object.values(charts).forEach((c) => c.destroy());
  for (const k in charts) delete charts[k];
  if (aba !== 'dados' && !C?.ativos.length) { main.innerHTML = vazio(); return; }
  ({ painel, rentab, proventos, onde, proj, mc, metodos, dados }[aba] || painel)();
}

// ---------------------------------------------------------------- PAINEL
function painel() {
  const r = C.recon;
  const bench = CDI ? benchmarkFluxos(C.fluxos, C.ref, CDI.taxas) : null;
  const variacaoDia = soma(C.ativos.map((a) => a.variacao != null ? a.valor - a.valor / (1 + a.variacao) : 0));
  const setores = {};
  for (const a of C.ativos) setores[a.setor] = (setores[a.setor] || 0) + a.valor;
  const fin = soma(C.ativos.filter((a) => ehFinanceiro(a.setor)).map((a) => a.valor)) / C.V0;
  main.innerHTML = `
  <h1>Painel</h1>
  ${C.avisos.length ? `<div class="aviso">${C.avisos.map(esc).join('<br>')}</div>` : ''}
  <div class="grid g4">
    ${kpi('Patrimônio', brl(C.V0), variacaoDia ? `hoje ${brl(variacaoDia)} (${pct(variacaoDia / (C.V0 - variacaoDia), 2, true)})` : `${C.ativos.length} ativos`, variacaoDia)}
    ${kpi('Ganho total', brl(r.ganho), `capital próprio aplicado ${brl(r.capital)}`, r.ganho)}
    ${kpi('Retorno anual (TIR)', pct(C.TIR, 2), bench ? `CDI no mesmo fluxo: ${pct(bench.tir, 2)}` : 'desde ' + dataBR(C.inicio))}
    ${kpi('Renda (12 meses)', brl(C.l12tot / 12) + '/mês', `yield ${pct(C.dy, 1)} · total ${brl(C.l12tot)}`)}
  </div>
  <div class="grid g2">
    <div class="card"><h2>Por setor</h2><div class="graf"><canvas id="gSetor"></canvas></div>
      <div class="nota">Setor financeiro: ${pct(fin, 0)} do patrimônio.</div></div>
    <div class="card"><h2>Reconciliação</h2>
      <table>
        <tr><td>Compras</td><td>${brl(r.compras, 2)}</td></tr>
        ${r.subs ? `<tr><td>Subscrições (ajuste)</td><td>${brl(r.subs, 2)}</td></tr>` : ''}
        <tr><td>(−) Vendas</td><td>${brl(-r.vendas, 2)}</td></tr>
        <tr><td>(−) Proventos recebidos</td><td>${brl(-r.prov, 2)}</td></tr>
        <tr><td>(−) Leilões de frações</td><td>${brl(-r.leil, 2)}</td></tr>
        <tr class="total"><td>Capital próprio</td><td>${brl(r.capital, 2)}</td></tr>
        <tr><td>Valorização não realizada</td><td>${brl(r.naoReal, 2)}</td></tr>
        <tr><td>Resultado realizado (vendas)</td><td>${brl(r.real, 2)}</td></tr>
        <tr><td>Proventos</td><td>${brl(r.prov, 2)}</td></tr>
        ${r.custoBonif ? `<tr><td>Custo atribuído de bonificações</td><td>${brl(r.custoBonif, 2)}</td></tr>` : ''}
        <tr class="total"><td>Ganho = patrimônio − capital</td><td>${brl(r.ganho, 2)}</td></tr>
      </table>
      ${bench ? `<div class="nota">Se cada aporte tivesse ido para o CDI nas mesmas datas, hoje seriam ${brl(bench.final)} (${pct(bench.tir, 2)} a.a.). Fonte: ${esc(CDI.fonte)}.</div>` : ''}
    </div>
  </div>
  ${EVO ? `<div class="card"><h2>Evolução do patrimônio</h2><div class="graf alto"><canvas id="gEvo"></canvas></div>
    <div class="nota">Patrimônio no fim de cada mês (o último ponto é hoje) contra o dinheiro líquido que você colocou (compras − vendas, acumulado). A distância entre as linhas é o ganho de preço; os proventos recebidos (${brl(EVO.proventos.at(-1))}) já saíram da carteira e estão na linha pontilhada. Detalhes na aba Rentabilidade.</div></div>` : ''}
  ${frescor()}
  <div class="card"><h2>Posições</h2><div class="tabela" style="max-height:none"><table>
    <tr><th>Ativo</th><th class="esq">Setor</th><th>Qtd.</th><th>Preço médio</th><th>Cotação</th><th>Dia</th><th>Valor</th><th>Peso</th><th>Valorização</th><th>Proventos</th><th>Resultado</th><th>Yield 12m</th></tr>
    ${C.ativos.slice().sort((a, b) => b.valor - a.valor).map((a) => `<tr>
      <td><b>${a.t}</b></td><td class="esq">${esc(a.setor)}</td><td>${num(a.qtd, a.qtd % 1 ? 2 : 0)}</td><td>${brl(a.pm, 2)}</td>
      <td title="${a.pxData ? 'cotação de ' + dataBR(a.pxData) : ''}">${brl(a.px, 2)}</td>
      <td class="${a.variacao > 0 ? 'pos' : a.variacao < 0 ? 'neg' : ''}">${a.variacao != null ? pct(a.variacao, 2, true) : '—'}</td>
      <td>${brl(a.valor)}</td><td>${pct(a.peso)}</td>
      <td class="${a.valoriz >= 0 ? 'pos' : 'neg'}">${brl(a.valoriz)} <span class="nota">${a.valorizPct != null ? pct(a.valorizPct, 0, true) : ''}</span></td>
      <td>${brl(a.provHist)}</td><td class="${a.resultado >= 0 ? 'pos' : 'neg'}">${brl(a.resultado)}</td><td>${pct(a.dyL12)}</td></tr>`).join('')}
    <tr class="total"><td>Total</td><td></td><td></td><td></td><td></td><td></td><td>${brl(C.V0)}</td><td>100%</td><td>${brl(r.naoReal)}</td><td>${brl(soma(C.ativos.map((a) => a.provHist)))}</td><td></td><td>${pct(C.dy)}</td></tr>
  </table></div>
  <div class="nota">Resultado = valorização + proventos + lucro de vendas parciais. Cotações: ${esc(fontePrecos())}.</div></div>
  ${C.encerradas.length ? `<div class="card"><h2>Posições encerradas</h2><div class="tabela"><table><tr><th>Ativo</th><th>Saída</th><th>Resultado da venda</th><th>Proventos recebidos</th></tr>
    ${C.encerradas.map((e) => `<tr><td>${e.t}</td><td>${dataBR(e.saida)}</td><td class="${e.realizado >= 0 ? 'pos' : 'neg'}">${brl(e.realizado, 2)}</td><td>${brl(e.proventos, 2)}</td></tr>`).join('')}</table></div></div>` : ''}`;
  if (EVO) grafico('gEvo', { type: 'line', data: { labels: EVO.meses.map(mesBR), datasets: [
    { label: 'Patrimônio', data: EVO.V, borderColor: COR.azul, backgroundColor: 'rgba(27,42,74,.08)', fill: true, pointRadius: 0, tension: .2 },
    { label: 'Dinheiro colocado (compras − vendas)', data: EVO.aplicado, borderColor: COR.dourado, pointRadius: 0, stepped: true },
    { label: 'Dinheiro colocado − proventos recebidos', data: EVO.aplicado.map((a, i) => a - EVO.proventos[i]), borderColor: COR.cinza, borderDash: [4, 4], pointRadius: 0, stepped: true }] },
    options: { interaction: { mode: 'index', intersect: false }, scales: { y: eixoR$ }, plugins: tip$ } });
  const ss = Object.entries(setores).sort((a, b) => b[1] - a[1]);
  grafico('gSetor', { type: 'doughnut', data: { labels: ss.map((s) => s[0]), datasets: [{ data: ss.map((s) => s[1]), backgroundColor: PALETA }] },
    options: { plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: (c) => `${c.label}: ${brl(c.parsed)} (${pct(c.parsed / C.V0)})` } } } } });
}
const kpi = (rot, val, det, sinal) => `<div class="card kpi"><div class="rot">${rot}</div><div class="val">${val}</div><div class="det ${sinal > 0 ? 'pos' : sinal < 0 ? 'neg' : ''}">${det || ''}</div></div>`;
function fontePrecos() {
  const f = {}; for (const p of Object.values(ST.precos || {})) { const k = `${p.fonte || '?'} (${dataBR(p.data)})`; f[k] = (f[k] || 0) + 1; }
  return Object.keys(f).join('; ') || 'nenhuma';
}

function frescor() {
  if (!SER || !C.ativos.length) return '';
  const pesos = C.ativos.filter((a) => SER.ate[a.t]);
  const atras = pesos.filter((a) => (SER.ate[a.t] || '') < SER.ultimoCompleto);
  const pAtras = soma(atras.map((a) => a.peso));
  const semSerie = C.ativos.filter((a) => !SER.series[a.t] || !Object.keys(SER.series[a.t]).length).map((a) => a.t);
  const ate = pesos.length ? pesos.map((a) => SER.ate[a.t]).sort()[0] : null;
  if (pAtras < 0.05 && !semSerie.length) return `<div class="nota" style="margin:-4px 0 12px">Séries mensais completas até ${mesBR(SER.ultimoCompleto)}.</div>`;
  return `<div class="aviso">Séries mensais: ${atras.length ? `${atras.map((a) => `${a.t} (até ${mesBR(SER.ate[a.t])})`).join(', ')} estão atrasadas (${pct(pAtras, 0)} da carteira). ` : ''}${semSerie.length ? `Sem série: ${semSerie.join(', ')} (usam os preços das negociações). ` : ''}
    Risco, β e Monte Carlo usam os meses completos disponíveis. Para completar, abra o site perto do fim de cada mês ou clique em Dados › Atualizar cotações (busca os últimos 3 meses).</div>`;
}

// ---------------------------------------------------------------- RENTABILIDADE
function rentab() {
  if (!EVO) { main.innerHTML = '<div class="aviso">Sem dados para calcular a rentabilidade.</div>'; return; }
  const M = EVO.meses, n = M.length;
  const ini = C.inicio, diasIni = Number(ini.slice(8, 10));
  const fracIni = (k) => { const [y, m] = k.split('-').map(Number); const nd = new Date(Date.UTC(y, m, 0)).getUTCDate(); return (nd - diasIni + 1) / nd; };
  const ajusta = (serie) => { if (!serie) return null; const o = { ...serie }; if (o[M[0]] != null) o[M[0]] = Math.pow(1 + o[M[0]], fracIni(M[0])) - 1; return o; };
  // mês corrente (parcial) de Ibovespa e IFIX pelas cotações guardadas
  const parcial = (tk) => {
    const h = HP[tk]; if (!h) return {};
    const ds = Object.keys(h).sort(); const ant = ds.filter((d) => d.slice(0, 7) < M[n - 1]).pop(); const ult = ds.filter((d) => d.slice(0, 7) === M[n - 1]).pop();
    return ant && ult ? { [M[n - 1]]: h[ult] / h[ant] - 1 } : {};
  };
  const cdiM = CDI?.taxas ? cdiMensal(CDI.taxas.filter(([d]) => d >= ini)) : MENSAL.series.CDI;
  const B = {
    'Sua carteira': EVO.idx,
    CDI: indiceBench(M, CDI?.taxas ? cdiM : ajusta(cdiM)),
    Ibovespa: indiceBench(M, ajusta(SER.series.IBOV), { ...parcial('^BVSP'), ...(HP['^BVSP'] ? {} : parcial('BOVA11')) }),
    IFIX: indiceBench(M, ajusta(SER.series.IFIX), parcial('XFIX11')),
    IPCA: IPCA ? indiceBench(M, ajusta(IPCA.mensal)) : null,
  };
  const ultimo = (a) => { if (!a) return null; for (let i = a.length - 1; i >= 0; i--) if (a[i] != null) return [a[i], i]; return null; };
  const anos = [...new Set(M.map((k) => k.slice(0, 4)))];
  const retAno = (idx, y) => {
    if (!idx) return null;
    const is = M.map((k, i) => [k, i]).filter(([k]) => k.slice(0, 4) === y).map(([, i]) => i);
    const fi = is.filter((i) => idx[i] != null).pop(); const f = fi != null ? idx[fi] : null, a0 = is[0] > 0 ? idx[is[0] - 1] : 1;
    return f != null && a0 != null ? f / a0 - 1 : null;
  };
  const nMeses = n - 1 + fracIni(M[0]) + (EVO.diasUltimo / 30.4) - 1;
  const anual = (v) => v != null ? Math.pow(v, 12 / nMeses) - 1 : null;
  const tw = EVO.idx[n - 1];
  const cores = { 'Sua carteira': COR.azul, CDI: COR.dourado, Ibovespa: COR.vermelho, IFIX: COR.azul3, IPCA: COR.cinza };
  main.innerHTML = `<h1>Rentabilidade</h1>
  <p class="lead">Rentabilidade por cota: mede só a qualidade das escolhas, sem o efeito de quando e quanto você aportou (é como os fundos medem). A TIR do Painel (${pct(C.TIR, 2)} a.a.) mede o seu resultado em reais, já com o efeito dos aportes.</p>
  <div class="grid g4">
    ${kpi('Acumulado', pct(tw - 1, 1), `${pct(anual(tw), 1)} ao ano desde ${dataBR(ini)}`)}
    ${['CDI', 'Ibovespa', 'IPCA'].map((b) => { const u = ultimo(B[b]); return u ? kpi(`vs ${b}`, pct(EVO.idx[u[1]] / u[0] - 1, 1, true), `${b}: ${pct(u[0] - 1, 1)} até ${mesBR(M[u[1]])}`, EVO.idx[u[1]] - u[0]) : kpi(`vs ${b}`, '—', 'sem dados'); }).join('')}
  </div>
  <div class="card"><h2>Rentabilidade acumulada (base 100)</h2><div class="graf alto"><canvas id="gRent"></canvas></div></div>
  <div class="grid g2">
  <div class="card"><h2>Por ano</h2><div class="tabela"><table><tr><th>Ano</th>${Object.keys(B).filter((b) => B[b]).map((b) => `<th>${b}</th>`).join('')}<th>Carteira − CDI</th></tr>
    ${anos.map((y) => { const c = retAno(B['Sua carteira'], y), d = retAno(B.CDI, y); return `<tr><td>${y}${y === anos[0] ? '*' : y === anos.at(-1) ? '**' : ''}</td>${Object.keys(B).filter((b) => B[b]).map((b) => { const v = retAno(B[b], y); return `<td class="${b === 'Sua carteira' ? (v >= 0 ? 'pos' : 'neg') : ''}">${pct(v, 1)}</td>`; }).join('')}<td class="${c - d >= 0 ? 'pos' : 'neg'}">${c != null && d != null ? pct(c - d, 1, true) : '—'}</td></tr>`; }).join('')}
  </table></div><div class="nota">* desde ${dataBR(ini)}. ** até ${dataBR(C.ref)}. Ibovespa e IFIX: retorno total (com proventos); quando a série salva acaba, o site usa as cotações do Ibovespa e do XFIX11 (ETF do IFIX) guardadas.</div></div>
  <div class="card"><h2>Patrimônio, aportes e proventos por ano</h2><div class="tabela"><table><tr><th>Ano</th><th>Patrimônio no fim</th><th>Dinheiro colocado</th><th>Proventos</th><th>Ganho no ano</th></tr>
    ${anos.map((y) => { const is = M.map((k, i) => [k, i]).filter(([k]) => k.slice(0, 4) === y).map(([, i]) => i); const f = is.at(-1), a0 = is[0] - 1; const V0 = a0 >= 0 ? EVO.V[a0] : 0; const Fy = soma(is.map((i) => EVO.F[i])), Iy = soma(is.map((i) => EVO.I[i]));
      return `<tr><td>${y}</td><td>${brl(EVO.V[f])}</td><td>${brl(Fy)}</td><td>${brl(Iy)}</td><td class="${EVO.V[f] - V0 - Fy + Iy >= 0 ? 'pos' : 'neg'}">${brl(EVO.V[f] - V0 - Fy + Iy)}</td></tr>`; }).join('')}
  </table></div><div class="nota">Ganho no ano = patrimônio final − inicial − dinheiro colocado + proventos recebidos.</div></div></div>
  <div class="card"><h2>Mês a mês (sua carteira)</h2><div class="tabela"><table><tr><th>Ano</th>${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].map((m) => `<th>${m}</th>`).join('')}<th>Ano</th><th>CDI</th></tr>
    ${anos.map((y) => `<tr><td>${y}</td>${Array.from({ length: 12 }, (_, i) => { const k = `${y}-${String(i + 1).padStart(2, '0')}`; const j = M.indexOf(k); if (j < 0) return '<td></td>'; const v = EVO.r[j]; return `<td style="background:${v >= 0 ? `rgba(31,138,76,${Math.min(Math.abs(v) * 6, .55)})` : `rgba(192,57,43,${Math.min(Math.abs(v) * 6, .55)})`}">${pct(v, 1)}</td>`; }).join('')}<td><b>${pct(retAno(EVO.idx, y), 1)}</b></td><td>${pct(retAno(B.CDI, y), 1)}</td></tr>`).join('')}
  </table></div>
  <div class="nota">Método: Dietz modificado (aportes e vendas no meio do mês), com o patrimônio de cada fim de mês reconstruído pelas quantidades do extrato × preço do fim do mês. Preços: retornos mensais com proventos (série salva + cotações que o site guarda); ativos sem série usam os preços das suas negociações, interpolados (${Object.entries(EVO.fontePx).filter(([, v]) => v.startsWith('negoc')).map(([t]) => t).join(', ') || 'nenhum'}). Fontes: ${esc(MENSAL.fonte.replace(/\.$/, ''))}; ${esc(CDI?.fonte || '')}${IPCA ? '; ' + esc(IPCA.fonte) : ''}.</div></div>`;
  grafico('gRent', { type: 'line', data: { labels: M.map(mesBR), datasets: Object.entries(B).filter(([, v]) => v).map(([k, v]) => ({ label: k, data: v.map((x) => x != null ? x * 100 : null), borderColor: cores[k], borderWidth: k === 'Sua carteira' ? 2.5 : 1.5, pointRadius: 0, tension: .15, spanGaps: false })) },
    options: { interaction: { mode: 'index', intersect: false }, plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${num(c.parsed.y, 1)} (${pct(c.parsed.y / 100 - 1, 1, true)})` } } } } });
}

// ---------------------------------------------------------------- PROVENTOS
function proventos() {
  const ks = Object.keys(C.provMes).sort();
  const ultimo = C.ref.slice(0, 7);
  const meses = []; for (let k = ks[0]; k <= ultimo; k = addMonths(k, 1)) meses.push(k);
  const ult24 = meses.slice(-24);
  const anos = Object.keys(C.provAno).sort();
  const porAno = anos.map((y) => C.provAno[y]);
  const l12 = Object.entries(C.l12).sort((a, b) => b[1] - a[1]);
  const mm12 = meses.map((_, i) => i >= 11 ? soma(meses.slice(i - 11, i + 1).map((k) => { const p = C.provMes[k]; return p ? p.div + p.jcp + p.fii : 0; })) / 12 : null);
  main.innerHTML = `<h1>Proventos</h1>
  <p class="lead">Tudo o que a B3 registrou como dividendo, JCP (líquido) e rendimento de FII. Últimos 12 meses: ${brl(C.l12tot)} (${brl(C.l12tot / 12)}/mês).</p>
  <div class="grid g2">
    <div class="card"><h2>Por ano</h2><div class="graf"><canvas id="gAno"></canvas></div><div class="nota">${anos.at(-1)} até ${dataBR(C.ref)}.</div></div>
    <div class="card"><h2>Quem pagou nos últimos 12 meses</h2><div class="graf"><canvas id="gQuem"></canvas></div></div>
  </div>
  <div class="card"><h2>Por mês (últimos 24 meses) e média de 12 meses</h2><div class="graf alto"><canvas id="gMes"></canvas></div></div>
  <div class="card"><h2>Mapa por mês</h2><div class="tabela"><table><tr><th>Ano</th>${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'].map((m) => `<th>${m}</th>`).join('')}<th>Total</th></tr>
    ${anos.map((y) => `<tr><td>${y}</td>${Array.from({ length: 12 }, (_, i) => { const p = C.provMes[`${y}-${String(i + 1).padStart(2, '0')}`]; const v = p ? p.div + p.jcp + p.fii : 0; return `<td>${v ? num(v) : ''}</td>`; }).join('')}<td><b>${brl(C.provAno[y])}</b></td></tr>`).join('')}
  </table></div></div>`;
  grafico('gAno', { type: 'bar', data: { labels: anos, datasets: [{ label: 'Proventos', data: porAno, backgroundColor: COR.azul }] }, options: { scales: { y: eixoR$ }, plugins: { legend: { display: false }, ...tip$ } } });
  grafico('gQuem', { type: 'bar', data: { labels: l12.map((x) => x[0]), datasets: [{ label: '12 meses', data: l12.map((x) => x[1]), backgroundColor: COR.dourado }] }, options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => brl(c.parsed.x) } } } } });
  const g = (k, f) => ult24.map((m) => C.provMes[m]?.[k] || 0);
  const off = meses.length - ult24.length;
  grafico('gMes', { type: 'bar', data: { labels: ult24.map(mesBR), datasets: [
    { type: 'bar', label: 'Dividendos', data: g('div'), backgroundColor: COR.azul, stack: 's' },
    { type: 'bar', label: 'JCP', data: g('jcp'), backgroundColor: COR.azul3, stack: 's' },
    { type: 'bar', label: 'FII', data: g('fii'), backgroundColor: COR.dourado, stack: 's' },
    { type: 'line', label: 'Média 12 meses', data: mm12.slice(off), borderColor: COR.vermelho, pointRadius: 0, tension: .3 }] },
    options: { scales: { x: { stacked: true }, y: { stacked: true, ...eixoR$ } }, plugins: tip$ } });
}

// ---------------------------------------------------------------- ONDE APORTAR
function onde() {
  const valor = ST.config.aporte_onde ?? ST.config.aporte ?? 2000;
  const O = ondeAportar(C.ativos, ST.fundamentos, RISCO?.beta || {}, valor);
  const semFund = C.ativos.filter((a) => a.cls === 'Ação' && !ST.fundamentos[a.t]?.lpa).map((a) => a.t);
  main.innerHTML = `<h1>Onde aportar</h1>
  <p class="lead">Regra do capítulo 16: quatro sinais de preço (margem sobre o preço-teto da aba Dados, margem sobre o teto de Bazin, desconto sobre o preço justo de Graham e desconto do P/L em relação à média). Entra quem tem margem positiva em Dados e Bazin, pelo menos 3 sinais positivos e média positiva. A fatia é a média dos sinais dividida pelo β (quanto a ação balança junto com a carteira).</p>
  <div class="controles"><label>Valor do aporte (R$)<input id="vOnde" type="number" step="100" value="${valor}"></label><button class="btn" id="bOnde">Calcular</button></div>
  ${semFund.length ? `<div class="aviso">Sem fundamentos (LPA, tetos) para: ${semFund.join(', ')}. Preencha em Dados › Fundamentos.</div>` : ''}
  <div class="grid g4">
    ${Object.entries(O.alloc).map(([t, q]) => kpi(t, `${q} ações`, brl(q * O.rows.find((r) => r.t === t).px, 2))).join('') || kpi('Nenhuma ação elegível', '—', 'o dinheiro pode esperar no CDI')}
    ${kpi('Sobra', brl(O.left, 2), `renda anual adicionada ≈ ${brl(O.renda)}`)}
  </div>
  <div class="card"><div class="tabela"><table>
    <tr><th>Ação</th><th>Cotação</th><th>Margem Dados</th><th>Margem Bazin</th><th>Graham</th><th>Margem Graham</th><th>P/L</th><th>P/L médio</th><th>Desconto P/L</th><th>Sinais +</th><th>Média</th><th>β</th><th>Elegível</th><th>Fatia</th><th>Qtd.</th></tr>
    ${O.rows.map((r) => `<tr><td><b>${r.t}</b></td><td>${brl(r.px, 2)}</td>${[r.md, r.mz].map(cp).join('')}<td>${brl(r.graham, 2)}</td>${cp(r.mg)}
      <td>${num(r.pl, 1)}</td><td>${num(r.plm, 1)}</td>${cp(r.dpl)}<td>${r.pos}/4</td>${cp(r.val)}<td>${num(r.beta, 2)}</td>
      <td><span class="tag ${r.elig ? 'sim' : 'nao'}">${r.elig ? 'sim' : 'não'}</span></td><td>${r.peso ? pct(r.peso, 0) : '—'}</td><td>${O.alloc[r.t] || '—'}</td></tr>`).join('')}
  </table></div><div class="nota">β calculado com os retornos mensais de abr/2021 a ${SER ? mesBR(SER.ultimoCompleto) : '—'} e os pesos de hoje (${RISCO ? pct(RISCO.cobertura, 1) + ' do patrimônio com série' : 'sem série'}). Ativos sem série usam β = 1. Os tetos, LPA, VPA e P/L médio vêm da aba Fundamentos.</div></div>`;
  $('#bOnde').onclick = () => { ST.config.aporte_onde = +$('#vOnde').value || 0; salvar(ST); onde(); };
}
const cp = (v) => `<td class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${v == null ? '—' : pct(v, 0, true)}</td>`;

// ---------------------------------------------------------------- PROJEÇÕES
function proj() {
  const cfg = ST.config;
  const anoIni = +C.ref.slice(0, 4);
  const p = { aporte: cfg.aporte ?? 2000, ret: cfg.ret ?? +(C.TIR * 100).toFixed(1), dy: cfg.dy ?? +(C.dy * 100).toFixed(1), anos: cfg.anos ?? 10, infl: (cfg.inflacao ?? 0.045) * 100, reinv: cfg.reinv ?? 100, aumento: cfg.aumento ?? 0 };
  main.innerHTML = `<h1>Projeções</h1>
  <p class="lead">Cada mês: patrimônio cresce pela valorização, recebe os dividendos (o yield) e o aporte. O retorno total já inclui o yield. Ajuste as premissas e clique em Simular.</p>
  <div class="card controles">
    <label>Aporte mensal (R$)<input id="pA" type="number" step="100" value="${p.aporte}"></label>
    <label>Retorno total a.a. (%)<input id="pR" type="number" step="0.1" value="${p.ret}"></label>
    <label>Yield a.a. (%)<input id="pY" type="number" step="0.1" value="${p.dy}"></label>
    <label>Anos<input id="pN" type="number" min="1" max="40" value="${p.anos}"></label>
    <label>Inflação a.a. (%)<input id="pI" type="number" step="0.1" value="${p.infl}"></label>
    <label>Reinvestir dividendos (%)<input id="pD" type="number" step="10" min="0" max="100" value="${p.reinv}"></label>
    <label>Aumento anual do aporte (%)<input id="pS" type="number" step="1" value="${p.aumento}"></label>
    <button class="btn" id="bProj">Simular</button>
  </div>
  <div class="nota" style="margin:-6px 0 12px">Padrões: retorno = sua TIR (${pct(C.TIR, 1)}), yield = últimos 12 meses (${pct(C.dy, 1)}). Pessimista = retorno −5 pontos e yield −1,5; otimista = +5 e +1,5.</div>
  <div class="grid g2"><div class="card"><h2>Patrimônio</h2><div class="graf"><canvas id="gP"></canvas></div></div>
  <div class="card"><h2>Renda mensal de dividendos</h2><div class="graf"><canvas id="gR"></canvas></div></div></div>
  <div class="card"><h2>Ano a ano (cenário principal)</h2><div class="tabela" id="tProj"></div></div>
  <div class="card"><h2>Independência financeira</h2><div class="tabela" id="tInd"></div><div class="nota">Tempo até a renda mensal de dividendos atingir a meta, mantendo o aporte e o cenário principal. "Em R$ de hoje" corrige a meta pela inflação.</div></div>`;
  const roda = () => {
    const v = { aporte: +$('#pA').value, ret: +$('#pR').value / 100, dy: +$('#pY').value / 100, anos: +$('#pN').value, infl: +$('#pI').value / 100, reinv: +$('#pD').value / 100, aumento: +$('#pS').value / 100 };
    Object.assign(ST.config, { aporte: v.aporte, ret: v.ret * 100, dy: v.dy * 100, anos: v.anos, inflacao: v.infl, reinv: v.reinv * 100, aumento: v.aumento * 100 }); salvar(ST);
    const sc = {
      Pessimista: projetar({ V0: C.V0, ret: v.ret - 0.05, dy: Math.max(v.dy - 0.015, 0), aporte: v.aporte, anos: v.anos, reinv: v.reinv, aumento: v.aumento, anoIni }),
      Principal: projetar({ V0: C.V0, ret: v.ret, dy: v.dy, aporte: v.aporte, anos: v.anos, reinv: v.reinv, aumento: v.aumento, anoIni }),
      Otimista: projetar({ V0: C.V0, ret: v.ret + 0.05, dy: v.dy + 0.015, aporte: v.aporte, anos: v.anos, reinv: v.reinv, aumento: v.aumento, anoIni }),
    };
    const anos = sc.Principal.map((r) => r.ano);
    const defl = (r) => Math.pow(1 + v.infl, r.ano - anoIni);
    const cores = { Pessimista: COR.cinza, Principal: COR.azul, Otimista: COR.dourado };
    grafico('gP', { type: 'line', data: { labels: anos, datasets: [
      ...Object.entries(sc).map(([k, rows]) => ({ label: k, data: rows.map((r) => r.V), borderColor: cores[k], backgroundColor: cores[k], pointRadius: 0, tension: .2 })),
      { label: 'Principal em R$ de hoje', data: sc.Principal.map((r) => r.V / defl(r)), borderColor: COR.azul, borderDash: [5, 4], pointRadius: 0 },
      { label: 'Total aportado', data: sc.Principal.map((r) => C.V0 + r.cumAp), borderColor: COR.vermelho, borderDash: [2, 3], pointRadius: 0 }] },
      options: { scales: { y: eixoR$ }, plugins: tip$ } });
    grafico('gR', { type: 'line', data: { labels: anos, datasets: [
      ...Object.entries(sc).map(([k, rows]) => ({ label: k, data: rows.map((r) => r.mes), borderColor: cores[k], pointRadius: 0, tension: .2 })),
      { label: 'Principal em R$ de hoje', data: sc.Principal.map((r) => r.mes / defl(r)), borderColor: COR.azul, borderDash: [5, 4], pointRadius: 0 }] },
      options: { scales: { y: eixoR$ }, plugins: tip$ } });
    $('#tProj').innerHTML = `<table><tr><th>Ano</th><th>Patrimônio</th><th>Em R$ de hoje</th><th>Renda/mês</th><th>Renda/mês (hoje)</th><th>Aportado no ano</th><th>Total aportado</th><th>Dividendos acumulados</th><th>Pessimista</th><th>Otimista</th></tr>
      ${sc.Principal.map((r, i) => `<tr><td>${r.ano}</td><td>${brl(r.V)}</td><td>${brl(r.V / defl(r))}</td><td>${brl(r.mes)}</td><td>${brl(r.mes / defl(r))}</td><td>${brl(r.aporte)}</td><td>${brl(C.V0 + r.cumAp)}</td><td>${brl(r.cumDiv)}</td><td>${brl(sc.Pessimista[i].V)}</td><td>${brl(sc.Otimista[i].V)}</td></tr>`).join('')}</table>`;
    const metas = [500, 1000, 2000, 3000, 5000, 10000];
    const fmt = (m) => m == null ? 'mais de 50 anos' : `${num(m / 12, 1)} anos (${anoIni + Math.floor((m - 1) / 12) + 1})`;
    $('#tInd').innerHTML = `<table><tr><th>Renda/mês</th><th>Patrimônio necessário (yield ${pct(v.dy, 1)})</th><th>Reinvestindo tudo</th><th>Em R$ de hoje</th><th>Gastando metade dos dividendos</th></tr>
      ${metas.map((m) => `<tr><td>${brl(m)}</td><td>${brl(m * 12 / v.dy)}</td>
        <td>${fmt(mesesAteMeta({ V0: C.V0, ret: v.ret, dy: v.dy, aporte: v.aporte, meta: m }))}</td>
        <td>${fmt(mesesAteMeta({ V0: C.V0, ret: v.ret, dy: v.dy, aporte: v.aporte, meta: m, inflReal: v.infl }))}</td>
        <td>${fmt(mesesAteMeta({ V0: C.V0, ret: v.ret, dy: v.dy, aporte: v.aporte, meta: m, reinv: 0.5 }))}</td></tr>`).join('')}</table>`;
  };
  $('#bProj').onclick = roda; roda();
}

// ---------------------------------------------------------------- MONTE CARLO
function mc() {
  const cfg = ST.config;
  const p = { aporte: cfg.aporte ?? 2000, ret: cfg.mc_ret ?? +(C.TIR * 100).toFixed(1), dy: cfg.dy ?? +(C.dy * 100).toFixed(1), anos: cfg.anos ?? 10, N: cfg.mc_n ?? 10000, infl: (cfg.inflacao ?? 0.045) * 100 };
  main.innerHTML = `<h1>Monte Carlo</h1>
  <p class="lead">Milhares de futuros possíveis: o simulador sorteia blocos de 6 meses dos retornos mensais reais da sua carteira (pesos de hoje, abr/2021 até o último mês completo), ajustados para que o retorno médio seja o escolhido. Mostra a faixa provável, não uma previsão.</p>
  <div class="card controles">
    <label>Aporte mensal (R$)<input id="mA" type="number" step="100" value="${p.aporte}"></label>
    <label>Retorno médio a.a. (%)<input id="mR" type="number" step="0.1" value="${p.ret}"></label>
    <label>Yield a.a. (%)<input id="mY" type="number" step="0.1" value="${p.dy}"></label>
    <label>Anos<input id="mN" type="number" min="1" max="30" value="${p.anos}"></label>
    <label>Inflação a.a. (%)<input id="mI" type="number" step="0.1" value="${p.infl}"></label>
    <label>Trajetórias<select id="mT">${[2000, 10000, 20000].map((n) => `<option ${n == p.N ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
    <button class="btn" id="bMC">Simular</button>
  </div>
  <div id="mcOut"></div>`;
  const roda = () => {
    if (!RISCO?.port?.length) { $('#mcOut').innerHTML = '<div class="aviso">Sem retornos mensais para simular.</div>'; return; }
    const v = { aporte: +$('#mA').value, ret: +$('#mR').value / 100, dy: +$('#mY').value / 100, anos: +$('#mN').value, infl: +$('#mI').value / 100, N: +$('#mT').value };
    Object.assign(ST.config, { mc_ret: v.ret * 100, mc_n: v.N }); salvar(ST);
    const anoIni = +C.ref.slice(0, 4);
    const R = monteCarlo({ base: RISCO.port, V0: C.V0, alvo: v.ret, aporte: v.aporte, dy: v.dy, anos: v.anos, N: v.N, infl: v.infl, anoIni });
    const L = R.anos.length - 1;
    $('#mcOut').innerHTML = `<div class="grid g4">
      ${kpi(`Mediana ${R.anos[L]}`, kbrl(R.Vp[50][L]), `${kbrl(R.Vrp[50][L])} em R$ de hoje`)}
      ${kpi('80% dos cenários entre', `${kbrl(R.Vp[10][L])} – ${kbrl(R.Vp[90][L])}`, 'percentis 10 e 90')}
      ${kpi('Renda/mês mediana', brl(R.Rp[50][L]), `no último ano · ${brl(R.Rp[50][L] / Math.pow(1 + v.infl, v.anos))} em R$ de hoje`)}
      ${kpi('Chance de terminar abaixo do aportado', pct(R.pAbaixoAportado, 1), `aportado ${kbrl(R.aportado)}`)}</div>
      <div class="card"><h2>Faixas de patrimônio</h2><div class="graf alto"><canvas id="gMC"></canvas></div></div>
      <div class="grid g2"><div class="card"><h2>Chance da renda (em R$ de hoje) atingir a meta</h2><div class="graf"><canvas id="gMet"></canvas></div></div>
      <div class="card"><h2>Riscos no caminho</h2><table>
        <tr><td>Maior queda no caminho (mediana)</td><td>${pct(R.mdd[50], 1)}</td></tr>
        <tr><td>Maior queda (1 em cada 10 cenários)</td><td>${pct(R.mdd[10], 1)}</td></tr>
        <tr><td>Retorno anual: P10 / mediana / P90</td><td>${pct(R.anual[10], 1)} / ${pct(R.anual[50], 1)} / ${pct(R.anual[90], 1)}</td></tr>
      </table></div></div>
      <div class="card"><div class="tabela"><table><tr><th>Ano</th><th>P10</th><th>P25</th><th>Mediana</th><th>P75</th><th>P90</th><th>Mediana (R$ de hoje)</th><th>Renda/mês mediana</th>${[1000, 2000, 3000, 5000].map((m) => `<th>Chance ${kbrl(m)}/mês</th>`).join('')}</tr>
        ${R.anos.map((y, i) => `<tr><td>${y}</td>${[10, 25, 50, 75, 90].map((q) => `<td>${brl(R.Vp[q][i])}</td>`).join('')}<td>${brl(R.Vrp[50][i])}</td><td>${brl(R.Rp[50][i])}</td>${[1000, 2000, 3000, 5000].map((m) => `<td>${pct(R.metas[m][i], 0)}</td>`).join('')}</tr>`).join('')}</table></div></div>`;
    grafico('gMC', { type: 'line', data: { labels: R.anos, datasets: [
      { label: 'P90', data: R.Vp[90], borderColor: 'transparent', backgroundColor: 'rgba(127,149,189,.25)', fill: '+4', pointRadius: 0 },
      { label: 'P75', data: R.Vp[75], borderColor: 'transparent', backgroundColor: 'rgba(47,75,124,.25)', fill: '+2', pointRadius: 0 },
      { label: 'Mediana', data: R.Vp[50], borderColor: COR.azul, borderWidth: 2.5, pointRadius: 0 },
      { label: 'P25', data: R.Vp[25], borderColor: 'transparent', pointRadius: 0 },
      { label: 'P10', data: R.Vp[10], borderColor: 'transparent', pointRadius: 0 },
      { label: 'Total aportado', data: R.anos.map((_, i) => C.V0 + v.aporte * 12 * (i + 1)), borderColor: COR.vermelho, borderDash: [3, 3], pointRadius: 0 }] },
      options: { scales: { y: eixoR$ }, plugins: { ...tip$, legend: { labels: { filter: (i) => !['P25', 'P10'].includes(i.text) } } } } });
    grafico('gMet', { type: 'line', data: { labels: R.anos, datasets: [1000, 2000, 3000, 5000].map((m, k) => ({ label: brl(m) + '/mês', data: R.metas[m].map((x) => x * 100), borderColor: PALETA[k], pointRadius: 2 })) },
      options: { scales: { y: { min: 0, max: 100, ticks: { callback: (x) => x + '%' } } } } });
  };
  $('#bMC').onclick = () => { $('#mcOut').innerHTML = '<div class="nota">Simulando…</div>'; setTimeout(roda, 20); };
  roda();
}

// ---------------------------------------------------------------- MÉTODOS
function metodos() {
  const acoes = C.ativos.filter((a) => a.cls === 'Ação').map((a) => a.t);
  const comHist = acoes.filter((t) => HIST.ativos[t]);
  const semHist = acoes.filter((t) => !HIST.ativos[t]);
  const excl = new Set(ST.config.excluir_metodos || []);
  const K = ST.config.metodos_por_aporte || 5;
  const valor = ST.config.aporte_metodos ?? 20000;
  const univ = comHist.filter((t) => !excl.has(t));
  const px = Object.fromEntries(C.ativos.map((a) => [a.t, a.px]));
  const D = prepararHistorico(HIST, univ, px);
  const res = simularTodos(D, K);
  const hoje = escolhasHoje(D, K);
  const ordem = Object.keys(res).sort((a, b) => res[b].V - res[a].V);
  const ordMet = ordem.filter((m) => METODOS.includes(m));
  const alloc = Object.fromEntries(ordMet.map((m) => [m, dividir(valor, hoje[m], px)]));
  const cont = {}; for (const m of ordMet) for (const t of hoje[m]) cont[t] = (cont[t] || 0) + 1;
  const totC = soma(Object.values(cont));
  const consAl = {}; let consLeft = valor;
  for (const [t, c] of Object.entries(cont)) { consAl[t] = Math.floor(valor * c / totC / px[t]); consLeft -= consAl[t] * px[t]; }
  const linhas = [...univ].sort((a, b) => (cont[b] || 0) - (cont[a] || 0));
  main.innerHTML = `<h1>Métodos de seleção</h1>
  <p class="lead">Os 14 métodos do Anexo B aplicados só às suas ações. Simulação de 2017 a 2026 com R$ 2 mil por mês (R$ 24 mil por ano), cada método comprando as ${K} melhores do ano anterior, sem vendas; se nenhuma se qualifica, o dinheiro vai para o CDI. Depois, o que cada método compraria hoje.</p>
  <div class="card controles">
    <div><div class="nota" style="margin:0 0 4px">Ações que entram (desmarque para excluir, ex.: Santander)</div><div class="chips">${comHist.map((t) => `<label><input type="checkbox" class="cbx" value="${t}" ${excl.has(t) ? '' : 'checked'}> ${t}</label>`).join('')}</div></div>
    <label>Ações por método<input id="kM" type="number" min="1" max="10" value="${K}"></label>
    <label>Aporte de hoje (R$)<input id="vM" type="number" step="500" value="${valor}"></label>
    <button class="btn" id="bM">Recalcular</button>
  </div>
  ${semHist.length ? `<div class="aviso">Sem histórico de fundamentos para ${semHist.join(', ')}; essas ações ficam fora dos métodos.</div>` : ''}
  <div class="grid g2">
  <div class="card"><h2>Quanto cada método teria rendido (2017–2026)</h2><div class="graf alto"><canvas id="gMet"></canvas></div></div>
  <div class="card"><h2>Resultado</h2><div class="tabela"><table><tr><th>Método</th><th>Patrimônio</th><th>TIR</th><th>vs CDI</th></tr>
    ${ordem.map((m) => `<tr class="${['CDI', 'Ibovespa', 'Igual em todas'].includes(m) ? 'cinza' : ''}"><td title="${esc(REGRAS[m] || '')}">${m}</td><td>${brl(res[m].V)}</td><td>${pct(res[m].tir, 1)}</td><td class="${res[m].V > res.CDI.V ? 'pos' : 'neg'}">${brl(res[m].V - res.CDI.V)}</td></tr>`).join('')}
  </table></div><div class="nota">Aportado: ${brl(res.CDI.aportado)}. Passe o mouse no nome para ver a regra.</div></div></div>
  <div class="card"><h2>Se você colocasse ${brl(valor)} hoje: quantidade de ações por método</h2><div class="tabela"><table>
    <tr><th>Ação</th><th>Cotação</th>${ordMet.map((m) => `<th title="${esc(REGRAS[m])}">${m}</th>`).join('')}<th>Consenso</th></tr>
    ${linhas.map((t) => `<tr><td><b>${t}</b></td><td>${brl(px[t], 2)}</td>${ordMet.map((m) => `<td>${alloc[m].al[t] || '—'}</td>`).join('')}<td><b>${consAl[t] || '—'}</b></td></tr>`).join('')}
    ${[...excl].filter((t) => comHist.includes(t)).map((t) => `<tr class="cinza"><td>${t}</td><td>${brl(px[t], 2)}</td>${ordMet.map(() => '<td>fora</td>').join('')}<td>fora</td></tr>`).join('')}
    <tr class="total"><td>Sobra</td><td></td>${ordMet.map((m) => `<td>${brl(alloc[m].left)}</td>`).join('')}<td>${brl(consLeft)}</td></tr>
    <tr><td>TIR 2017–26</td><td></td>${ordMet.map((m) => `<td>${pct(res[m].tir, 1)}</td>`).join('')}<td></td></tr>
  </table></div><div class="nota">Métodos em ordem do resultado da simulação. Consenso: divide o valor em proporção ao número de métodos que escolhem cada ação. Dados de 2025 (último ano fechado), cotação de hoje e alta de 2026 até novembro para os métodos de tendência. O histórico anual (data/historico.json) precisa ser atualizado uma vez por ano, depois dos balanços de dezembro.</div></div>
  <div class="card"><h2>Regras</h2><table>${METODOS.map((m) => `<tr><td>${m}</td><td class="esq" style="white-space:normal">${REGRAS[m]}</td></tr>`).join('')}</table>
  <div class="nota">Fontes do histórico: ${esc(HIST.fonte)}. Resultados passados não garantem os futuros.</div></div>`;
  const top = ordem;
  grafico('gMet', { type: 'bar', data: { labels: top, datasets: [{ label: 'Patrimônio', data: top.map((m) => res[m].V), backgroundColor: top.map((m) => m === 'CDI' ? COR.vermelho : m === 'Ibovespa' ? COR.cinza : res[m].V > res.CDI.V ? COR.dourado : COR.azul2) }] },
    options: { indexAxis: 'y', scales: { x: eixoR$ }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => brl(c.parsed.x) } } } } });
  $('#bM').onclick = () => {
    ST.config.excluir_metodos = [...document.querySelectorAll('.cbx')].filter((c) => !c.checked).map((c) => c.value);
    ST.config.metodos_por_aporte = Math.max(1, +$('#kM').value || 5); ST.config.aporte_metodos = +$('#vM').value || 0;
    salvar(ST); metodos();
  };
}

// ---------------------------------------------------------------- DADOS
function dados() {
  const manuais = ST.movs.map((x, i) => [x, i]).filter(([x]) => x.origem === 'manual');
  const ult = ST.movs.map((x, i) => [x, i]).sort((a, b) => (a[0].d < b[0].d ? 1 : -1)).slice(0, 40);
  const acoes = C?.ativos?.filter((a) => a.cls === 'Ação').map((a) => a.t) || [];
  const fundT = [...new Set([...acoes, ...Object.keys(ST.fundamentos).filter((t) => ST.fundamentos[t].lpa != null)])].sort();
  main.innerHTML = `<h1>Dados</h1>
  <div id="msg"></div>
  <div class="grid g2">
    <div class="card"><h2>1. Extratos da B3</h2>
      <div class="drop" id="drop">Arraste aqui os arquivos Excel de <b>Movimentação</b> da Área do Investidor (pode ser vários de uma vez) ou clique para escolher.<input type="file" id="fB3" accept=".xlsx,.xls" multiple hidden></div>
      <div class="nota">B3 › Área do Investidor › Extratos › Movimentação › escolha o período › baixar em Excel. Arquivos repetidos ou com períodos sobrepostos não duplicam nada.</div></div>
    <div class="card"><h2>2. Cotações</h2>
      <p class="nota" style="margin-top:0">Busca as cotações do dia pela brapi.dev (precisa do token configurado na Vercel).</p>
      <button class="btn" id="bCot">Atualizar cotações</button> <span class="nota">${esc(fontePrecos())}</span></div>
  </div>
  <div class="grid g2">
    <div class="card"><h2>Lançamento manual</h2><p class="nota" style="margin-top:0">Para compras e proventos de hoje que ainda não aparecem no extrato. Quando o extrato da B3 chegar, o lançamento manual é trocado pelo oficial.</p>
      <div class="controles">
        <label>Data<input id="mD" type="date" value="${hojeISO()}"></label>
        <label>Tipo<select id="mT"><option>Compra</option><option>Venda</option><option>Dividendo</option><option>Juros Sobre Capital Próprio</option><option>Rendimento</option></select></label>
        <label>Ticker<input id="mK" placeholder="BBSE3" style="width:90px"></label>
        <label>Quantidade<input id="mQ" type="number" step="1"></label>
        <label>Valor total (R$)<input id="mV" type="number" step="0.01"></label>
        <button class="btn" id="bMan">Adicionar</button></div>
      ${manuais.length ? `<table><tr><th>Data</th><th>Tipo</th><th>Ativo</th><th>Qtd.</th><th>Valor</th><th></th></tr>${manuais.map(([x, i]) => `<tr><td>${dataBR(x.d)}</td><td>${x.mov === 'Transferência - Liquidação' ? (x.io === 'Credito' ? 'Compra' : 'Venda') : esc(x.mov)}</td><td>${x.tk}</td><td>${num(x.q)}</td><td>${brl(x.v, 2)}</td><td><button class="btn sec" data-del="${i}">remover</button></td></tr>`).join('')}</table>` : ''}
    </div>
    <div class="card"><h2>Backup</h2><p class="nota" style="margin-top:0">Os dados ficam só neste navegador. Exporte um backup de vez em quando e use-o para abrir a carteira em outro aparelho.</p>
      <div class="controles"><button class="btn" id="bExp">Exportar backup</button>
      <button class="btn sec" id="bImp">Importar backup</button><input type="file" id="fImp" accept=".json" hidden>
      <button class="btn perigo" id="bDel">Apagar tudo deste navegador</button></div>
      <div class="nota">${ST.movs.length} movimentações · ${ST.ajustes.length} ajustes · ${Object.keys(ST.fundamentos).length} ativos com fundamentos.</div></div>
  </div>
  <div class="card"><h2>Fundamentos (para Onde aportar)</h2><p class="nota" style="margin-top:0">Valores da sua planilha (aba Dados e Preço teto Bazin adaptado). Atualize quando a planilha mudar. Para incluir outra ação, digite o ticker na última linha.</p>
    <div class="tabela"><table id="tFund"><tr><th>Ação</th><th class="esq">Setor</th><th>LPA estimado</th><th>VPA</th><th>P/L médio</th><th>Dividendo/ação projetado</th><th>Preço-teto (Dados)</th><th>Preço-teto Bazin</th></tr>
      ${[...fundT, ''].map((t) => { const f = ST.fundamentos[t] || {}; return `<tr data-t="${t}"><td>${t ? `<b>${t}</b>` : '<input data-k="novo" placeholder="novo" style="width:80px">'}</td>
        <td class="esq"><input data-k="setor" value="${esc(f.setor || '')}" style="width:150px;text-align:left"></td>
        ${['lpa', 'vpa', 'plm', 'dpa', 'teto_dados', 'teto_bazin'].map((k) => `<td><input data-k="${k}" type="number" step="0.01" value="${f[k] != null ? +(+f[k]).toFixed(4) : ''}"></td>`).join('')}</tr>`; }).join('')}
    </table></div><button class="btn" id="bFund" style="margin-top:10px">Salvar fundamentos</button></div>
  <div class="grid g2">
    <div class="card"><h2>Cotações manuais</h2><p class="nota" style="margin-top:0">Use se a busca automática falhar. Vale até a próxima atualização.</p>
      <div class="tabela" style="max-height:360px"><table id="tPx"><tr><th>Ativo</th><th>Cotação</th><th>Data</th></tr>
      ${(C?.ativos || []).map((a) => `<tr data-t="${a.t}"><td>${a.t}</td><td><input type="number" step="0.01" value="${(+a.px).toFixed(2)}"></td><td>${dataBR(ST.precos[a.t]?.data)}</td></tr>`).join('')}</table></div>
      <button class="btn" id="bPx" style="margin-top:10px">Salvar cotações</button></div>
    <div class="card"><h2>Ajustes</h2><p class="nota" style="margin-top:0">Eventos que o extrato da B3 não traz com valor (subscrições pagas, cotas recebidas em cisão) ou lançamentos a ignorar.</p>
      <table>${ST.ajustes.map((a, i) => `<tr><td class="esq" style="white-space:normal">${esc(a.tipo)} · ${a.tk} · ${dataBR(a.d)}${a.q ? ` · ${a.q} un.` : ''}${a.v ? ` · ${brl(a.v, 2)}` : ''}<br><span class="nota">${esc(a.obs || '')}</span></td><td><button class="btn sec" data-aj="${i}">remover</button></td></tr>`).join('')}</table>
      <div class="controles" style="margin-top:10px">
        <label>Tipo<select id="aT"><option value="subscricao">subscrição paga</option><option value="entrada">entrada sem custo</option><option value="ignorar">ignorar lançamento</option><option value="custo_bonificacao">custo de bonificação (R$/ação)</option></select></label>
        <label>Data<input id="aD" type="date"></label><label>Ticker<input id="aK" style="width:80px"></label>
        <label>Qtd.<input id="aQ" type="number" style="width:80px"></label><label>Valor (R$)<input id="aV" type="number" step="0.01" style="width:90px"></label>
        <label>Movimentação (p/ ignorar)<input id="aM" placeholder="Cisão" style="width:110px"></label>
        <button class="btn" id="bAj">Adicionar</button></div></div>
  </div>
  ${C?.bonifs?.length ? `<div class="card"><h2>Bonificações</h2><p class="nota" style="margin-top:0">A empresa informa um custo por ação bonificada, que entra no preço médio e no imposto de renda. O extrato da B3 não traz esse valor.</p>
    <table id="tBon"><tr><th>Ativo</th><th>Data</th><th>Ações recebidas</th><th>Custo atribuído por ação (R$)</th><th>Custo total</th></tr>
    ${C.bonifs.map((b) => `<tr data-t="${b.t}" data-d="${b.d}"><td>${b.t}</td><td>${dataBR(b.d)}</td><td>${num(b.q, b.q % 1 ? 2 : 0)}</td><td><input type="number" step="0.0001" value="${b.custoUnit ?? ''}" placeholder="informe"></td><td>${b.custoUnit != null ? brl(b.custoUnit * b.q, 2) : '—'}</td></tr>`).join('')}</table>
    <button class="btn" id="bBon" style="margin-top:10px">Salvar custos</button></div>` : ''}
  <div class="card"><h2>Últimas movimentações</h2><div class="tabela" style="max-height:420px"><table><tr><th>Data</th><th class="esq">Movimentação</th><th>Ativo</th><th>Qtd.</th><th>Valor</th><th class="esq">Origem</th></tr>
    ${ult.map(([x]) => `<tr><td>${dataBR(x.d)}</td><td class="esq">${x.io === 'Debito' ? '↓ ' : ''}${esc(x.mov)}</td><td>${x.tk}</td><td>${num(x.q, x.q % 1 ? 2 : 0)}</td><td>${brl(x.v, 2)}</td><td class="esq">${x.origem === 'manual' ? 'manual' : 'B3'}</td></tr>`).join('')}
  </table></div></div>`;

  const msg = (h, ok = true) => { $('#msg').innerHTML = `<div class="${ok ? 'ok' : 'aviso'}">${h}</div>`; window.scrollTo(0, 0); };
  const drop = $('#drop'), fB3 = $('#fB3');
  drop.onclick = () => fB3.click();
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  const processa = async (files) => {
    let add = 0, troc = 0, ign = 0; const nomes = [];
    try {
      for (const f of files) {
        const r = await lerArquivoB3(f); const j = juntarMovs(ST.movs, r.movs);
        ST.movs = j.movs; add += j.adicionados; troc += j.trocados; ign += r.ignorados.length; nomes.push(`${f.name} (${r.movs.length})`);
      }
      salvar(ST); recalcular(); await carregarCDI();
      msg(`Lidos: ${nomes.join(', ')}.<br><b>${add}</b> movimentações novas${troc ? `, ${troc} lançamentos manuais trocados pelos da B3` : ''}${ign ? `, ${ign} linhas ignoradas (Tesouro, CDB ou similares)` : ''}.`);
      dadosRefresh();
    } catch (e) { msg(esc(e.message), false); }
  };
  drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); processa([...e.dataTransfer.files]); };
  fB3.onchange = () => processa([...fB3.files]);
  $('#bCot').onclick = async () => { $('#bCot').textContent = 'Buscando…'; const r = await atualizarCotacoes(); msg(r.html, r.ok); dadosRefresh(); };
  $('#bMan').onclick = () => {
    const tipo = $('#mT').value, tk = $('#mK').value.trim().toUpperCase(), q = +$('#mQ').value, v = +$('#mV').value, d = $('#mD').value;
    if (!tk || !v || !d) return msg('Preencha data, ticker e valor.', false);
    const compraVenda = tipo === 'Compra' || tipo === 'Venda';
    ST.movs.push({ io: tipo === 'Venda' ? 'Debito' : 'Credito', d, mov: compraVenda ? 'Transferência - Liquidação' : tipo, tk, prod: tk, inst: 'manual', q: q || 0, p: q ? v / q : null, v, origem: 'manual' });
    salvar(ST); recalcular(); msg(`${tipo} de ${tk} adicionada.`); dadosRefresh();
  };
  document.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => { ST.movs.splice(+b.dataset.del, 1); salvar(ST); recalcular(); dadosRefresh(); });
  document.querySelectorAll('[data-aj]').forEach((b) => b.onclick = () => { ST.ajustes.splice(+b.dataset.aj, 1); salvar(ST); recalcular(); dadosRefresh(); });
  $('#bAj').onclick = () => {
    const a = { tipo: $('#aT').value, d: $('#aD').value, tk: $('#aK').value.trim().toUpperCase(), q: +$('#aQ').value || 0, v: +$('#aV').value || 0, mov: $('#aM').value.trim() || undefined };
    if (!a.d || !a.tk) return msg('Preencha data e ticker do ajuste.', false);
    ST.ajustes.push(a); salvar(ST); recalcular(); dadosRefresh();
  };
  $('#bExp').onclick = () => exportar(ST);
  $('#bImp').onclick = () => $('#fImp').click();
  $('#fImp').onchange = async () => {
    try {
      const obj = JSON.parse(await $('#fImp').files[0].text());
      const modo = ST.movs.length && !confirm('Substituir tudo pelo backup? (Cancelar = juntar as movimentações com as atuais)') ? 'juntar' : 'substituir';
      ST = importarBackup(ST, obj, modo); salvar(ST); recalcular(); await carregarCDI();
      msg(`Backup importado (${ST.movs.length} movimentações).`); dadosRefresh();
    } catch (e) { msg('Não consegui ler o backup: ' + esc(e.message), false); }
  };
  $('#bDel').onclick = () => { if (confirm('Apagar todos os dados deste navegador? Exporte um backup antes.')) { apagarTudo(); ST = VAZIO(); recalcular(); dadosRefresh(); } };
  $('#bFund').onclick = () => {
    for (const tr of document.querySelectorAll('#tFund tr[data-t]')) {
      let t = tr.dataset.t;
      if (!t) { t = tr.querySelector('[data-k=novo]').value.trim().toUpperCase(); if (!t) continue; }
      const f = ST.fundamentos[t] = { ...(ST.fundamentos[t] || {}) };
      f.setor = tr.querySelector('[data-k=setor]').value.trim() || f.setor;
      for (const k of ['lpa', 'vpa', 'plm', 'dpa', 'teto_dados', 'teto_bazin']) { const v = tr.querySelector(`[data-k=${k}]`).value; f[k] = v === '' ? null : +v; }
    }
    salvar(ST); recalcular(); msg('Fundamentos salvos.'); dadosRefresh();
  };
  if ($('#bBon')) $('#bBon').onclick = () => {
    for (const tr of document.querySelectorAll('#tBon tr[data-t]')) {
      const t = tr.dataset.t, d = tr.dataset.d, v = tr.querySelector('input').value;
      ST.ajustes = ST.ajustes.filter((a) => !(a.tipo === 'custo_bonificacao' && a.tk === t && a.d === d));
      if (v !== '') ST.ajustes.push({ tipo: 'custo_bonificacao', tk: t, d, v: +v, obs: 'Custo atribuído por ação bonificada' });
    }
    salvar(ST); recalcular(); msg('Custos de bonificação salvos.'); dadosRefresh();
  };
  $('#bPx').onclick = () => {
    for (const tr of document.querySelectorAll('#tPx tr[data-t]')) {
      const t = tr.dataset.t, v = +tr.querySelector('input').value;
      if (v && Math.abs(v - (ST.precos[t]?.px ?? 0)) > 1e-9) ST.precos[t] = { px: v, data: hojeISO(), fonte: 'manual' };
    }
    salvar(ST); recalcular(); msg('Cotações salvas.'); dadosRefresh();
  };
}
function dadosRefresh() { const m = $('#msg')?.innerHTML; dados(); if (m) $('#msg').innerHTML = m; }

const INDICES = ['^BVSP', 'BOVA11', 'XFIX11'];
async function atualizarCotacoes() {
  const ts = C.ativos.map((a) => a.t);
  const hoje = hojeISO();
  ST.histPx = ST.histPx || {};
  // migração da versão anterior (cotações guardadas por dia)
  if (ST.historicoPrecos) { for (const [d, o] of Object.entries(ST.historicoPrecos)) for (const [t, p] of Object.entries(o)) (ST.histPx[t] = ST.histPx[t] || {})[d] = p; delete ST.historicoPrecos; }
  let html = '', ok = true;
  try {
    const [rc, rh] = await Promise.all([fetch('/api/cotacoes?t=' + [...ts, '^BVSP', 'XFIX11'].join(',')), fetch('/api/historico?t=' + [...ts, ...INDICES].join(','))]);
    const j = await rc.json();
    if (!rc.ok) throw new Error(j.erro || 'HTTP ' + rc.status);
    const okT = [], falha = [];
    for (const [t, q] of Object.entries(j.cotacoes)) {
      if (q.px == null) { if (!INDICES.includes(t)) falha.push(`${t} (${q.erro})`); continue; }
      const d = q.hora ? q.hora.slice(0, 10) : hoje;
      (ST.histPx[t] = ST.histPx[t] || {})[d] = q.px;
      if (INDICES.includes(t)) continue;
      ST.precos[t] = { px: q.px, variacao: q.variacao, data: d, fonte: 'brapi.dev' }; okT.push(t);
    }
    html = `${okT.length} cotações atualizadas.${falha.length ? `<br>Sem cotação: ${esc(falha.join(', '))}. Corrija em Cotações manuais.` : ''}`;
    ok = !falha.length;
    try {
      const h = await rh.json();
      if (!rh.ok) throw new Error(h.erro || 'HTTP ' + rh.status);
      let nh = 0; const fh = [];
      for (const [t, o] of Object.entries(h.historico)) { if (o.px) { ST.histPx[t] = { ...(ST.histPx[t] || {}), ...o.px }; nh++; } else fh.push(t); }
      html += `<br>Histórico de 3 meses: ${nh} ativos${fh.length ? ` (sem histórico: ${esc(fh.join(', '))})` : ''}.`;
    } catch (e) { html += `<br>Histórico de 3 meses indisponível (${esc(e.message)}); as séries mensais seguem pelas cotações diárias guardadas.`; }
  } catch (e) {
    return { ok: false, html: `Não consegui buscar as cotações: ${esc(e.message)}. Se você abriu o site direto do computador (sem a Vercel), a busca não funciona; use as Cotações manuais.` };
  }
  // guarda no máximo ~3 anos de preços diários por ativo
  for (const t of Object.keys(ST.histPx)) { const ds = Object.keys(ST.histPx[t]).sort(); for (const d of ds.slice(0, Math.max(0, ds.length - 800))) delete ST.histPx[t][d]; }
  salvar(ST); recalcular();
  return { ok, html };
}

// ---------------------------------------------------------------- início
(async () => {
  main.innerHTML = '<div class="nota">Carregando…</div>';
  try { await carregarDados(); } catch { main.innerHTML = '<div class="aviso">Não consegui carregar os arquivos de dados (pasta data). Abra o site pela Vercel ou por um servidor local.</div>'; return; }
  recalcular();
  mudarAba(aba);
  if (C.ativos.length) {
    await carregarCDI(); if (aba === 'painel') render();
    // atualiza cotações automaticamente uma vez por dia
    const ultima = Object.values(ST.precos).map((p) => p.data).sort().pop();
    if (ultima !== hojeISO() && location.protocol.startsWith('http') && !/^(localhost|127\.)/.test(location.hostname)) {
      const r = await atualizarCotacoes(); if (r.ok && ['painel', 'onde'].includes(aba)) render();
    }
  }
})();
