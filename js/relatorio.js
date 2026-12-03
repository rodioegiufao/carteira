// Relatório completo em PDF: monta as páginas, desenha os gráficos e abre a impressão do navegador ("Salvar como PDF").
import { brl, kbrl, pct, num, dataBR, mesBR, soma, esc, hojeISO, MESES } from './lib.js';
import { concentracao, quedas, volAnual, diagnostico } from './analise.js';
import { ondeAportar } from './onde.js';
import { projetar, mesesAteMeta, monteCarlo } from './proj.js';
import { METODOS, REGRAS, prepararHistorico, simularTodos, escolhasHoje, dividir } from './metodos.js';
import { compararBench } from './historico.js';

export const SECOES = [
  ['resumo', 'Resumo executivo'], ['posicoes', 'Posições e resultado'], ['diversificacao', 'Diversificação e concentração'],
  ['rentabilidade', 'Rentabilidade e comparação'], ['proventos', 'Proventos'], ['risco', 'Risco'],
  ['onde', 'Onde aportar'], ['projecoes', 'Projeções até o horizonte'], ['montecarlo', 'Monte Carlo'],
  ['metodos', 'Métodos de seleção'], ['ativos', 'Ficha por ativo'], ['diagnostico', 'Diagnóstico'], ['metodologia', 'Premissas, fontes e metodologia'],
];

const AZ = '#13233f', OURO = '#c9a227', PAL = ['#13233f', '#c9a227', '#4f74b3', '#8fa6cc', '#2e8b74', '#b35c3a', '#7b5ea7', '#9aa3b2', '#5d6b85', '#d8b84a'];
const VERDE = '#12805c', VERM = '#c2352b';

export async function gerarRelatorio(ctx, escolhidas) {
  const { ST, C, RISCO, EVO, SER, CDI, IPCA, HP, MENSAL, HIST, bench } = ctx;
  const el = document.getElementById('relatorio');
  const figs = [];
  let nfig = 0;
  const fig = (cfg, alt = 300, leg = '') => { const id = `rf${++nfig}`; figs.push([id, cfg]); return `<div class="fig"><canvas id="${id}" width="1500" height="${alt * 2}" style="width:100%;height:auto"></canvas>${leg ? `<div class="leg">Figura ${nfig}. ${leg}</div>` : ''}</div>`; };
  const tabela = (cab, linhas, pe = null) => `<table><thead><tr>${cab.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.map((l) => `<tr>${l.map((c) => (typeof c === 'string' && c.startsWith('<td') ? c : `<td>${c}</td>`)).join('')}</tr>`).join('')}</tbody>${pe ? `<tfoot><tr>${pe.map((c) => `<td>${c}</td>`).join('')}</tr></tfoot>` : ''}</table>`;
  const s = (v, d = 1) => `<td class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${pct(v, d, true)}</td>`;
  const box = (t, itens) => `<div class="box"><h4>${t}</h4><ul>${itens.filter(Boolean).map((i) => `<li>${i}</li>`).join('')}</ul></div>`;
  const kp = (pares) => `<div class="kp">${pares.map(([a, b]) => `<div><small>${a}</small><b>${b}</b></div>`).join('')}</div>`;
  const eixo$ = { ticks: { callback: (v) => kbrl(v) } };
  const base = (o = {}) => ({ responsive: false, animation: false, devicePixelRatio: 1, plugins: { legend: { position: 'bottom', labels: { boxWidth: 14, font: { size: 20 } } } }, scales: {}, ...o });
  const fonte22 = { ticks: { font: { size: 18 } } };

  const K = concentracao(C);
  const CB = EVO ? compararBench({ EVO, C, SER, CDI, IPCA, HP, MENSAL }) : null;
  const D = diagnostico({ ST, C, RISCO, EVO, SER, CDI, bench });
  const O = ondeAportar(C.ativos, ST.fundamentos || {}, RISCO?.beta || {}, ST.config.aporte_onde ?? ST.config.aporte ?? 2000);
  const ref = C.ref, anoIni = +ref.slice(0, 4);
  const A = [...C.ativos].sort((a, b) => b.valor - a.valor);
  const q = EVO ? quedas(EVO.idx) : null;
  const ibovVol = RISCO ? volAnual(RISCO.meses.map((k) => SER.series.IBOV?.[k])) : null;
  const sec = (id) => escolhidas.includes(id);
  const numSec = {}; let nsec = 0; for (const [id] of SECOES) if (sec(id)) numSec[id] = ++nsec;
  const cab = (id, sub = '') => `<div class="cap">Capítulo ${numSec[id]}</div><h1 class="t" id="r-${id}">${SECOES.find((x) => x[0] === id)[1]}</h1>${sub ? `<p class="fraco">${sub}</p>` : ''}`;
  let h = '';

  // ---------------- capa e sumário
  h += `<div class="capa"><div class="faixa"></div><div class="sub">RELATÓRIO DE GESTÃO PATRIMONIAL</div><h1>Carteira de<br>investimentos</h1>
    <div class="sub">Posição em ${dataBR(ref)} · ${C.ativos.length} ativos · histórico desde ${dataBR(C.inicio)}</div>
    <div class="kpis"><div><small>Patrimônio</small><b>${brl(C.V0)}</b></div><div><small>Ganho total</small><b>${brl(C.recon.ganho)}</b></div>
    <div><small>Retorno anual (TIR)</small><b>${pct(C.TIR, 2)}</b></div><div><small>Renda (12 meses)</small><b>${brl(C.l12tot / 12)}/mês</b></div></div>
    <div class="rodape-capa">Gerado em ${dataBR(hojeISO())} pelo site Minha carteira, com os extratos da B3 e as cotações disponíveis. Não é recomendação de investimento.</div></div>`;
  h += `<section class="cont" style="break-before:auto"><div class="cap">Conteúdo</div><h1 class="t">Sumário</h1><div class="sumario">${SECOES.filter(([id]) => sec(id)).map(([id, t]) => `<a href="#r-${id}"><span><span class="n">${numSec[id]}</span>${t}</span><span>›</span></a>`).join('')}</div>
    <p class="fonte" style="margin-top:14px">Clique em um item para ir ao capítulo. Valores em reais; percentuais ao ano quando indicado.</p></section>`;

  // ---------------- 1. resumo
  if (sec('resumo')) {
    const u = (b) => CB?.ultimo(CB.B[b]);
    const twr = EVO ? EVO.idx.at(-1) - 1 : null;
    h += `<section>${cab('resumo')}
      ${kp([['Patrimônio', brl(C.V0)], ['Capital próprio aplicado', brl(C.recon.capital)], ['Ganho total', brl(C.recon.ganho)], ['TIR (a.a.)', pct(C.TIR, 2)],
        ['CDI no mesmo fluxo', bench ? pct(bench.tir, 2) : '—'], ['Rentabilidade por cota', twr != null ? pct(twr, 1) : '—'], ['Renda 12 meses', brl(C.l12tot)], ['Yield 12 meses', pct(C.dy, 1)]])}
      <p>Desde ${dataBR(C.inicio)}, você colocou ${brl(C.recon.compras + C.recon.subs)} em compras, retirou ${brl(C.recon.vendas)} em vendas e recebeu ${brl(C.recon.prov)} em proventos. O capital próprio que segue aplicado é de ${brl(C.recon.capital)}, e a carteira vale ${brl(C.V0)}: um ganho de ${brl(C.recon.ganho)}, formado por ${brl(C.recon.naoReal)} de valorização das posições atuais, ${brl(C.recon.real)} de lucro em vendas e ${brl(C.recon.prov)} de proventos${C.recon.custoBonif ? ` (mais ${brl(C.recon.custoBonif)} de custo atribuído a bonificações)` : ''}.</p>
      <p>O retorno em reais, considerando as datas de cada aporte (TIR), é de ${pct(C.TIR, 2)} ao ano${bench ? `, contra ${pct(bench.tir, 2)} do CDI aplicado nas mesmas datas` : ''}. ${CB ? `Medida por cota, como os fundos, a carteira acumula ${pct(twr, 1)} (${pct(CB.anual(EVO.idx.at(-1)), 1)} ao ano)${u('Ibovespa') ? `, contra ${pct(u('Ibovespa')[0] - 1, 1)} do Ibovespa` : ''}${u('IPCA') ? ` e ${pct(u('IPCA')[0] - 1, 1)} de inflação` : ''}.` : ''}</p>
      <p>As cinco maiores posições somam ${pct(K.top5, 0)} do patrimônio e o setor financeiro, ${pct(K.fin, 0)}. Nos últimos 12 meses a carteira pagou ${brl(C.l12tot)} (${brl(C.l12tot / 12)} por mês, yield de ${pct(C.dy, 1)}).${RISCO ? ` A volatilidade anual com os pesos de hoje é de ${pct(RISCO.volCarteira, 1)}${ibovVol ? ` (Ibovespa: ${pct(ibovVol, 1)})` : ''}.` : ''}</p>
      ${EVO ? fig({ type: 'line', data: { labels: EVO.meses.map(mesBR), datasets: [
        { label: 'Patrimônio', data: EVO.V, borderColor: AZ, backgroundColor: 'rgba(19,35,63,.08)', fill: true, pointRadius: 0, borderWidth: 3 },
        { label: 'Dinheiro colocado (compras − vendas)', data: EVO.aplicado, borderColor: OURO, pointRadius: 0, stepped: true, borderWidth: 3 }] },
        options: base({ scales: { y: { ticks: { callback: (v) => kbrl(v), font: { size: 18 } } }, x: fonte22 } }) }, 240, 'Patrimônio no fim de cada mês contra o dinheiro líquido colocado.') : ''}
      ${box('Principais conclusões', [
        ...D.filter((d) => d.nivel !== 'ok').slice(0, 5).map((d) => `<b>${esc(d.titulo)}.</b> ${esc(d.texto)}`),
        Object.keys(O.alloc).length ? `<b>Próximo aporte pela regra:</b> ${Object.entries(O.alloc).map(([t, n]) => `${n} ${t}`).join(', ')}.` : '<b>Próximo aporte:</b> nenhuma ação passa na regra de preço hoje.',
      ])}</section>`;
  }

  // ---------------- 2. posições
  if (sec('posicoes')) {
    const r = C.recon;
    h += `<section>${cab('posicoes')}
      <h3>Posição atual</h3>${tabela(['Ativo', 'Classe', 'Setor', 'Qtd.', 'Preço médio', 'Cotação', 'Valor', 'Peso', 'Valoriz.', 'Proventos', 'Resultado', 'Yield 12m'],
        A.map((a) => [`<b>${a.t}</b>`, a.cls, esc(a.setor), num(a.qtd, a.qtd % 1 ? 2 : 0), brl(a.pm, 2), brl(a.px, 2), brl(a.valor), pct(a.peso), s(a.valorizPct, 0), brl(a.provHist), `<td class="${a.resultado >= 0 ? 'pos' : 'neg'}">${brl(a.resultado)}</td>`, pct(a.dyL12)]),
        ['Total', '', '', '', '', '', brl(C.V0), '100%', '', brl(soma(A.map((a) => a.provHist))), brl(soma(A.map((a) => a.resultado))), pct(C.dy)])}
      <p class="fonte">Resultado = valorização sobre o preço médio + proventos recebidos + lucro de vendas parciais do ativo. Cotações de ${dataBR(A.map((a) => a.pxData).filter(Boolean).sort().pop())}.</p>
      <div class="duas"><div><h3>Reconciliação</h3>${tabela(['Componente', 'R$'], [
        ['Compras', brl(r.compras, 2)], ...(r.subs ? [['Subscrições', brl(r.subs, 2)]] : []), ['(−) Vendas', brl(-r.vendas, 2)], ['(−) Proventos', brl(-r.prov, 2)], ['(−) Leilões de frações', brl(-r.leil, 2)],
        ['<b>Capital próprio</b>', `<b>${brl(r.capital, 2)}</b>`], ['Valorização não realizada', brl(r.naoReal, 2)], ['Resultado de vendas', brl(r.real, 2)], ['Proventos', brl(r.prov, 2)],
        ...(r.custoBonif ? [['Custo de bonificações', brl(r.custoBonif, 2)]] : []), ['<b>Ganho = patrimônio − capital</b>', `<b>${brl(r.ganho, 2)}</b>`]])}</div>
      <div><h3>Posições encerradas</h3>${C.encerradas.length ? tabela(['Ativo', 'Saída', 'Resultado', 'Proventos'], C.encerradas.map((e) => [e.t, dataBR(e.saida), `<td class="${e.realizado >= 0 ? 'pos' : 'neg'}">${brl(e.realizado, 2)}</td>`, brl(e.proventos, 2)])) : '<p>Nenhuma.</p>'}</div></div>
      ${box('Leitura', [
        `Melhor resultado em reais: <b>${[...A].sort((a, b) => b.resultado - a.resultado)[0].t}</b> (${brl([...A].sort((a, b) => b.resultado - a.resultado)[0].resultado)}). Pior: <b>${[...A].sort((a, b) => a.resultado - b.resultado)[0].t}</b> (${brl([...A].sort((a, b) => a.resultado - b.resultado)[0].resultado)}).`,
        `${A.filter((a) => a.valoriz < 0).length} de ${A.length} posições estão abaixo do preço médio, somando ${brl(soma(A.filter((a) => a.valoriz < 0).map((a) => a.valoriz)))}.`,
        `A reconciliação fecha: patrimônio − capital próprio = valorização + vendas + proventos${r.custoBonif ? ' + custo de bonificações' : ''} (diferença de ${brl(r.checagem, 2)}).`])}</section>`;
  }

  // ---------------- 3. diversificação
  if (sec('diversificacao')) {
    h += `<section>${cab('diversificacao')}
      ${kp([['Maior posição', `${K.top1.t} · ${pct(K.top1.peso, 0)}`], ['5 maiores', pct(K.top5, 0)], ['Índice HHI', num(K.hhi, 3)], ['Nº efetivo de ativos', num(K.efetivo, 1)]])}
      ${fig({ type: 'bar', data: { labels: K.setores.map((x) => x[0]), datasets: [{ data: K.setores.map((x) => x[1] * 100), backgroundColor: K.setores.map((x, i) => PAL[i % PAL.length]) }] }, options: base({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => v + '%', font: { size: 18 } } }, y: fonte22 } }) }, 260, 'Peso de cada setor no patrimônio.')}
      <div class="duas"><div><h3>Grupos econômicos</h3>${tabela(['Grupo', 'Peso'], K.grupos.slice(0, 10).map(([g, p]) => [esc(g), pct(p, 1)]))}</div>
      <div><h3>Classes</h3>${tabela(['Classe', 'Peso'], K.classes.map(([g, p]) => [g, pct(p, 1)]))}</div></div>
      ${box('Leitura', [
        `A carteira tem ${C.ativos.length} ativos, mas se comporta como uma de ${num(K.efetivo, 0)} ativos de mesmo peso (1 ÷ HHI).`,
        `O setor financeiro soma ${pct(K.fin, 0)} do patrimônio. ${K.fin > 0.5 ? 'Uma crise de crédito ou mudança de regulação atingiria a maior parte da carteira ao mesmo tempo.' : ''}`,
        K.grupos[0][1] > 0.2 ? `O grupo ${esc(K.grupos[0][0])} sozinho pesa ${pct(K.grupos[0][1], 0)}.` : '',
      ])}</section>`;
  }

  // ---------------- 4. rentabilidade
  if (sec('rentabilidade') && EVO && CB) {
    const M = EVO.meses;
    const cores = { 'Sua carteira': AZ, CDI: OURO, Ibovespa: VERM, IFIX: '#4f74b3', IPCA: '#9aa3b2' };
    const Bs = Object.entries(CB.B).filter(([, v]) => v);
    h += `<section>${cab('rentabilidade', 'Dois jeitos de medir: a TIR é o seu resultado em reais, com o efeito das datas e valores dos aportes; a rentabilidade por cota mede só a qualidade das escolhas, como fazem os fundos.')}
      ${kp([['TIR (a.a.)', pct(C.TIR, 2)], ['CDI no mesmo fluxo', bench ? pct(bench.tir, 2) : '—'], ['Por cota, acumulado', pct(EVO.idx.at(-1) - 1, 1)], ['Por cota, ao ano', pct(CB.anual(EVO.idx.at(-1)), 1)]])}
      <h3>Evolução do patrimônio</h3>
      ${fig({ type: 'line', data: { labels: M.map(mesBR), datasets: [
        { label: 'Patrimônio', data: EVO.V, borderColor: AZ, backgroundColor: 'rgba(19,35,63,.08)', fill: true, pointRadius: 0, borderWidth: 3 },
        { label: 'Dinheiro colocado (compras − vendas)', data: EVO.aplicado, borderColor: OURO, pointRadius: 0, stepped: true, borderWidth: 3 },
        { label: 'Dinheiro colocado − proventos', data: EVO.aplicado.map((a, i) => a - EVO.proventos[i]), borderColor: '#9aa3b2', borderDash: [8, 6], pointRadius: 0, stepped: true, borderWidth: 2 }] },
        options: base({ scales: { y: { ...eixo$, ticks: { ...eixo$.ticks, font: { size: 18 } } }, x: fonte22 } }) }, 300, 'Patrimônio no fim de cada mês contra o dinheiro líquido colocado.')}
      <h3>Rentabilidade acumulada (base 100)</h3>
      ${fig({ type: 'line', data: { labels: M.map(mesBR), datasets: Bs.map(([k, v]) => ({ label: k, data: v.map((x) => (x != null ? x * 100 : null)), borderColor: cores[k], borderWidth: k === 'Sua carteira' ? 4 : 2.5, pointRadius: 0 })) }, options: base({ scales: { y: fonte22, x: fonte22 } }) }, 300, 'Carteira por cota (Dietz modificado) contra os índices nos mesmos meses.')}
      <h3>Por ano</h3>${tabela(['Ano', ...Bs.map(([k]) => k), 'Carteira − CDI'], CB.anos.map((y) => { const c = CB.retAno(CB.B['Sua carteira'], y), d = CB.retAno(CB.B.CDI, y); return [y, ...Bs.map(([, v]) => pct(CB.retAno(v, y), 1)), c != null && d != null ? s(c - d) : '—']; }))}
      <p class="fonte">${CB.anos[0]} desde ${dataBR(C.inicio)}; ${CB.anos.at(-1)} até ${dataBR(ref)}.</p>
      <h3>Mês a mês</h3>${tabela(['Ano', ...MESES, 'Ano'], CB.anos.map((y) => [y, ...Array.from({ length: 12 }, (_, i) => { const j = M.indexOf(`${y}-${String(i + 1).padStart(2, '0')}`); return j < 0 ? '' : s(EVO.r[j]); }), `<td><b>${pct(CB.retAno(EVO.idx, y), 1)}</b></td>`]))}
      ${box('Leitura', [
        bench ? `Em reais, a carteira rendeu ${pct(C.TIR, 2)} ao ano contra ${pct(bench.tir, 2)} do CDI nas mesmas datas (${C.TIR >= bench.tir ? 'acima' : 'abaixo'}, antes do IR). Dividendos de ações são isentos; o CDI paga de 15% a 22,5% de IR.` : '',
        q ? `A maior queda da cota foi de ${pct(q.max, 1)} (${mesBR(M[q.iMax])}); hoje a carteira está ${q.atual < -0.001 ? pct(q.atual, 1) + ' abaixo do pico' : 'no pico'}.` : '',
        `Melhor ano: ${(() => { const r = CB.anos.map((y) => [y, CB.retAno(EVO.idx, y)]).sort((a, b) => b[1] - a[1]); return `${r[0][0]} (${pct(r[0][1], 1)}); pior: ${r.at(-1)[0]} (${pct(r.at(-1)[1], 1)})`; })()}.`])}</section>`;
  }

  // ---------------- 5. proventos
  if (sec('proventos')) {
    const anos = Object.keys(C.provAno).sort();
    const l12 = Object.entries(C.l12).sort((a, b) => b[1] - a[1]);
    const ks = Object.keys(C.provMes).sort();
    const tipo = { div: 0, jcp: 0, fii: 0 }; for (const k of ks.filter((k) => k > `${anoIni - 1}-${ref.slice(5, 7)}`)) for (const t in tipo) tipo[t] += C.provMes[k][t];
    h += `<section>${cab('proventos')}
      ${kp([['Últimos 12 meses', brl(C.l12tot)], ['Por mês (média)', brl(C.l12tot / 12)], ['Yield 12 meses', pct(C.dy, 1)], ['Total desde o início', brl(C.recon.prov)]])}
      ${fig({ type: 'bar', data: { labels: anos, datasets: [{ label: 'Proventos', data: anos.map((y) => C.provAno[y]), backgroundColor: AZ }] }, options: base({ plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: (v) => kbrl(v), font: { size: 18 } } }, x: fonte22 } }) }, 220, `Proventos recebidos por ano (${anos.at(-1)} até ${dataBR(ref)}).`)}
      <div class="duas"><div><h3>Quem pagou (12 meses)</h3>${tabela(['Ativo', 'R$', '% do total', 'Yield'], l12.map(([t, v]) => { const a = C.ativos.find((x) => x.t === t); return [t, brl(v), pct(v / C.l12tot, 0), a ? pct(a.dyL12, 1) : '—']; }))}</div>
      <div><h3>Composição (12 meses)</h3>${tabela(['Tipo', 'R$', '%'], [['Dividendos', brl(tipo.div), pct(tipo.div / C.l12tot, 0)], ['JCP (líquido)', brl(tipo.jcp), pct(tipo.jcp / C.l12tot, 0)], ['Rendimentos de FII', brl(tipo.fii), pct(tipo.fii / C.l12tot, 0)]])}</div></div>
      <h3>Mapa mensal (R$)</h3>${tabela(['Ano', ...MESES, 'Total'], anos.map((y) => [y, ...Array.from({ length: 12 }, (_, i) => { const p = C.provMes[`${y}-${String(i + 1).padStart(2, '0')}`]; const v = p ? p.div + p.jcp + p.fii : 0; return v ? num(v) : ''; }), `<td><b>${brl(C.provAno[y])}</b></td>`]))}
      ${box('Leitura', [
        anos.length > 2 ? `Os proventos passaram de ${brl(C.provAno[anos[1]])} em ${anos[1]} para ${brl(C.provAno[anos.at(-2)])} em ${anos.at(-2)}.` : '',
        l12.length ? `${l12[0][0]} respondeu por ${pct(l12[0][1] / C.l12tot, 0)} da renda dos últimos 12 meses.` : '',
        `Para viver de renda com o yield atual (${pct(C.dy, 1)}), cada R$ 1.000 por mês exige cerca de ${brl(12000 / C.dy)} investidos.`])}</section>`;
  }

  // ---------------- 6. risco
  if (sec('risco') && RISCO) {
    const linhas = RISCO.T.map((t) => [t, RISCO.w[RISCO.T.indexOf(t)], RISCO.vol[t], RISCO.beta[t], RISCO.contrib[t]]).sort((a, b) => b[4] - a[4]);
    let acc = 1; const idxP = RISCO.port.map((r) => (acc *= 1 + r)); const qp = quedas(idxP);
    let pk = 1; const dd = idxP.map((v) => { pk = Math.max(pk, v); return (v / pk - 1) * 100; });
    h += `<section>${cab('risco', `Simulação com os pesos de hoje aplicados aos retornos mensais de ${mesBR(RISCO.meses[0])} a ${mesBR(RISCO.meses.at(-1))} (${pct(RISCO.cobertura, 0)} do patrimônio tem série).`)}
      ${kp([['Volatilidade anual', pct(RISCO.volCarteira, 1)], ['Ibovespa', ibovVol ? pct(ibovVol, 1) : '—'], ['Maior queda (pesos atuais)', pct(qp.max, 1)], ['Pior mês', pct(Math.min(...RISCO.port), 1)]])}
      ${fig({ type: 'line', data: { labels: RISCO.meses.map(mesBR), datasets: [{ label: 'Queda a partir do pico (%)', data: dd, borderColor: VERM, backgroundColor: 'rgba(194,53,43,.12)', fill: true, pointRadius: 0, borderWidth: 2.5 }] }, options: base({ plugins: { legend: { display: false } }, scales: { y: { ticks: { callback: (v) => v + '%', font: { size: 18 } } }, x: fonte22 } }) }, 220, 'Quedas da carteira com os pesos de hoje (simulação histórica).')}
      <h3>Contribuição de cada ativo</h3>${tabela(['Ativo', 'Peso', 'Volatilidade', 'β (com a carteira)', 'Contribuição ao risco'], linhas.map(([t, w, v, b, c]) => [t, pct(w, 1), pct(v, 1), num(b, 2), pct(c, 1)]))}
      <p class="fonte">β = quanto o ativo sobe ou cai quando a carteira sobe ou cai 1%. Contribuição = peso × β; soma 100%.</p>
      ${box('Leitura', [
        `${linhas[0][0]} responde por ${pct(linhas[0][4], 0)} do risco com ${pct(linhas[0][1], 0)} do patrimônio.`,
        `Os ativos de β mais baixo (${linhas.filter((l) => l[3] < 0.7).map((l) => l[0]).slice(0, 5).join(', ') || 'nenhum'}) são os que mais reduzem a oscilação quando recebem aportes.`,
        'A janela histórica não tem uma crise do porte de 2008 ou 2015; as quedas podem ser maiores que as vistas aqui.'])}</section>`;
  }

  // ---------------- 7. onde aportar
  if (sec('onde')) {
    const v = ST.config.aporte_onde ?? ST.config.aporte ?? 2000;
    h += `<section>${cab('onde', 'Regra: quatro sinais de preço — margem sobre o preço-teto da planilha, margem sobre o teto de Bazin, desconto sobre o preço justo de Graham e desconto do P/L sobre a média histórica. Entra quem tem margem positiva em Dados e Bazin, pelo menos 3 sinais positivos e média positiva; a fatia é a média ÷ β.')}
      ${kp([['Valor simulado', brl(v)], ['Ações elegíveis', String(O.rows.filter((r) => r.elig).length)], ['Sobra', brl(O.left, 2)], ['Renda anual adicionada', brl(O.renda)]])}
      ${tabela(['Ação', 'Cotação', 'Margem Dados', 'Margem Bazin', 'Graham', 'Margem Graham', 'P/L', 'P/L médio', 'Desc. P/L', 'Sinais', 'Média', 'β', 'Elegível', 'Qtd.'],
        O.rows.map((r) => [`<b>${r.t}</b>`, brl(r.px, 2), s(r.md, 0), s(r.mz, 0), brl(r.graham, 2), s(r.mg, 0), num(r.pl, 1), num(r.plm, 1), s(r.dpl, 0), `${r.pos}/4`, s(r.val, 0), num(r.beta, 2), r.elig ? 'sim' : 'não', O.alloc[r.t] || '—']))}
      ${box('Resultado', [Object.keys(O.alloc).length ? `Com ${brl(v)}: ${Object.entries(O.alloc).map(([t, n]) => `<b>${n} ${t}</b> (${brl(n * O.rows.find((r) => r.t === t).px)})`).join(', ')}.` : 'Nenhuma ação elegível hoje: o aporte pode esperar no CDI ou ir para FIIs.',
        O.rows.filter((r) => !r.elig && r.mg > 0 && r.dpl > 0).length ? `Baratas por Graham e P/L, mas acima dos tetos de proventos: ${O.rows.filter((r) => !r.elig && r.mg > 0 && r.dpl > 0).map((r) => r.t).join(', ')}.` : ''])}</section>`;
  }

  // ---------------- 8. projeções
  if (sec('projecoes')) {
    const cfg = ST.config; const ret = (cfg.ret ?? C.TIR * 100) / 100, dy = (cfg.dy ?? C.dy * 100) / 100, ap = cfg.aporte ?? 2000, anos = cfg.anos ?? 10, inf = cfg.inflacao ?? 0.045, reinv = (cfg.reinv ?? 100) / 100;
    const sc = { Pessimista: projetar({ V0: C.V0, ret: ret - 0.05, dy: Math.max(dy - 0.015, 0), aporte: ap, anos, reinv, anoIni }), Principal: projetar({ V0: C.V0, ret, dy, aporte: ap, anos, reinv, anoIni }), Otimista: projetar({ V0: C.V0, ret: ret + 0.05, dy: dy + 0.015, aporte: ap, anos, reinv, anoIni }) };
    const P = sc.Principal, f = (r) => Math.pow(1 + inf, r.ano - anoIni);
    h += `<section>${cab('projecoes', `Premissas do cenário principal: retorno total ${pct(ret, 1)} a.a., yield ${pct(dy, 1)}, aporte de ${brl(ap)}/mês, ${pct(reinv, 0)} dos dividendos reinvestidos, inflação de ${pct(inf, 1)}. Pessimista: −5 pontos no retorno e −1,5 no yield; otimista: +5 e +1,5.`)}
      ${kp([[`Patrimônio ${P.at(-1).ano}`, kbrl(P.at(-1).V)], ['Em R$ de hoje', kbrl(P.at(-1).V / f(P.at(-1)))], [`Renda/mês ${P.at(-1).ano}`, brl(P.at(-1).mes)], ['Renda/mês em R$ de hoje', brl(P.at(-1).mes / f(P.at(-1)))]])}
      ${fig({ type: 'line', data: { labels: P.map((r) => r.ano), datasets: [...Object.entries(sc).map(([k, rows], i) => ({ label: k, data: rows.map((r) => r.V), borderColor: [ '#9aa3b2', AZ, OURO][i], borderWidth: 3, pointRadius: 0 })), { label: 'Principal em R$ de hoje', data: P.map((r) => r.V / f(r)), borderColor: AZ, borderDash: [8, 6], borderWidth: 2, pointRadius: 0 }] }, options: base({ scales: { y: { ticks: { callback: (v) => kbrl(v), font: { size: 18 } } }, x: fonte22 } }) }, 260, 'Patrimônio projetado nos três cenários.')}
      ${tabela(['Ano', 'Patrimônio', 'Em R$ de hoje', 'Renda/mês', 'Renda/mês (hoje)', 'Total aportado', 'Pessimista', 'Otimista'], P.map((r, i) => [r.ano, brl(r.V), brl(r.V / f(r)), brl(r.mes), brl(r.mes / f(r)), brl(C.V0 + r.cumAp), brl(sc.Pessimista[i].V), brl(sc.Otimista[i].V)]))}
      <h3>Independência financeira</h3>${tabela(['Renda/mês', 'Patrimônio necessário', 'Prazo (nominal)', 'Prazo (R$ de hoje)'], [500, 1000, 2000, 3000, 5000, 10000].map((m) => { const a = mesesAteMeta({ V0: C.V0, ret, dy, aporte: ap, meta: m }), b = mesesAteMeta({ V0: C.V0, ret, dy, aporte: ap, meta: m, inflReal: inf }); const fm = (x) => (x == null ? 'mais de 50 anos' : `${num(x / 12, 1)} anos`); return [brl(m), brl(m * 12 / dy), fm(a), fm(b)]; }))}
      </section>`;
  }

  // ---------------- 9. Monte Carlo
  if (sec('montecarlo') && RISCO?.port?.length) {
    const cfg = ST.config; const ret = (cfg.mc_ret ?? C.TIR * 100) / 100, dy = (cfg.dy ?? C.dy * 100) / 100, ap = cfg.aporte ?? 2000, anos = cfg.anos ?? 10, inf = cfg.inflacao ?? 0.045;
    const R = monteCarlo({ base: RISCO.port, V0: C.V0, alvo: ret, aporte: ap, dy, anos, N: 10000, infl: inf, anoIni });
    const L = R.anos.length - 1;
    h += `<section>${cab('montecarlo', `10.000 trajetórias sorteando blocos de 6 meses dos retornos mensais reais da carteira (pesos de hoje), ajustados para retorno médio de ${pct(ret, 1)} a.a.; aporte de ${brl(ap)}/mês.`)}
      ${kp([[`Mediana ${R.anos[L]}`, kbrl(R.Vp[50][L])], ['80% entre', `${kbrl(R.Vp[10][L])} – ${kbrl(R.Vp[90][L])}`], ['Mediana em R$ de hoje', kbrl(R.Vrp[50][L])], ['Chance de ficar abaixo do aportado', pct(R.pAbaixoAportado, 1)]])}
      ${fig({ type: 'line', data: { labels: R.anos, datasets: [
        { label: 'P90', data: R.Vp[90], borderColor: 'transparent', backgroundColor: 'rgba(143,166,204,.35)', fill: '+4', pointRadius: 0 },
        { label: 'P75', data: R.Vp[75], borderColor: 'transparent', backgroundColor: 'rgba(79,116,179,.35)', fill: '+2', pointRadius: 0 },
        { label: 'Mediana', data: R.Vp[50], borderColor: AZ, borderWidth: 4, pointRadius: 0 },
        { label: 'P25', data: R.Vp[25], borderColor: 'transparent', pointRadius: 0 }, { label: 'P10', data: R.Vp[10], borderColor: 'transparent', pointRadius: 0 },
        { label: 'Total aportado', data: R.anos.map((_, i) => C.V0 + ap * 12 * (i + 1)), borderColor: VERM, borderDash: [6, 6], borderWidth: 2, pointRadius: 0 }] },
        options: base({ plugins: { legend: { position: 'bottom', labels: { font: { size: 20 }, filter: (i) => !['P25', 'P10'].includes(i.text) } } }, scales: { y: { ticks: { callback: (v) => kbrl(v), font: { size: 18 } } }, x: fonte22 } }) }, 260, 'Faixas de patrimônio: 50% dos cenários na faixa escura (P25–P75), 80% no total (P10–P90).')}
      ${tabela(['Ano', 'P10', 'P25', 'Mediana', 'P75', 'P90', 'Mediana (hoje)', 'Renda/mês mediana', 'Chance R$ 1 mil', 'Chance R$ 2 mil', 'Chance R$ 3 mil'], R.anos.map((y, i) => [y, kbrl(R.Vp[10][i]), kbrl(R.Vp[25][i]), kbrl(R.Vp[50][i]), kbrl(R.Vp[75][i]), kbrl(R.Vp[90][i]), kbrl(R.Vrp[50][i]), brl(R.Rp[50][i]), pct(R.metas[1000][i], 0), pct(R.metas[2000][i], 0), pct(R.metas[3000][i], 0)]))}
      <p class="fonte">Chances de a renda mensal, em reais de hoje (IPCA de ${pct(inf, 1)}), atingir cada meta. Maior queda no caminho (mediana): ${pct(R.mdd[50], 1)}; em 1 de cada 10 cenários, ${pct(R.mdd[10], 1)} ou pior.</p></section>`;
  }

  // ---------------- 10. métodos
  if (sec('metodos') && HIST) {
    const excl = new Set(ST.config.excluir_metodos || []); const Kp = ST.config.metodos_por_aporte || 5; const val = ST.config.aporte_metodos ?? 20000;
    const univ = C.ativos.filter((a) => a.cls === 'Ação' && HIST.ativos[a.t] && !excl.has(a.t)).map((a) => a.t);
    const px = Object.fromEntries(C.ativos.map((a) => [a.t, a.px]));
    const Dh = prepararHistorico(HIST, univ, px); const res = simularTodos(Dh, Kp); const hoje = escolhasHoje(Dh, Kp);
    const ordem = Object.keys(res).sort((a, b) => res[b].V - res[a].V);
    const om = ordem.filter((m) => METODOS.includes(m));
    const cont = {}; for (const m of om) for (const t of hoje[m]) cont[t] = (cont[t] || 0) + 1;
    h += `<section>${cab('metodos', `Os 14 métodos aplicados só às suas ações (${univ.join(', ')}${excl.size ? `; fora: ${[...excl].join(', ')}` : ''}). Simulação de 2017 a 2026 com R$ 2 mil/mês, ${Kp} ações por método a cada ano, sem vendas; sem ação elegível, o dinheiro vai ao CDI.`)}
      ${fig({ type: 'bar', data: { labels: ordem, datasets: [{ data: ordem.map((m) => res[m].V), backgroundColor: ordem.map((m) => (m === 'CDI' ? VERM : m === 'Ibovespa' ? '#9aa3b2' : res[m].V > res.CDI.V ? OURO : AZ)) }] }, options: base({ indexAxis: 'y', plugins: { legend: { display: false } }, scales: { x: { ticks: { callback: (v) => kbrl(v), font: { size: 18 } } }, y: fonte22 } }) }, 330, `Patrimônio em 2026 de cada método (aportado: ${brl(res.CDI.aportado)}). Dourado = acima do CDI.`)}
      <div class="duas"><div>${tabela(['Método', 'Patrimônio', 'TIR'], ordem.map((m) => [m, brl(res[m].V), pct(res[m].tir, 1)]))}</div>
      <div><h3 style="margin-top:0">O que cada método compraria hoje</h3>${tabela(['Método', 'Ações'], om.map((m) => [m, hoje[m].join(', ') || '—']))}
      <h3>Consenso (${brl(val)})</h3>${tabela(['Ação', 'Métodos', 'Qtd.'], Object.entries(cont).sort((a, b) => b[1] - a[1]).map(([t, c]) => [t, `${c} de ${om.length}`, Math.floor(val * c / soma(Object.values(cont)) / px[t])]))}</div></div>
      <h3>Regras</h3>${tabela(['Método', 'Regra'], METODOS.map((m) => [m, `<td class="esq" style="white-space:normal">${REGRAS[m]}</td>`]))}
      <p class="fonte">${esc(HIST.fonte)}. Resultados passados não garantem os futuros; as ações foram escolhidas hoje (viés de sobrevivência).</p></section>`;
  }

  // ---------------- 11. ficha por ativo
  if (sec('ativos')) {
    const Orow = Object.fromEntries(O.rows.map((r) => [r.t, r]));
    h += `<section>${cab('ativos', 'Resumo de cada posição: resultado, renda, risco e preço em relação aos critérios de compra.')}
      ${tabela(['Ativo', 'Peso', 'Preço médio', 'Cotação', 'Valoriz.', 'Proventos', 'Yield 12m', 'β', 'Vol.', 'P/L / médio', 'Margem Graham', 'Margem Bazin', 'Situação'],
        A.map((a) => { const r = Orow[a.t]; const sit = a.cls !== 'Ação' ? a.cls : !r ? 'sem fundamentos' : r.elig ? 'compra pela regra' : r.mz != null && r.mz < 0 ? 'acima do teto' : 'aguardar';
          return [`<b>${a.t}</b>`, pct(a.peso, 1), brl(a.pm, 2), brl(a.px, 2), s(a.valorizPct, 0), brl(a.provHist), pct(a.dyL12, 1), RISCO?.beta[a.t] != null ? num(RISCO.beta[a.t], 2) : '—', RISCO?.vol[a.t] != null ? pct(RISCO.vol[a.t], 0) : '—', r ? `${num(r.pl, 1)} / ${num(r.plm, 1)}` : '—', r ? s(r.mg, 0) : '—', r ? s(r.mz, 0) : '—', sit]; }))}
      </section>`;
  }

  // ---------------- 12. diagnóstico
  if (sec('diagnostico')) {
    h += `<section>${cab('diagnostico', 'Regras automáticas sobre concentração, renda, desempenho, risco, preço e qualidade dos dados. Vermelho = alerta, amarelo = atenção, verde = informativo.')}
      <div class="diag">${D.map((d) => `<div class="diag-item ${d.nivel}"><div><div class="area">${d.area}</div><b>${esc(d.titulo)}</b><span>${esc(d.texto)}</span></div></div>`).join('')}</div></section>`;
  }

  // ---------------- 13. metodologia
  if (sec('metodologia')) {
    h += `<section>${cab('metodologia')}
      ${tabela(['Item', 'Como é calculado', 'Fonte'], [
        ['Posições e custo', 'Custo médio por ativo; vendas baixam o custo pelo preço médio; bonificações entram com o custo atribuído informado', 'Extratos de movimentação da B3'],
        ['TIR', 'Taxa que iguala compras, vendas, proventos e o patrimônio de hoje', 'Extratos B3 + cotações'],
        ['CDI no mesmo fluxo', 'Cada aporte e retirada aplicado no CDI diário até hoje', esc(CDI?.fonte || '—')],
        ['Rentabilidade por cota', 'Dietz modificado mensal; patrimônio = quantidade do extrato × preço do fim do mês', 'Retornos mensais + cotações diárias guardadas'],
        ['Risco e β', 'Covariância dos retornos mensais com os pesos de hoje', `Retornos mensais até ${SER ? mesBR(SER.ultimoCompleto) : '—'}`],
        ['Projeções', 'V′ = V·(1 + g) + dividendos reinvestidos + aporte; g = retorno total − yield', 'Premissas da aba Projeções'],
        ['Monte Carlo', 'Blocos de 6 meses sorteados dos retornos reais, deslocados para o retorno médio escolhido', 'Retornos mensais da carteira'],
        ['Regra de aporte', 'Média de 4 sinais de preço ÷ β, só ações com margem em Dados e Bazin', 'Sua planilha (aba Fundamentos do site)'],
        ['Métodos', 'Simulação 2017–2026 com dados anuais, 5 ações por ano, sem vendas', esc(HIST?.fonte || '—')],
        ['Cotações', 'Último preço disponível', 'brapi.dev (ou manual)'],
      ].map((l) => l.map((c) => `<td class="esq" style="white-space:normal">${c}</td>`)))}
      <div class="box"><h4>Limitações</h4><ul><li>Os dados históricos cobrem poucos anos e nenhuma crise do porte de 2008 ou 2015.</li><li>Ativos sem série mensal usam os preços das próprias negociações, interpolados.</li><li>Projeções e simulações são estimativas, não garantias. Este relatório não é recomendação de investimento.</li></ul></div></section>`;
  }

  el.innerHTML = h;
  el.hidden = false;
  // desenha os gráficos
  for (const [id, cfg] of figs) { const c = document.getElementById(id); if (c && window.Chart) new Chart(c, cfg); }
  await new Promise((r) => setTimeout(r, 400));
  const limpar = () => { el.innerHTML = ''; el.hidden = true; window.removeEventListener('afterprint', limpar); };
  window.addEventListener('afterprint', limpar);
  window.print();
}
