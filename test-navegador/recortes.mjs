/**
 * Os dois pedidos, vistos na tela de verdade.
 *
 * 1. Em Lançamentos, tipo e situação combinam: "saídas E atrasados" tem de
 *    dar uma lista menor do que cada um sozinho, e não um apagar o outro.
 * 2. No painel, a vista escolhida manda — e em "Lançamentos" a lista encosta
 *    no filtro, sem cartões nem gráficos no meio.
 *
 * Nas três larguras e nos dois temas, porque controle novo é onde o CSS
 * quebra: são duas filas de botões a mais numa tela que já estava cheia.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = 'file://' + new URL('../financeiro.html', import.meta.url).pathname;
const HOJE = new Date().toISOString().slice(0, 10);
const tmp = mkdtempSync(join(tmpdir(), 'rec-'));
const g = join(tmp, 'g.ts');
writeFileSync(g, `import { carteiraExemplo } from '${new URL('../src/data/carteira-exemplo.ts', import.meta.url).pathname}';\nprocess.stdout.write(JSON.stringify(carteiraExemplo({ hoje: '${HOJE}' })));\n`);
const C = execFileSync('npx', ['tsx', g], { encoding: 'utf8', maxBuffer: 32e6 });

const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };

/* A fila de vistas do painel, apontada sem depender da ordem do DOM nem de
   quantos `.segmented` a tela tem. Um `button:text-is("Números")` solto pega o
   primeiro que casar na página, e essa ambiguidade foi o que fez a sonda
   falhar no runner e passar aqui — o pior tipo de falha, porque bloqueia a
   publicação sem apontar nada. */
const VISTAS = '.segmented.duas-linhas:has(button:text-is("Gráficos"))';

/** Escolhe a vista e SÓ SEGUE quando o aparelho confirmou que guardou. */
async function escolherVista(p, rotulo, esperado) {
  await p.click(`${VISTAS} button:text-is("${rotulo}")`);
  await p.waitForFunction(
    (q) => localStorage.getItem('financeiro-pessoal:vista-do-painel') === q,
    esperado,
    { timeout: 5000 },
  );
  await p.waitForSelector(`${VISTAS} button[aria-pressed="true"]:text-is("${rotulo}")`);
}
const b = await chromium.launch({ executablePath: process.env.CHROMIUM });

/** Nenhum controle pode ficar fora da tela nem empurrar a página de lado. */
async function conferirCss(p, onde, largura, tema) {
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1))
    falhas.push(`${onde} ${largura}/${tema}: a página rola de lado`);
  const fora = await p.evaluate(() => {
    const ruins = [];
    for (const bt of document.querySelectorAll('.segmented button')) {
      const r = bt.getBoundingClientRect();
      if (r.right > window.innerWidth + 1 || r.left < -1) ruins.push(bt.textContent.trim());
      if (r.width < 24 || r.height < 24) ruins.push(`${bt.textContent.trim()} (${Math.round(r.width)}×${Math.round(r.height)})`);
    }
    return ruins;
  });
  if (fora.length) falhas.push(`${onde} ${largura}/${tema}: botão de filtro inalcançável — ${fora.join(', ')}`);
}

for (const [largura, tema] of [[390, 'light'], [834, 'dark'], [1280, 'light'], [390, 'dark']]) {
  const ctx = await b.newContext({ viewport: { width: largura, height: 1100 }, colorScheme: tema, hasTouch: largura < 600, isMobile: largura < 600 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página ${largura}/${tema}: ${e}`));
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, C);

  /* ---------------- 1. Lançamentos: os dois eixos combinam ---------------- */
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.eixos-do-recorte');
  await p.waitForTimeout(400);
  const quantos = () => p.locator('.entry').count();

  const tudo = await quantos();
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Tipo")) button:text-is("Saídas")');
  await p.waitForTimeout(300);
  const saidas = await quantos();
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Situação")) button:text-is("Atrasados")');
  await p.waitForTimeout(300);
  const saidasAtrasadas = await quantos();

  // O eixo do tipo tem de continuar em "Saídas": é a combinação que se pede.
  const tipoAtivo = await p.locator('.eixo:has(.rotulo-do-eixo:text-is("Tipo")) button[aria-pressed="true"]').textContent();
  cobrar(tipoAtivo?.trim() === 'Saídas', `${largura}/${tema}: escolher a situação apagou o tipo (ficou "${tipoAtivo?.trim()}")`);

  // Os três tipos, dentro de "Atrasados", têm de somar exatamente o total de
  // atrasados: é a prova de que o eixo de cima recorta o de baixo, e não o
  // substitui. Serve com qualquer carteira — não depende de a de exemplo ter
  // uma entrada atrasada, que ela pode não ter.
  const porTipo = {};
  for (const rotulo of ['Saídas', 'Entradas', 'Transferências']) {
    await p.click(`.eixo:has(.rotulo-do-eixo:text-is("Tipo")) button:text-is("${rotulo}")`);
    await p.waitForTimeout(300);
    porTipo[rotulo] = await quantos();
  }
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Tipo")) button:text-is("Tudo")');
  await p.waitForTimeout(300);
  const atrasados = await quantos();
  const somaDosTipos = Object.values(porTipo).reduce((a, n) => a + n, 0);

  cobrar(saidas < tudo, `${largura}/${tema}: filtrar por saídas não reduziu a lista (${saidas} de ${tudo})`);
  cobrar(atrasados > 0, `${largura}/${tema}: a carteira de exemplo não tem atrasado — o teste não provaria nada`);
  cobrar(somaDosTipos === atrasados,
    `${largura}/${tema}: os tipos dentro de "Atrasados" somam ${somaDosTipos}, e os atrasados são ${atrasados} — os eixos não estão combinando`);
  cobrar(saidasAtrasadas === porTipo['Saídas'],
    `${largura}/${tema}: a ordem em que se escolhe os eixos muda o resultado (${saidasAtrasadas} vs ${porTipo['Saídas']})`);
  cobrar(saidasAtrasadas <= saidas,
    `${largura}/${tema}: somar a situação não restringiu as saídas (${saidasAtrasadas} de ${saidas})`);
  /* O filtro e a etiqueta da linha têm de contar a MESMA história.
   *
   * Foi assim que o defeito apareceu para o usuário: com "Atrasados" ligado, a
   * lista mostrava linhas etiquetadas "Previsto" — compras de agosto numa
   * fatura que só vence dia 28. Uma das duas estava mentindo, e era o filtro.
   */
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Tipo")) button:text-is("Tudo")');
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Situação")) button:text-is("Atrasados")');
  await p.waitForTimeout(300);
  const mentindo = await p.evaluate(() =>
    [...document.querySelectorAll('.entry')]
      .filter((e) => [...e.querySelectorAll('.tag.pending')].some((t) => t.textContent.trim() === 'Previsto'))
      .map((e) => e.querySelector('.entry-title .text')?.textContent?.trim() ?? '?')
      .slice(0, 4));
  cobrar(mentindo.length === 0,
    `${largura}/${tema}: o filtro "Atrasados" mostra linhas etiquetadas "Previsto" — ${mentindo.join(', ')}`);

  // E o contrário, para o teste não passar com uma lista vazia.
  const quantosAtrasados = await p.locator('.entry').count();
  cobrar(quantosAtrasados > 0, `${largura}/${tema}: nenhum atrasado na carteira de exemplo — o teste não provaria nada`);

  await conferirCss(p, 'lançamentos', largura, tema);

  /* ------------------- 2. Painel: a vista manda na tela ------------------- */
  await p.goto(`${APP}#/painel`);
  await p.waitForSelector('.segmented');
  await p.waitForTimeout(500);

  const tem = async (titulo) => (await p.locator(`.card-head h2:text-is("${titulo}")`).count()) > 0;
  const temGrafico = async () => (await p.locator('svg.chart, .chart svg, .barras, .category-bars').count()) > 0;

  await escolherVista(p, 'Lançamentos', 'lancamentos');
  cobrar(!(await tem('Gastos por categoria')), `${largura}/${tema}: a vista de lançamentos ainda mostra gráfico de categorias`);
  cobrar((await p.locator('.stat-label:text-is("Dinheiro disponível")').count()) === 0,
    `${largura}/${tema}: a vista de lançamentos ainda mostra os cartões de números`);

  // O pedido em uma frase: a lista tem de estar ACIMA de onde os gráficos ficavam.
  const ordem = await p.evaluate(() =>
    [...document.querySelectorAll('.card-head h2')].map((t) => t.textContent.trim()));
  cobrar(ordem.some((x) => x.startsWith('Lançamentos')), `${largura}/${tema}: a vista de lançamentos não mostra a lista`);
  cobrar(ordem[0]?.startsWith('Lançamentos'),
    `${largura}/${tema}: a lista não é o primeiro cartão da vista (é "${ordem[0]}")`);
  await conferirCss(p, 'painel/lançamentos', largura, tema);

  await escolherVista(p, 'Gráficos', 'graficos');
  cobrar(await tem('Gastos por categoria'), `${largura}/${tema}: a vista de gráficos não mostra as categorias`);
  cobrar(!(await tem('Faturas em aberto')), `${largura}/${tema}: a vista de gráficos mostra a lista de faturas`);

  await escolherVista(p, 'Números', 'numeros');
  cobrar(await tem('Saldo por conta'), `${largura}/${tema}: a vista de números não mostra o saldo por conta`);
  cobrar(!(await temGrafico()) || !(await tem('Gastos por categoria')), `${largura}/${tema}: a vista de números mostra gráfico`);
  await conferirCss(p, 'painel/números', largura, tema);

  // "Tudo" continua sendo a leitura completa de sempre.
  await escolherVista(p, 'Tudo', 'tudo');
  for (const titulo of ['Gastos por categoria', 'Faturas em aberto', 'Saldo por conta']) {
    cobrar(await tem(titulo), `${largura}/${tema}: "Tudo" perdeu o cartão "${titulo}"`);
  }
  await conferirCss(p, 'painel/tudo', largura, tema);

  await ctx.close();
}
/* ------- Lançar só parte das parcelas -------
 *
 * O pedido: "se existem 12 parcelas de uma compra, mas eu vou adicionar só 7
 * delas". É pôr em dia uma compra que já está na metade. As etiquetas têm de
 * sair 6/12 … 12/12, e não 1/7 — senão não batem com a fatura do banco.
 *
 * E o valor pode ser digitado por parcela, caso de quem tem a fatura na mão.
 */
for (const largura of [390, 1280]) {
  const ctx = await b.newContext({ viewport: { width: largura, height: 1000 }, hasTouch: largura < 600, isMobile: largura < 600 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (parcelas) ${largura}: ${e}`));
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, C);
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.eixos-do-recorte');

  // No celular o botão do topo some e fica o "+" flutuante; os dois abrem o
  // mesmo diálogo. Clicar no que estiver visível em vez de supor qual é.
  await p.click(largura < 600 ? '.fab' : '.topbar button:has-text("Novo lançamento")');
  await p.waitForSelector('.dialog');
  await p.click('.dialog .segmented button:text-is("Parcelado")');
  await p.waitForTimeout(300);

  await p.fill('.dialog input[placeholder*="Notebook"]', 'Compra no meio');
  await p.click('.dialog button:has-text("Sei o valor da parcela")');
  await p.fill('.dialog input.money', '100,00');
  await p.fill('.dialog input[type="number"] >> nth=0', '12');   // parcelas da compra
  await p.fill('.dialog input[type="number"] >> nth=1', '6');    // a partir da 6
  await p.waitForTimeout(400);

  const resumo = (await p.locator('.dialog .banner').last().textContent())?.replace(/\s+/g, ' ').trim() ?? '';
  cobrar(/da 6\/12 à 12\/12/.test(resumo), `${largura}: o resumo não diz o recorte — "${resumo}"`);
  cobrar(/1\.200,00/.test(resumo), `${largura}: o resumo não mostra o total da compra (12 × 100) — "${resumo}"`);
  cobrar(!/entram como pagas/.test(resumo), `${largura}: o resumo ainda promete que as vencidas entram pagas`);

  await p.click('.dialog button:has-text("Adicionar")');
  await p.waitForTimeout(800);

  // Procura as parcelas criadas no período que as alcança.
  const criadas = await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('financeiro-pessoal') || '{}');
    const minhas = (d.entries ?? []).filter((e) => (e.description ?? '').startsWith('Compra no meio'));
    const compra = (d.purchases ?? []).find((c) => c.description === 'Compra no meio');
    return {
      quantas: minhas.length,
      nomes: minhas.map((e) => e.description).sort(),
      valores: [...new Set(minhas.map((e) => e.amount))],
      numeros: minhas.map((e) => e.installmentNumber).sort((a, z) => a - z),
      compraTem: compra?.installments ?? null,
      compraTotal: compra?.totalAmount ?? null,
    };
  });

  cobrar(criadas.quantas === 7, `${largura}: criou ${criadas.quantas} parcelas em vez de 7`);
  cobrar(JSON.stringify(criadas.numeros) === JSON.stringify([6, 7, 8, 9, 10, 11, 12]),
    `${largura}: as parcelas criadas foram ${criadas.numeros.join(', ')} (esperado 6 a 12)`);
  cobrar(criadas.nomes.includes('Compra no meio 6/12'),
    `${largura}: a etiqueta não é "6/12" — ${criadas.nomes.join(', ')}`);
  cobrar(JSON.stringify(criadas.valores) === JSON.stringify([10000]),
    `${largura}: o valor por parcela não saiu exato: ${criadas.valores.join(', ')}`);
  cobrar(criadas.compraTem === 12, `${largura}: a compra guardou ${criadas.compraTem} parcelas em vez de 12`);
  cobrar(criadas.compraTotal === 120000, `${largura}: o total da compra ficou ${criadas.compraTotal} em vez de 120000`);
  await ctx.close();
}

/* ------- Dentro da fatura, a ordem é a das compras -------
 *
 * O relato, com a tela na mão: numa fatura que vence dia 08, as onze compras
 * apareciam em ordem alfabética, com as datas ao lado saltando de 03 set para
 * 08 set, depois 06, depois 01. Dentro de uma fatura, a ordem que faz sentido
 * é a do extrato do cartão.
 *
 * Os nomes aqui são alfabéticos ao contrário das datas de propósito: se a
 * ordem voltar a ser por nome, a lista sai exatamente invertida.
 */
{
  const T = '2026-01-01T00:00:00.000Z';
  /* As datas saem do mês de HOJE, e não de um setembro escrito à mão.
   *
   * Com o mês fixo, a sonda passava em setembro e reprovava em novembro — e o
   * que ela reprovava era a publicação, não o app. O período que a tela mostra
   * é o mês corrente; então as três compras nascem nos dias 02, 06 e 10 deste
   * mês e o cartão fecha no 20 e vence no 28, de modo que a fatura delas cai
   * sempre dentro do período visível, seja qual for o dia de hoje. */
  const MES = HOJE.slice(0, 7);
  const compra = (id, nome, dia) => ({
    id, date: `${MES}-${dia}`, description: nome, amount: 1000, kind: 'expense',
    accountId: 'card', toAccountId: null, categoryId: null, status: 'settled',
    recurringId: null, occurrenceDate: null, purchaseId: null,
    installmentNumber: null, installmentTotal: null, createdAt: T, updatedAt: T,
  });
  const carteira = JSON.stringify({
    version: 2,
    accounts: [
      { id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 100000, color: 'green', updatedAt: T },
      { id: 'card', name: 'Cartão', kind: 'credit_card', openingBalance: 0, color: 'magenta', closingDay: 20, dueDay: 28, updatedAt: T },
    ],
    categories: [],
    entries: [compra('a', 'Zebra', '02'), compra('b', 'Macaco', '06'), compra('c', 'Abacaxi', '10')],
    recurring: [], purchases: [], tombstones: [],
  });

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (ordem): ${e}`));
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, carteira);
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.eixos-do-recorte');
  // As três caem na fatura que vence no dia 28 deste mês — dentro do período.
  await p.evaluate(() => { location.hash = '#/lancamentos'; });
  await p.waitForTimeout(500);

  const naTela = await p.evaluate(() =>
    [...document.querySelectorAll('.entry .entry-title .text')].map((n) => n.textContent.trim()));

  if (naTela.length < 3) {
    falhas.push(`a ordem da fatura não pôde ser conferida: só ${naTela.length} linhas na tela`);
  } else {
    cobrar(JSON.stringify(naTela) === JSON.stringify(['Zebra', 'Macaco', 'Abacaxi']),
      `dentro da fatura a ordem não é a das compras: ${naTela.join(' → ')} (esperado Zebra → Macaco → Abacaxi)`);
  }
  await ctx.close();
}

/* ------- Selecionar vários e marcar como pago -------
 *
 * Dava para selecionar vários e APAGAR, mas não para selecionar vários e dizer
 * que foram pagos — era preciso tocar o ✓ de cada linha. Com trinta contas
 * atrasadas isso é trinta toques.
 *
 * A barra de seleção já tinha quatro controles; a 390px um botão a mais é onde
 * o CSS costuma estourar, então o teste mede o alcance de cada um.
 */
for (const largura of [390, 1280]) {
  const ctx = await b.newContext({ viewport: { width: largura, height: 1000 }, hasTouch: largura < 600, isMobile: largura < 600 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (lote) ${largura}: ${e}`));
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, C);
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.eixos-do-recorte');

  // Só os que estão em aberto, que é o caso de uso: "paguei tudo isso".
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Situação")) button:text-is("Em aberto")');
  await p.waitForTimeout(400);
  const emAbertoAntes = await p.locator('.entry').count();
  cobrar(emAbertoAntes > 3, `${largura}: a carteira de exemplo tem poucos em aberto — o teste não provaria nada`);

  await p.click('button:has-text("Selecionar")');
  await p.waitForSelector('.barra-selecao');
  await p.click(`.barra-selecao button:has-text("Marcar os ${emAbertoAntes} da lista")`);
  await p.waitForTimeout(300);

  const botao = p.locator('.barra-selecao button.primary');
  const rotulo = (await botao.textContent())?.trim() ?? '';
  cobrar(/Confirmar/.test(rotulo), `${largura}: o botão de confirmar em lote não apareceu (achei "${rotulo}")`);

  // Nenhum controle da barra pode ficar fora do alcance do dedo.
  const fora = await p.evaluate(() => [...document.querySelectorAll('.barra-selecao button')]
    .filter((bt) => { const r = bt.getBoundingClientRect();
      return r.right > window.innerWidth + 1 || r.left < -1 || r.width < 24 || r.height < 24; })
    .map((bt) => bt.textContent.trim()));
  cobrar(fora.length === 0, `${largura}: botão da barra de seleção inalcançável — ${fora.join(', ')}`);

  // Conferir ANTES de clicar: um botão desabilitado faria o `click` esperar
  // trinta segundos e morrer com um rastro de pilha, em vez de dizer o que
  // está errado numa linha.
  if (!(await botao.isEnabled())) {
    falhas.push(`${largura}: o botão "${rotulo}" está desabilitado com ${emAbertoAntes} em aberto selecionados`);
    await ctx.close();
    continue;
  }
  await botao.click();
  await p.waitForTimeout(600);

  const emAbertoDepois = await p.locator('.entry').count();
  cobrar(emAbertoDepois === 0,
    `${largura}: confirmar em lote deixou ${emAbertoDepois} de ${emAbertoAntes} ainda em aberto`);

  // E o caminho de volta, no mesmo botão.
  await p.click('.eixo:has(.rotulo-do-eixo:text-is("Situação")) button:text-is("Confirmados")');
  await p.waitForTimeout(400);
  const confirmados = await p.locator('.entry').count();
  cobrar(confirmados >= emAbertoAntes, `${largura}: os confirmados não cresceram depois do lote`);
  await ctx.close();
}

/* ------- A fatura que já venceu saiu do "Dinheiro disponível" -------
 *
 * O defeito que o usuário fotografou: na mesma tela, para o mesmo dia, o aviso
 * vermelho dizia -R$ 543,99 e o gráfico dizia -R$ 3.119,53. A diferença era o
 * total das faturas de cartão já vencidas — o gráfico descontava, o saldo não.
 *
 * Aqui a carteira é montada para a resposta ser um número só e sabido: R$ 1.000
 * na conta, uma compra de R$ 300 no cartão feita há dois meses e meio, cuja
 * fatura venceu faz tempo. Se o saldo mostrar R$ 1.000,00, o dinheiro da fatura
 * voltou a existir — que é exatamente o defeito.
 */
{
  const diasAtras = (n) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 10);
  };
  const T = '2026-01-01T00:00:00.000Z';
  const carteira = JSON.stringify({
    version: 2,
    accounts: [
      { id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 100000, color: 'green', updatedAt: T },
      { id: 'card', name: 'Cartão', kind: 'credit_card', openingBalance: 0, color: 'magenta', closingDay: 25, dueDay: 5, updatedAt: T },
    ],
    categories: [],
    entries: [{
      id: 'compra', date: diasAtras(75), description: 'Compra antiga', amount: 30000, kind: 'expense',
      accountId: 'card', toAccountId: null, categoryId: null, status: 'settled', recurringId: null,
      occurrenceDate: null, purchaseId: null, installmentNumber: null, installmentTotal: null,
      createdAt: T, updatedAt: T,
    }],
    recurring: [], purchases: [], tombstones: [],
  });

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (fatura×saldo): ${e}`));
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, carteira);
  await p.goto(`${APP}#/painel`);
  await p.waitForSelector('.card.stat');
  await p.waitForTimeout(600);

  const lido = await p.evaluate(() => {
    const cartao = (rotulo) => [...document.querySelectorAll('.card.stat')]
      .find((c) => c.textContent.startsWith(rotulo));
    return {
      disponivel: cartao('Dinheiro disponível')?.querySelector('.stat-value')?.textContent?.trim() ?? null,
      dica: cartao('Dinheiro disponível')?.querySelector('.stat-hint')?.textContent?.trim() ?? '',
    };
  });

  // Sem isto, um seletor que deixasse de casar faria o teste passar calado.
  cobrar(lido.disponivel !== null, 'não achei o cartão "Dinheiro disponível" na tela');
  cobrar(/700,00/.test(lido.disponivel ?? ''),
    `a fatura vencida não saiu do saldo: "Dinheiro disponível" mostra ${lido.disponivel} (deveria ser R$ 700,00)`);
  cobrar(!/faturas por vencer/.test(lido.dica),
    `a fatura que já saiu ainda é contada como "por vencer": ${lido.dica}`);
  await ctx.close();
}

/* ------- A escolha sobrevive a recarregar, no build servido por HTTP -------
 *
 * Esta é a única checagem que NÃO roda sobre o `financeiro.html` de arquivo
 * único, e a razão é concreta: em `file://` o Chromium perde uma gravação no
 * `localStorage` feita instantes antes de um reload, mais ou menos uma vez em
 * oito. O valor estava gravado (o teste confirma antes de recarregar) e ainda
 * assim voltava vazio.
 *
 * Isso é artefato do `file://`, e não do aplicativo: quem usa o app o abre por
 * https, instalado ou no navegador. Deixar a cobrança no arquivo único fazia a
 * publicação falhar ao acaso — e publicação que falha ao acaso é pior do que
 * checagem nenhuma, porque ensina a ignorar o vermelho.
 */
{
  // O MESMO arquivo único das outras checagens, só que servido por http em vez
  // de aberto do disco. É o que isola a variável: se passar aqui e falhar em
  // `file://`, o problema é do protocolo, não do aplicativo. (O `dist/` não
  // serve para isto: ele tem o Supabase configurado e para no portão de login.)
  const ARQUIVO = new URL('../financeiro.html', import.meta.url).pathname;
  const srv = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(readFileSync(ARQUIVO));
  });
  await new Promise((r) => srv.listen(4601, r));

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, C);
  await p.goto('http://localhost:4601/#/painel');
  await p.waitForSelector(`${VISTAS} button[aria-pressed="true"]`);
  await escolherVista(p, 'Números', 'numeros');

  await p.reload();
  await p.waitForSelector(`${VISTAS} button[aria-pressed="true"]`);
  const naTela = (await p.locator(`${VISTAS} button[aria-pressed="true"]`).textContent())?.trim();
  const noAparelho = await p.evaluate(() => {
    try { return localStorage.getItem('financeiro-pessoal:vista-do-painel'); }
    catch (e) { return `ERRO AO LER: ${e}`; }
  });
  cobrar(naTela === 'Números',
    `a vista não sobreviveu à recarga — tela mostra "${naTela}", aparelho guardou "${noAparelho}"`);
  await ctx.close();
  srv.close();
}

/* ------- A resposta de "Procurar atualização" fica ao lado do botão -------
 *
 * Ela ia para o aviso do topo da página, a uma tela inteira de distância do
 * botão. Quem toca ali está no fim de uma página longa: o recado aparecia fora
 * do campo de visão e a impressão era de que o botão não tinha feito nada —
 * logo onde a pergunta é justamente "ele fez alguma coisa?".
 */
{
  const ctx = await b.newContext({ viewport: { width: 390, height: 900 }, hasTouch: true, isMobile: true });
  const p = await ctx.newPage();
  await p.addInitScript((d) => { localStorage.setItem('financeiro-pessoal', d); localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim'); }, C);
  await p.goto(`${APP}#/ajustes`);
  await p.waitForSelector('button:has-text("Procurar atualização")');

  const botao = p.locator('button:has-text("Procurar atualização")');
  await botao.click();
  const recado = p.locator('.card:has(button:has-text("Procurar atualização")) .hint').last();
  await recado.waitFor({ timeout: 10000 });

  const [cxBotao, cxRecado] = [await botao.boundingBox(), await recado.boundingBox()];
  const distancia = Math.abs(cxRecado.y - cxBotao.y);
  cobrar(distancia < 120,
    `o recado da versão está a ${Math.round(distancia)}px do botão — longe demais para ser lido junto`);
  cobrar(cxRecado.y >= cxBotao.y - 8,
    'o recado da versão aparece ACIMA do botão, e não junto dele');

  // E não pode ter ido também para o aviso do topo: dois lugares dizendo a
  // mesma coisa é pior do que um.
  const noTopo = await p.locator('.banner[role="status"]').count();
  cobrar(noTopo === 0, 'o recado da versão também foi para o aviso do topo da página');

  const texto = (await recado.textContent())?.trim() ?? '';
  cobrar(texto.length > 0, 'o botão de procurar atualização não disse nada');
  await ctx.close();
}

await b.close();

if (falhas.length) { console.log(falhas.map((f) => '❌ ' + f).join('\n')); process.exit(1); }
console.log('✅ tipo e situação combinam na lista de lançamentos');
console.log('✅ o filtro "Atrasados" e a etiqueta da linha contam a mesma história');
console.log('✅ cada vista do painel mostra só o que promete, e "Tudo" mostra tudo');
console.log('✅ na vista de lançamentos a lista é o primeiro cartão');
console.log('✅ a vista escolhida fica guardada no aparelho');
console.log('✅ a resposta de "Procurar atualização" aparece ao lado do botão');
console.log('✅ a fatura que já venceu saiu do "Dinheiro disponível"');
console.log('✅ dá para selecionar vários e marcar como pago, e a barra cabe na tela');
console.log('✅ dentro da fatura, a ordem é a das compras');
console.log('✅ dá para lançar só parte das parcelas, com o valor por parcela');
console.log('\nTUDO PASSOU');
