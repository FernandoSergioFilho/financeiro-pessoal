/**
 * A leitura de uma fatura, na tela de verdade.
 *
 * O pedido: "se eu mando uma fatura em arquivo, eu preciso que seja analisada
 * a fatura por completo, pra ver como o documento trata créditos e débitos, o
 * que já foi lançado na planilha e o que não foi, e no caso de dúvida
 * questionar antes de eu dar o ok pra ajustar".
 *
 * As três coisas, cobradas aqui:
 *
 *  1. **Crédito e débito.** Toda fatura abre com "Pagamento recebido", que
 *     ABATE a fatura. O app marcava tudo como gasto e lançava esse pagamento
 *     como mais uma compra — um erro do tamanho da fatura inteira, e
 *     silencioso. A sonda importa de verdade e confere o tipo do gravado.
 *  2. **O que já está lançado.** Uma das linhas da fatura já existe na
 *     carteira; ela tem de ser reconhecida e vir desmarcada.
 *  3. **A dúvida pergunta antes.** Num documento que não deixa concluir, a
 *     pergunta aparece e o botão de importar NÃO — não há "ok" para dar antes
 *     de responder.
 */
import { chromium } from 'playwright';

const APP = 'file://' + new URL('../financeiro.html', import.meta.url).pathname;
const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };

const T = '2026-01-01T00:00:00.000Z';
const CARTEIRA = JSON.stringify({
  version: 2,
  accounts: [
    { id: 'card', name: 'Nubank', kind: 'credit_card', openingBalance: 0, color: 'violet', closingDay: 25, dueDay: 5, updatedAt: T },
    { id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 500000, color: 'green', updatedAt: T },
  ],
  categories: [{ id: 'alim', name: 'Alimentação', kind: 'expense', color: 'orange', emoji: '🍽️', updatedAt: T }],
  // Esta compra JÁ está lançada: a importação tem de reconhecê-la.
  entries: [{
    id: 'ja-existe', date: '2026-11-12', description: 'Padaria', amount: 2350, kind: 'expense',
    accountId: 'card', toAccountId: null, categoryId: 'alim', status: 'settled', recurringId: null,
    occurrenceDate: null, purchaseId: null, installmentNumber: null, installmentTotal: null,
    createdAt: T, updatedAt: T,
  }],
  recurring: [], purchases: [], tombstones: [],
});

/** Uma fatura como os bancos mandam: o pagamento abate, o resto soma. */
const FATURA = [
  'data;descricao;valor',
  '10/11/2026;Pagamento recebido;-1800,00',
  '11/11/2026;MERCADOLIVRE LOJA;129,90',
  '12/11/2026;Padaria;23,50',
  '13/11/2026;UBER TRIP;18,90',
  '14/11/2026;Estorno de IFOOD;-45,00',
].join('\n');

/** Conta comum e tudo positivo: pelo arquivo não dá para saber o que entrou. */
const AMBIGUO = [
  'data;descricao;valor',
  '11/11/2026;MERCADO;129,90',
  '12/11/2026;POSTO;200,00',
].join('\n');

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

async function abrirImportacao(largura, conta) {
  const ctx = await b.newContext({
    viewport: { width: largura, height: 900 },
    hasTouch: largura < 600, isMobile: largura < 600,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página ${largura}: ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);
  await p.goto(`${APP}#/ajustes`);
  await p.waitForSelector('button:has-text("Importar do banco")');
  await p.click('button:has-text("Importar do banco")');
  await p.waitForSelector('.dialog');
  await p.selectOption('.dialog select', conta);
  await p.waitForTimeout(200);
  return { ctx, p };
}

async function colar(p, texto) {
  await p.click('.dialog button:has-text("Colar texto")');
  await p.waitForSelector('.dialog textarea');
  await p.fill('.dialog textarea', texto);
  await p.click('.dialog button:has-text("Ler o texto")');
  await p.waitForTimeout(800);
}

const texto = async (locator) => (await locator.allTextContents()).join(' ').replace(/\s+/g, ' ').trim();

/* ========== 1 e 2. a fatura inteira: crédito, débito e o que já existe ==== */
for (const largura of [390, 1280]) {
  const { ctx, p } = await abrirImportacao(largura, 'card');
  await colar(p, FATURA);

  const leitura = await texto(p.locator('.banner.leitura'));
  cobrar(/fatura/i.test(leitura), `${largura}: o app não disse que leu como fatura — "${leitura.slice(0, 80)}"`);
  cobrar(/3 saídas e 2 entradas/.test(leitura),
    `${largura}: a contagem de crédito e débito não bate — "${leitura.slice(0, 120)}"`);
  cobrar(/Pagamento recebido/.test(leitura),
    `${largura}: o app não diz quais linhas abatem a fatura`);

  // O que já está lançado tem de ser reconhecido, e vir desmarcado.
  const contadores = await texto(p.locator('.contadores'));
  cobrar(/Já existem\s*1(?!\d)/.test(contadores),
    `${largura}: a linha que já estava lançada não foi reconhecida — "${contadores}"`);

  await p.click('.dialog button:has-text("Importar")');
  await p.waitForTimeout(900);

  const gravado = await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('financeiro-pessoal') || '{}');
    const por = (nome) => (d.entries ?? []).filter((e) => (e.description ?? '').includes(nome));
    return {
      pagamento: por('Pagamento recebido').map((e) => ({ kind: e.kind, amount: e.amount })),
      estorno: por('Estorno').map((e) => e.kind),
      compra: por('MERCADOLIVRE').map((e) => e.kind),
      padarias: por('Padaria').length,
    };
  });

  cobrar(gravado.pagamento.length === 1 && gravado.pagamento[0]?.kind === 'income',
    `${largura}: o pagamento da fatura entrou como ${JSON.stringify(gravado.pagamento)} — deveria ser entrada`);
  cobrar(gravado.estorno[0] === 'income',
    `${largura}: o estorno entrou como ${gravado.estorno[0]} — deveria abater a fatura`);
  cobrar(gravado.compra[0] === 'expense',
    `${largura}: a compra entrou como ${gravado.compra[0]} — deveria ser saída`);
  cobrar(gravado.padarias === 1,
    `${largura}: a Padaria que já existia ficou em ${gravado.padarias} lançamentos — entrou duas vezes`);
  await ctx.close();
}

/* ============== 3. na dúvida, pergunta antes de deixar gravar ============= */
{
  const { ctx, p } = await abrirImportacao(1280, 'cc');
  await colar(p, AMBIGUO);

  const pergunta = await texto(p.locator('.banner.leitura'));
  cobrar(/Como este documento trata/.test(pergunta),
    `o documento ambíguo não gerou pergunta — "${pergunta.slice(0, 100)}"`);
  cobrar((await p.locator('.dialog button:has-text("Importar")').count()) === 0,
    'dá para importar sem responder a pergunta — o "ok" foi pedido no escuro');
  cobrar((await p.locator('.contadores').count()) === 0,
    'a lista aparece antes de a leitura estar decidida');

  // Respondida, a importação segue.
  await p.click('.banner.leitura button:has-text("É extrato de conta")');
  await p.waitForTimeout(600);
  cobrar((await p.locator('.dialog button:has-text("Importar")').count()) === 1,
    'depois de responder, ainda não dá para importar');
  const depois = await texto(p.locator('.banner.leitura'));
  cobrar(/extrato/i.test(depois), `a resposta não ficou registrada na leitura — "${depois.slice(0, 80)}"`);

  // E a página não rola de lado em nenhum dos dois estados.
  if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)) {
    falhas.push('a tela de importação faz a página rolar de lado');
  }
  await ctx.close();
}

await b.close();

if (falhas.length) {
  console.error('❌ importar do banco:');
  for (const f of falhas) console.error('   ·', f);
  process.exit(1);
}
console.log('✅ importar: lê crédito e débito, reconhece o que já existe e pergunta na dúvida');
