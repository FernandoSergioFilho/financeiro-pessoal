/**
 * A reserva de emergência e os feriados, na tela.
 *
 * Dois itens do plano que chegaram juntos porque se cruzam: o feriado muda o
 * dia em que o dinheiro se move, e a etiqueta que explica esse deslocamento
 * tinha de parar de chamar tudo de fatura.
 *
 * O que se cobra aqui:
 *
 * 1. O cartão da reserva aparece, com o número de meses, a barra e o alvo.
 * 2. Trocar o alvo muda a conta, e a escolha sobrevive à recarga.
 * 3. Uma conta de investimento marcada como reserva CONTA — é o caso de quem
 *    guarda a reserva num Tesouro Selic, e sem isso o app diria "0,2 mês"
 *    para quem tem trinta mil guardados.
 * 4. Um lançamento empurrado por feriado ganha a etiqueta 🏦 e não a 💳, e o
 *    texto diz o nome do feriado em vez de falar de uma fatura que não existe.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url).pathname;
const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };
const T = '2026-01-01T00:00:00.000Z';

/* Seis meses fechados de R$ 3.000 de saída, para a média ser redonda. */
const hoje = new Date();
const mesAtras = (n) => {
  const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - n, 10));
  return d.toISOString().slice(0, 10);
};
const entries = [];
for (let m = 1; m <= 6; m += 1) {
  entries.push({
    id: `i${m}`, date: mesAtras(m), description: 'Salário', amount: 500000, kind: 'income',
    accountId: 'cc', toAccountId: null, categoryId: null, status: 'settled', recurringId: null,
    occurrenceDate: null, purchaseId: null, installmentNumber: null, installmentTotal: null,
    createdAt: T, updatedAt: T,
  });
  entries.push({
    id: `g${m}`, date: mesAtras(m), description: 'Vida', amount: 300000, kind: 'expense',
    accountId: 'cc', toAccountId: null, categoryId: null, status: 'settled', recurringId: null,
    occurrenceDate: null, purchaseId: null, installmentNumber: null, installmentTotal: null,
    createdAt: T, updatedAt: T,
  });
}

const carteira = (reservaNoInvestimento) => JSON.stringify({
  version: 2,
  accounts: [
    { id: 'cc', name: 'Nubank', kind: 'checking', openingBalance: 300000, color: 'purple', updatedAt: T },
    {
      id: 'inv', name: 'Tesouro Selic', kind: 'investment', openingBalance: 1500000,
      color: 'green', reserva: reservaNoInvestimento, updatedAt: T,
    },
  ],
  categories: [],
  entries,
  recurring: [], purchases: [], tombstones: [],
});

const srv = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(readFileSync(ARQUIVO));
});
await new Promise((r) => srv.listen(4611, r));
const APP = 'http://localhost:4611';
const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

async function abrir(dados, largura = 1280) {
  const ctx = await b.newContext({ viewport: { width: largura, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página: ${e}`));
  await p.goto(`${APP}/`);
  await p.evaluate(([d, k]) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem(k, 'em-dia');
  }, [dados, 'financeiro-pessoal:novidades-vistas']);
  await p.goto(`${APP}/#/painel`);
  await p.reload();
  await p.waitForTimeout(900);
  return { ctx, p };
}

const texto = async (p, sel) => (await p.locator(sel).allTextContents()).join(' ').replace(/\s+/g, ' ');

/* ===================== 1. O cartão aparece e conta certo ================= */
{
  const { ctx, p } = await abrir(carteira(true));
  const frase = await texto(p, '.reserva-frase');
  cobrar(frase.includes('meses'), `o cartão da reserva não apareceu — "${frase}"`);

  /*
   * R$ 3.000 de gasto médio. Guardado: R$ 3.000 na corrente (3.000 de
   * abertura + 6 × 5.000 − 6 × 3.000 = 15.000) mais R$ 15.000 no Tesouro
   * marcado como reserva. O que importa aqui não é o centavo e sim que o
   * investimento marcado ENTROU: sem ele a frase diria cinco meses.
   */
  const numeros = await texto(p, '.reserva-numeros');
  cobrar(/Gasto por mês/.test(numeros) && /3\.000,00/.test(numeros),
    `a média de gasto não é a esperada — "${numeros}"`);
  cobrar(/Alvo \(6 meses\)/.test(numeros) && /18\.000,00/.test(numeros),
    `o alvo de 6 meses deveria ser R$ 18.000 — "${numeros}"`);

  const largura = await p.evaluate(() =>
    document.querySelector('.reserva-barra .preenchido')?.getAttribute('style') ?? '');
  cobrar(largura.includes('width'), 'a barra de progresso não tem preenchimento');

  await ctx.close();
}

/* ============ 2. O investimento marcado é o que muda a conta ============= */
{
  const { ctx: c1, p: p1 } = await abrir(carteira(true));
  const comTesouro = await texto(p1, '.reserva-numeros');
  await c1.close();

  const { ctx: c2, p: p2 } = await abrir(carteira(false));
  const semTesouro = await texto(p2, '.reserva-numeros');
  await c2.close();

  cobrar(comTesouro !== semTesouro,
    'marcar o investimento como reserva não mudou nada — era o ponto do campo');
  cobrar(/30\.000,00/.test(comTesouro),
    `com o Tesouro marcado, o guardado deveria somar R$ 30.000 — "${comTesouro}"`);
  cobrar(/15\.000,00/.test(semTesouro),
    `sem o Tesouro, só a corrente conta — "${semTesouro}"`);
}

/* ================ 3. O alvo muda a conta e sobrevive à recarga =========== */
{
  const { ctx, p } = await abrir(carteira(true));
  await p.click('.segmented button:has-text("12 meses")');
  await p.waitForTimeout(400);
  const doze = await texto(p, '.reserva-numeros');
  cobrar(/36\.000,00/.test(doze), `o alvo de 12 meses deveria ser R$ 36.000 — "${doze}"`);

  await p.reload();
  await p.waitForTimeout(900);
  const depois = await texto(p, '.reserva-numeros');
  cobrar(/Alvo \(12 meses\)/.test(depois),
    `a escolha do alvo não sobreviveu à recarga — "${depois}"`);
  await ctx.close();
}

/* ============= 4. O feriado tem etiqueta própria e nome ================== */
{
  /*
   * Uma conta recorrente de entrada no dia 7 de setembro, que é feriado da
   * Independência. A ocorrência é antecipada, e a etiqueta precisa dizer por
   * quê — antes ela dizia "entra na fatura que vence em…", numa conta
   * corrente sem fatura nenhuma.
   */
  const ano = hoje.getUTCFullYear() + (hoje.getUTCMonth() >= 8 ? 1 : 0);
  const comRegra = JSON.parse(carteira(true));
  comRegra.recurring = [{
    id: 'r1', description: 'Salário', amount: 500000, kind: 'income', accountId: 'cc',
    toAccountId: null, categoryId: null, frequency: 'yearly', interval: 1,
    startDate: `${ano}-09-07`, endDate: null, maxOccurrences: null, active: true,
    skippedDates: [], createdAt: T, updatedAt: T,
  }];

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (feriado): ${e}`));
  await p.goto(`${APP}/`);
  await p.evaluate(([d, k]) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem(k, 'em-dia');
  }, [JSON.stringify(comRegra), 'financeiro-pessoal:novidades-vistas']);
  await p.goto(`${APP}/#/lancamentos`);
  await p.reload();
  await p.waitForTimeout(900);

  // Vai até setembro do ano da regra pelo seletor de período.
  await p.evaluate((alvo) => { window.location.hash = alvo; }, `#/lancamentos`);
  const achar = async () => p.evaluate(() => {
    const linha = [...document.querySelectorAll('.entry')]
      .find((e) => (e.querySelector('.entry-title .text')?.textContent ?? '').includes('Salário'));
    if (!linha) return null;
    const tag = linha.querySelector('.tag.diautil, .tag.compra');
    return tag ? { classe: tag.className, texto: tag.textContent?.trim(), titulo: tag.getAttribute('title') } : { classe: '', texto: '', titulo: '' };
  });

  // Anda meses para a frente até cair em setembro do ano certo.
  let etiqueta = null;
  for (let i = 0; i < 26; i += 1) {
    const rotulo = await texto(p, '.periodo-atual, .period-label, .topbar');
    if (/set/i.test(rotulo) && rotulo.includes(String(ano).slice(2))) {
      etiqueta = await achar();
      if (etiqueta) break;
    }
    const proximo = p.locator('button[aria-label="Próximo período"], .periodo button:last-of-type').first();
    if ((await proximo.count()) === 0) break;
    await proximo.click();
    await p.waitForTimeout(150);
  }

  if (etiqueta === null) {
    falhas.push('não consegui chegar no mês do feriado para conferir a etiqueta');
  } else {
    cobrar(etiqueta.classe.includes('diautil'),
      `a etiqueta do feriado veio como "${etiqueta.classe}" — 💳 numa conta corrente é o texto falso`);
    cobrar((etiqueta.titulo ?? '').includes('Independência'),
      `a etiqueta não nomeia o feriado — "${etiqueta.titulo}"`);
    cobrar(!(etiqueta.titulo ?? '').includes('fatura'),
      `a etiqueta ainda fala de fatura numa conta corrente — "${etiqueta.titulo}"`);
  }
  await ctx.close();
}

await b.close();
srv.close();

if (falhas.length) {
  console.error('❌ reserva e feriados:');
  for (const f of falhas) console.error('   ·', f);
  process.exit(1);
}
console.log('✅ reserva: o cartão conta certo, o alvo gruda, e o feriado tem etiqueta própria');
