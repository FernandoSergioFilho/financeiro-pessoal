/**
 * O terceiro eixo — avulso, parcelado, recorrente — nas duas telas.
 *
 * O pedido: "preciso que haja outro filtro aqui nos lançamentos para o tipo
 * (normal, parcelado ou recorrente)", "além dos filtros de tipo e de
 * situação", "e na página principal do painel também".
 *
 * Três coisas, e a terceira é a que separa um filtro de verdade de um enfeite:
 *
 *  1. em Lançamentos, cada origem traz só a sua, e as três somadas dão o total;
 *  2. o eixo novo **combina** com os dois que já existiam, em vez de apagá-los
 *     — era o motivo de eles terem virado eixos separados no mês passado;
 *  3. no Painel ele vale para os NÚMEROS, e não só para a lista. Filtrar a
 *     lista e deixar os cartões falando de outra coisa faria a tela se
 *     contradizer — e "quanto comprometi em parcelas este mês" é uma pergunta
 *     de número.
 */
import { chromium } from 'playwright';

const APP = 'file://' + new URL('../financeiro.html', import.meta.url).pathname;
const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };

const T = '2026-01-01T00:00:00.000Z';
const MES = new Date().toISOString().slice(0, 7);
let n = 0;
const l = (nome, over = {}) => ({
  id: `e${(n += 1)}`, date: `${MES}-10`, description: nome, amount: 5000, kind: 'expense',
  accountId: 'cc', toAccountId: null, categoryId: 'casa', status: 'settled',
  recurringId: null, occurrenceDate: null, purchaseId: null,
  installmentNumber: null, installmentTotal: null, createdAt: T, updatedAt: T, ...over,
});

const CARTEIRA = JSON.stringify({
  version: 2,
  accounts: [{ id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 500000, color: 'green', updatedAt: T }],
  categories: [{ id: 'casa', name: 'Casa', kind: 'expense', color: 'blue', emoji: '🏠', updatedAt: T }],
  entries: [
    l('Mercado'),                                                                   // avulso, confirmado
    l('Padaria em aberto', { status: 'pending' }),                                  // avulso, em aberto
    l('Geladeira 3/10', { purchaseId: 'c1', installmentNumber: 3, installmentTotal: 10, amount: 30000 }),
    l('Sofá 2/6', { purchaseId: 'c2', installmentNumber: 2, installmentTotal: 6, amount: 20000, status: 'pending' }),
    l('Aluguel', { recurringId: 'r1', occurrenceDate: `${MES}-10`, amount: 180000 }),
  ],
  recurring: [], purchases: [], tombstones: [],
});

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

async function abrir(largura, pagina) {
  const ctx = await b.newContext({
    viewport: { width: largura, height: 1000 },
    hasTouch: largura < 600, isMobile: largura < 600,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página ${largura}/${pagina}: ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);
  await p.goto(`${APP}#/${pagina}`);
  await p.waitForSelector('.eixos-do-recorte');
  await p.waitForTimeout(500);
  return { ctx, p };
}

const eixo = (nome) => `.eixo:has(.rotulo-do-eixo:text-is("${nome}"))`;

async function escolher(p, nomeDoEixo, rotulo) {
  await p.click(`${eixo(nomeDoEixo)} button:text-is("${rotulo}")`);
  await p.waitForTimeout(350);
}

const nomesNaLista = (p) => p.evaluate(() =>
  [...document.querySelectorAll('.entry .entry-title .text')].map((e) => e.textContent.trim()));

/* ===================== 1 e 2. Lançamentos ================================ */
for (const [largura, tema] of [[390, 'light'], [1280, 'dark']]) {
  const { ctx, p } = await abrir(largura, 'lancamentos');

  cobrar((await p.locator(eixo('Origem')).count()) === 1,
    `${largura}/${tema}: não há eixo de Origem em Lançamentos`);
  // Os dois que já existiam continuam lá: o novo é ALÉM deles.
  for (const antigo of ['Tipo', 'Situação']) {
    cobrar((await p.locator(eixo(antigo)).count()) === 1,
      `${largura}/${tema}: o eixo de ${antigo} sumiu`);
  }

  const total = (await nomesNaLista(p)).length;
  const porOrigem = {};
  for (const rotulo of ['Avulsos', 'Parcelados', 'Recorrentes']) {
    await escolher(p, 'Origem', rotulo);
    porOrigem[rotulo] = await nomesNaLista(p);
  }

  cobrar(porOrigem['Parcelados'].every((nome) => /\d\/\d/.test(nome)),
    `${largura}/${tema}: "Parcelados" trouxe o que não é parcela — ${porOrigem['Parcelados'].join(', ')}`);
  cobrar(porOrigem['Recorrentes'].join() === 'Aluguel',
    `${largura}/${tema}: "Recorrentes" trouxe ${porOrigem['Recorrentes'].join(', ')}`);
  cobrar(porOrigem['Avulsos'].every((nome) => !/\d\/\d/.test(nome) && nome !== 'Aluguel'),
    `${largura}/${tema}: "Avulsos" trouxe o que tem origem — ${porOrigem['Avulsos'].join(', ')}`);

  const soma = Object.values(porOrigem).reduce((t, lista) => t + lista.length, 0);
  cobrar(soma === total,
    `${largura}/${tema}: as três origens somam ${soma} e o total é ${total} — alguma linha ficou de fora ou entrou duas vezes`);

  // E o eixo novo combina com os antigos, em vez de apagá-los.
  await escolher(p, 'Origem', 'Parcelados');
  await escolher(p, 'Situação', 'Em aberto');
  const combinado = await nomesNaLista(p);
  cobrar(combinado.join() === 'Sofá 2/6',
    `${largura}/${tema}: "parcelados e em aberto" deu ${JSON.stringify(combinado)} — esperava só o Sofá`);
  const origemAtiva = await p.locator(`${eixo('Origem')} button[aria-pressed="true"]`).textContent();
  cobrar(origemAtiva?.trim() === 'Parcelados',
    `${largura}/${tema}: escolher a situação apagou a origem (ficou "${origemAtiva?.trim()}")`);

  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
    falhas.push(`${largura}/${tema}: a página de lançamentos rola de lado`);
  }
  await ctx.close();
}

/* ========================= 3. Painel ===================================== */
for (const [largura, tema] of [[390, 'light'], [1280, 'dark']]) {
  const { ctx, p } = await abrir(largura, 'painel');

  cobrar((await p.locator(eixo('Origem')).count()) === 1,
    `${largura}/${tema}: não há eixo de Origem no painel`);

  const saidas = async () => {
    const texto = await p.evaluate(() => {
      const rotulo = [...document.querySelectorAll('.stat-label')]
        .find((e) => e.textContent.trim().startsWith('Saídas'));
      return rotulo ? { rotulo: rotulo.textContent.trim(), valor: rotulo.parentElement.querySelector('.stat-value')?.textContent ?? '' } : null;
    });
    return texto;
  };

  const tudo = await saidas();
  cobrar(tudo !== null, `${largura}/${tema}: não achei o cartão de saídas no painel`);
  // 50 + 50 + 300 + 200 + 1800 = 2.400,00
  cobrar(/2\.400,00/.test(tudo?.valor ?? ''), `${largura}/${tema}: saídas de tudo deram ${tudo?.valor}`);

  await escolher(p, 'Origem', 'Parcelados');
  const parceladas = await saidas();
  // Só as duas parcelas: 300 + 200 = 500,00. Se o filtro valesse só para a
  // lista, este número continuaria 2.400,00 e a tela se contradiria.
  cobrar(/500,00/.test(parceladas?.valor ?? ''),
    `${largura}/${tema}: o filtro de origem não alcançou os números (saídas ficaram ${parceladas?.valor})`);
  cobrar(/parceladas/i.test(parceladas?.rotulo ?? ''),
    `${largura}/${tema}: o rótulo não diz de que recorte é o número — "${parceladas?.rotulo}"`);
  cobrar(!/parcelados/i.test(parceladas?.rotulo ?? ''),
    `${largura}/${tema}: o rótulo saiu sem concordância — "${parceladas?.rotulo}"`);

  await escolher(p, 'Origem', 'Recorrentes');
  const recorrentes = await saidas();
  cobrar(/1\.800,00/.test(recorrentes?.valor ?? ''),
    `${largura}/${tema}: saídas recorrentes deram ${recorrentes?.valor}`);

  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
    falhas.push(`${largura}/${tema}: o painel rola de lado`);
  }
  await ctx.close();
}

await b.close();

if (falhas.length) {
  console.error('❌ origem:');
  for (const f of falhas) console.error('   ·', f);
  process.exit(1);
}
console.log('✅ origem: o terceiro eixo recorta as duas telas e combina com os outros dois');
