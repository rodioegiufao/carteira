# Minha carteira (B3)

Site pessoal que lê os extratos de movimentação da B3, busca as cotações do dia e faz as mesmas simulações do relatório:

- **Painel:** patrimônio, ganho, TIR, comparação com o CDI nas mesmas datas, evolução do patrimônio mês a mês, posições e reconciliação.
- **Rentabilidade:** rentabilidade por cota (como os fundos medem) contra CDI, Ibovespa, IFIX e IPCA: acumulada, por ano e mês a mês.
- **Proventos:** por ano, por mês, média de 12 meses e quem pagou.
- **Diagnóstico:** pontos de atenção automáticos (concentração, renda, desempenho, risco, preço e dados).
- **Relatório em PDF:** botão na barra lateral; escolha os capítulos e salve como PDF pela janela de impressão (capa, sumário clicável, números de página, gráficos, tabelas e conclusões).
- **Onde aportar:** regra do capítulo 16 (Dados, Bazin, Graham, P/L médio e β).
- **Projeções:** cenários até 2036, inflação e independência financeira.
- **Monte Carlo:** milhares de trajetórias com os retornos mensais reais da carteira.
- **Métodos:** os 14 métodos (Graham, Bazin, Barsi…) simulados de 2017 a 2026 com as suas ações e o que cada um compraria hoje.

Os seus dados **ficam só no navegador** (localStorage). O código pode ficar num repositório público: ele não contém nenhum dado seu.

## Por que não uso a API da B3

A API da Área do Investidor só é liberada para instituições que contratam a licença da B3. Para uso pessoal, o caminho é baixar o Excel de movimentação e arrastar no site (1 minuto por mês).

## Publicar (uma vez só, ~15 minutos)

### 1. Token de cotações (brapi.dev)
1. Crie uma conta grátis em https://brapi.dev e copie o seu **token** no painel.

### 2. GitHub
1. Em https://github.com/new crie um repositório chamado `carteira-b3` (pode ser público ou privado).
2. Na página do repositório vazio, clique em **uploading an existing file**.
3. Arraste **o conteúdo** desta pasta (index.html, a pasta `js`, `css`, `data`, `api`, `package.json`, `README.md`) e clique em **Commit changes**.
   - Não suba o arquivo `carteira_backup_….json`: ele tem os seus dados.

### 3. Vercel
1. Entre em https://vercel.com com a sua conta do GitHub.
2. **Add New… › Project**, escolha `carteira-b3` e clique em **Import**.
3. Em **Environment Variables**, adicione `BRAPI_TOKEN` com o token da brapi.
4. Clique em **Deploy**. Em ~1 minuto o site fica no ar em `carteira-b3-….vercel.app`.

### 4. Primeiro uso
1. Abra o site, vá em **Dados › Backup › Importar backup** e escolha `carteira_backup_2026-12-01.json`. Ele já traz todo o histórico, os ajustes (subscrição de AESB3, cotas de CNES11) e os fundamentos da sua planilha.
2. Clique em **Atualizar cotações**. Depois disso, o site atualiza sozinho uma vez por dia quando você abre.

## Uso no dia a dia

- **Comprou ou recebeu proventos hoje?** Dados › Lançamento manual. Quando o extrato da B3 trouxer o mesmo lançamento, o manual é trocado pelo oficial.
- **Todo mês:** B3 › Área do Investidor › Extratos › Movimentação › período › Excel. Arraste em Dados. Arquivos repetidos ou com dias em comum não duplicam nada.
- **Bonificações:** em Dados › Bonificações, informe o custo por ação que a empresa divulgou (entra no preço médio e no IR). FLRY3 (2023) e PSSA3 (2021) já vêm preenchidos no backup.
- **Planilha atualizada?** Ajuste LPA, VPA, P/L médio, dividendo projetado e preços-teto em Dados › Fundamentos.
- **Outro aparelho:** Exportar backup aqui, Importar backup lá.

## Mudar o código depois

Qualquer arquivo editado no GitHub (pelo lápis ✏️ na página do arquivo) faz a Vercel publicar a nova versão sozinha.

Para testar no computador: `npx vercel dev` na pasta (precisa do Node.js). Abrir o `index.html` direto com dois cliques não funciona, porque o navegador bloqueia a leitura da pasta `data`.

## Estrutura

| Arquivo | O que faz |
|---|---|
| `js/engine.js` | posições, custo médio, resultado, proventos, TIR, benchmark CDI |
| `js/importB3.js` | leitura dos Excel da B3 (SheetJS) |
| `js/store.js` | salvar, backup e junção sem duplicar |
| `js/onde.js` | risco (covariância, β) e regra de aporte |
| `js/proj.js` | projeções e Monte Carlo |
| `js/metodos.js` | os 14 métodos e a simulação 2017–2026 |
| `js/app.js` | telas e gráficos (Chart.js) |
| `js/ui.js` | tema claro/escuro, tabelas ordenáveis, avisos e ícones |
| `js/analise.js` | concentração, quedas e diagnóstico automático |
| `js/relatorio.js` | relatório completo para imprimir em PDF |
| `api/cotacoes.js` | busca cotações na brapi.dev (token fica na Vercel) |
| `api/historico.js` | fechamentos diários dos últimos 3 meses (brapi.dev), para o site montar os retornos mensais sozinho |
| `api/bcb.js` | CDI diário (série 12) e IPCA mensal (série 433) do Banco Central |
| `js/historico.js` | séries mensais, evolução do patrimônio e rentabilidade por cota |
| `data/mensal.json` | retornos mensais por ativo até nov/2026 (Mais Retorno) |
| `data/historico.json` | LPA, VPA, ROE, proventos e retornos anuais (Dados de Mercado) para os métodos |

## Como as séries se atualizam

- `data/mensal.json` traz os retornos mensais até nov/2026. A partir daí, o site monta cada mês com os fechamentos diários que ele busca (últimos 3 meses pela brapi) e guarda no navegador, somando os proventos do extrato.
- Ibovespa: cotação do índice (^BVSP) ou do BOVA11. IFIX: XFIX11 (ETF que replica o IFIX).
- Se a brapi não liberar o histórico de 3 meses no seu plano, o site usa as cotações de cada dia em que você abriu. Basta abrir o site perto do fim de cada mês. O Painel avisa quando alguma série está atrasada.

## Limitações desta versão

- Ações novas sem histórico em `data/historico.json` ficam fora da aba Métodos (aparece um aviso).
- Tesouro, CDB e outros produtos que não são ações, FIIs ou ETFs são ignorados na importação.
