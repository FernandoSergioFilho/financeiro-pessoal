/**
 * Mudar uma conta recorrente daqui em diante, na tela de verdade.
 *
 * O pedido, com o caso: "uma assinatura mudou de preço, as do passado já
 * foram, mas as recorrências futuras serão todas com novo preço". O app tinha
 * os dois extremos — mudar um mês só, ou mudar todos, inclusive os que já
 * aconteceram — e nada no meio.
 *
 * A sonda anda pelos meses com as setas do período, que é como quem usa
 * confere, e cobra as três coisas que um corte mal feito estraga:
 *
 *  1. o passado continua com o valor antigo;
 *  2. deste mês em diante vale o novo;
 *  3. nenhum mês aparece duas vezes — o erro clássico de dividir uma série é
 *     a regra velha e a nova projetarem o mesmo dia.
 *
 * E a outra metade da escolha: "somente este" tem de continuar mudando um mês
 * só, senão a caixa nova teria estragado o que já funcionava.
 *
 * A terceira parte é outro defeito, relatado com a tela na mão: um salário
 * gravado em 29 de dezembro aparecendo em 8 de janeiro, com etiqueta de cartão
 * numa conta corrente. A causa está explicada em `domain/gravavel.ts`; aqui se
 * cobra que o estrago não volte.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url).pathname;
const APP = `file://${ARQUIVO}`;
const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };

const T = '2026-01-01T00:00:00.000Z';
const hoje = new Date();
/** O dia 5 de N meses atrás, para a série ter passado de sobra. */
function diaCinco(mesesAtras) {
  const d = new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth() - mesesAtras, 5));
  return d.toISOString().slice(0, 10);
}

const CARTEIRA = JSON.stringify({
  version: 2,
  accounts: [{ id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 500000, color: 'green', updatedAt: T }],
  categories: [{ id: 'lazer', name: 'Lazer', kind: 'expense', color: 'violet', emoji: '🎬', updatedAt: T }],
  entries: [],
  recurring: [{
    id: 'r1', description: 'Streaming', amount: 2990, kind: 'expense', accountId: 'cc',
    toAccountId: null, categoryId: 'lazer', frequency: 'monthly', interval: 1,
    startDate: diaCinco(4), endDate: null, maxOccurrences: null, active: true,
    skippedDates: [], createdAt: T, updatedAt: T,
  }],
  purchases: [], tombstones: [],
});

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

/** As linhas de "Streaming" do mês em que o período está, com o valor. */
async function streamingDoMes(p) {
  return p.evaluate(() =>
    [...document.querySelectorAll('.entry')]
      .filter((e) => (e.querySelector('.entry-title .text')?.textContent ?? '').includes('Streaming'))
      .map((e) => (e.querySelector('.entry-amount')?.textContent ?? '').replace(/\s+/g, ' ').trim()));
}

async function andarMeses(p, quantos) {
  const rotulo = quantos > 0 ? 'Próximo período' : 'Período anterior';
  for (let i = 0; i < Math.abs(quantos); i += 1) {
    await p.click(`[aria-label="${rotulo}"]`);
    await p.waitForTimeout(250);
  }
  await p.waitForTimeout(250);
}

/** Abre a ocorrência do mês atual, muda o valor e escolhe o alcance. */
async function editar(p, novoValor, escolha) {
  await p.click('.entry:has(.entry-title .text:text-is("Streaming"))');
  await p.waitForSelector('.dialog');
  await p.waitForTimeout(300);
  await p.locator('.dialog input.money').fill(novoValor);
  await p.click('.dialog button:has-text("Salvar")');
  await p.waitForSelector('.alcance', { timeout: 5000 });
  await p.click(`.alcance button:has-text("${escolha}")`);
  await p.waitForTimeout(600);
}

for (const [largura, tema] of [[390, 'light'], [1280, 'dark']]) {
  const ctx = await b.newContext({
    viewport: { width: largura, height: 1000 }, colorScheme: tema,
    hasTouch: largura < 600, isMobile: largura < 600,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página ${largura}/${tema}: ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);

  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.entry');

  const antes = await streamingDoMes(p);
  cobrar(antes.length === 1 && /29,90/.test(antes[0] ?? ''),
    `${largura}/${tema}: o mês não começou com uma ocorrência de R$ 29,90 — ${JSON.stringify(antes)}`);

  await editar(p, '39,90', 'Este e os futuros');

  const esteMes = await streamingDoMes(p);
  cobrar(esteMes.length === 1, `${largura}/${tema}: o mês do corte tem ${esteMes.length} linhas — esperava 1`);
  cobrar(/39,90/.test(esteMes[0] ?? ''),
    `${largura}/${tema}: o mês do corte ficou em ${JSON.stringify(esteMes)}`);

  await andarMeses(p, 1);
  const proximo = await streamingDoMes(p);
  cobrar(proximo.length === 1, `${largura}/${tema}: o mês seguinte tem ${proximo.length} linhas — esperava 1`);
  cobrar(/39,90/.test(proximo[0] ?? ''),
    `${largura}/${tema}: o mês seguinte não pegou o valor novo — ${JSON.stringify(proximo)}`);

  await andarMeses(p, 2);
  const daquiADois = await streamingDoMes(p);
  cobrar(daquiADois.length === 1 && /39,90/.test(daquiADois[0] ?? ''),
    `${largura}/${tema}: dois meses à frente não seguiu o valor novo — ${JSON.stringify(daquiADois)}`);

  // E o passado, que é a razão de existir desta escolha.
  await andarMeses(p, -5);
  const passado = await streamingDoMes(p);
  cobrar(passado.length === 1, `${largura}/${tema}: o mês passado tem ${passado.length} linhas — esperava 1`);
  cobrar(/29,90/.test(passado[0] ?? ''),
    `${largura}/${tema}: o passado foi reescrito pelo valor novo — ${JSON.stringify(passado)}`);

  await andarMeses(p, -1);
  const maisAntigo = await streamingDoMes(p);
  cobrar(/29,90/.test(maisAntigo[0] ?? ''),
    `${largura}/${tema}: dois meses atrás também mudou — ${JSON.stringify(maisAntigo)}`);

  await ctx.close();
}

/* ---------------- "Somente este" continua mudando um mês só -------------- */
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (somente este): ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);

  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.entry');
  await editar(p, '49,90', 'Somente este');

  const esteMes = await streamingDoMes(p);
  cobrar(esteMes.length === 1 && /49,90/.test(esteMes[0] ?? ''),
    `"somente este" não mudou o mês escolhido — ${JSON.stringify(esteMes)}`);

  await andarMeses(p, 1);
  const proximo = await streamingDoMes(p);
  cobrar(proximo.length === 1, `"somente este" deixou ${proximo.length} linhas no mês seguinte`);
  cobrar(/29,90/.test(proximo[0] ?? ''),
    `"somente este" vazou para o mês seguinte — ${JSON.stringify(proximo)}`);

  await andarMeses(p, -2);
  const passado = await streamingDoMes(p);
  cobrar(/29,90/.test(passado[0] ?? ''),
    `"somente este" mexeu no passado — ${JSON.stringify(passado)}`);

  // E só UMA regra continua existindo: "somente este" não divide nada.
  const regras = await p.evaluate(() =>
    JSON.parse(localStorage.getItem('financeiro-pessoal') || '{}').recurring?.length ?? 0);
  cobrar(regras === 1, `"somente este" criou ${regras} regras recorrentes — esperava 1`);

  await ctx.close();
}

/* ======= Editar a data de uma ocorrência não a prende ao dia antigo ======= */
/*
 * O relato: "esse lançamento está caindo pra janeiro, e não deveria".
 *
 * Uma entrada recorrente que cai num domingo é antecipada para a sexta — é o
 * banco pagando o salário antes do fim de semana, e a projeção carrega essa
 * data de caixa para a tela saber onde pôr a linha. Ao editar a ocorrência, o
 * lançamento era gravado com a data nova E com aquela data de caixa colada
 * nele; a lista posiciona pela data de caixa, então o lançamento ficava preso
 * ao dia antigo para sempre.
 *
 * A montagem é relativa a hoje de propósito: o defeito depende de um domingo,
 * e todo mês tem um entre o dia 8 e o 14.
 */
{
  const agora = new Date();
  const ano = agora.getUTCFullYear();
  const mes = agora.getUTCMonth();
  const dia8 = new Date(Date.UTC(ano, mes, 8));
  // O primeiro domingo a partir do dia 8: existe em todo mês, e a sexta
  // anterior a ele nunca cai no mês passado.
  const domingo = new Date(Date.UTC(ano, mes, 8 + ((7 - dia8.getUTCDay()) % 7)));
  const sexta = new Date(domingo.getTime() - 2 * 864e5);
  const iso = (d) => d.toISOString().slice(0, 10);
  const diaDe = (d) => String(d.getUTCDate()).padStart(2, '0');
  const DIA_NOVO = `${iso(domingo).slice(0, 8)}02`;

  const carteira = JSON.stringify({
    version: 2,
    accounts: [{ id: 'cc', name: 'Thayna', kind: 'checking', openingBalance: 100000, color: 'green', updatedAt: T }],
    categories: [{ id: 'sal', name: 'Salário', kind: 'income', color: 'green', emoji: '💼', updatedAt: T }],
    entries: [],
    recurring: [{
      id: 'r9', description: 'Salário', amount: 264475, kind: 'income', accountId: 'cc',
      toAccountId: null, categoryId: 'sal', frequency: 'monthly', interval: 1,
      startDate: iso(domingo), endDate: null, maxOccurrences: null, active: true,
      skippedDates: [], createdAt: T, updatedAt: T,
    }],
    purchases: [], tombstones: [],
  });

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (data da ocorrência): ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, carteira);
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.entry');

  // Antes de editar: a projeção de domingo aparece na sexta. Isso é o certo.
  const cabecalhos = () => p.evaluate(() =>
    [...document.querySelectorAll('.entry-group, .day-head, .entries > div')]
      .map((e) => e.textContent?.trim() ?? '').join(' | '));
  const antes = await cabecalhos();
  cobrar(antes.includes(`${diaDe(sexta)}/`),
    `a ocorrência de domingo não foi antecipada para a sexta ${diaDe(sexta)} — "${antes.slice(0, 120)}"`);

  // Agora a edição: muda só a data desta ocorrência.
  await p.click('.entry:has(.entry-title .text:text-is("Salário"))');
  await p.waitForSelector('.dialog');
  await p.waitForTimeout(300);
  await p.fill('.dialog input[type="date"]', DIA_NOVO);
  await p.click('.dialog button:has-text("Salvar")');
  await p.waitForSelector('.alcance', { timeout: 5000 });
  await p.click('.alcance button:has-text("Somente este")');
  await p.waitForTimeout(800);

  // O lançamento gravado não pode carregar campo que é só da tela.
  const gravado = await p.evaluate(() => {
    const d = JSON.parse(localStorage.getItem('financeiro-pessoal') || '{}');
    return (d.entries ?? []).map((e) => ({ date: e.date, caixa: e.caixa ?? null, fora: e.foraDoCaixa ?? null }));
  });
  cobrar(gravado.length === 1, `gravou ${gravado.length} lançamentos — esperava 1`);
  cobrar(gravado[0]?.date === DIA_NOVO,
    `gravou a data ${gravado[0]?.date} em vez de ${DIA_NOVO}`);
  cobrar(gravado[0]?.caixa === null,
    `o lançamento foi gravado com a data de caixa colada nele (${gravado[0]?.caixa}) — ela é cálculo de tela`);

  // E na lista ele fica no dia novo, sem etiqueta de cartão numa conta corrente.
  const depois = await p.evaluate(() => [...document.querySelectorAll('.entry')].map((e) => ({
    nome: e.querySelector('.entry-title .text')?.textContent?.trim() ?? '',
    etiquetas: [...e.querySelectorAll('.tag')].map((t) => t.textContent?.trim() ?? '').join(' '),
  })));
  const salario = depois.find((e) => e.nome === 'Salário');
  cobrar(salario !== undefined, 'o salário sumiu da lista depois da edição');
  cobrar(!(salario?.etiquetas ?? '').includes('💳'),
    `o salário numa conta corrente ganhou etiqueta de cartão — "${salario?.etiquetas}"`);

  const dias = await cabecalhos();
  cobrar(dias.includes('/02/') || dias.includes(`02/`),
    `o salário não foi para o dia 02 — cabeçalhos: "${dias.slice(0, 160)}"`);
  cobrar(!dias.includes(`${diaDe(sexta)}/`),
    `o salário continua preso à sexta ${diaDe(sexta)}, que era a data de caixa da projeção`);

  await ctx.close();
}

/* ============ O app conta o que achou e consertou sozinho ================ */
/*
 * "Preciso que tu verifiques se tem outros lançamentos iguais." Só o app vê a
 * carteira, então é ele que conta — e conta antes de limpar, porque depois
 * não há mais como procurar.
 */
{
  const T2 = '2026-01-01T00:00:00.000Z';
  const sujo = (id, nome, data, caixa) => ({
    id, date: data, description: nome, amount: 100000, kind: 'income',
    accountId: 'cc', toAccountId: null, categoryId: null, status: 'pending',
    recurringId: 'r1', occurrenceDate: caixa, purchaseId: null,
    installmentNumber: null, installmentTotal: null, createdAt: T2, updatedAt: T2,
    // o estrago: data de tela gravada junto
    caixa,
  });
  const carteira = JSON.stringify({
    version: 2,
    accounts: [{ id: 'cc', name: 'Thayna', kind: 'checking', openingBalance: 0, color: 'green', updatedAt: T2 }],
    categories: [],
    entries: [
      sujo('a', 'Salário', '2026-12-29', '2027-01-08'),
      sujo('b', 'Aluguel recebido', '2026-12-30', '2027-01-08'),
      { ...sujo('c', 'Limpo', '2026-12-15', null), caixa: undefined },
    ].map((e) => (e.caixa === undefined ? (({ caixa, ...resto }) => resto)(e) : e)),
    recurring: [], purchases: [], tombstones: [],
  });

  /*
   * Servido por HTTP, e não por `file://`: naquele protocolo o que a página
   * grava em `localStorage` não sobrevive à recarga, e a parte final desta
   * cobrança — que o aviso NÃO volta ao reabrir — passaria sem provar nada.
   */
  const srv = createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(readFileSync(ARQUIVO));
  });
  await new Promise((r) => srv.listen(4603, r));

  const ctx = await b.newContext({ viewport: { width: 1280, height: 1000 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (aviso de correção): ${e}`));
  // Semeia uma vez só: um `addInitScript` voltaria a plantar o estrago a cada
  // navegação, e a recarga nunca veria a carteira já limpa.
  await p.goto('http://localhost:4603/');
  await p.evaluate(([d, chave]) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem(chave, 'em-dia');
  }, [carteira, 'financeiro-pessoal:novidades-vistas']);
  // Recarga de verdade, e não só troca de hash: o app lê o armazenamento na
  // carga, e uma navegação que só muda o `#` não recarrega nada.
  await p.goto('http://localhost:4603/#/painel');
  await p.reload();
  await p.waitForTimeout(900);

  const aviso = (await p.locator('.banner:has-text("Corrigi")').allTextContents()).join(' ').replace(/\s+/g, ' ');
  cobrar(/Corrigi 2 lançamentos/.test(aviso),
    `o app não contou os lançamentos consertados — "${aviso.slice(0, 120)}"`);
  cobrar(/Salário/.test(aviso) && /Aluguel recebido/.test(aviso),
    `o aviso não diz QUAIS foram — "${aviso.slice(0, 160)}"`);
  cobrar(!/Limpo/.test(aviso), `o aviso acusou um lançamento que estava correto — "${aviso}"`);

  // E o conserto valeu de verdade: nada ficou com o campo de tela gravado.
  const depoisDaLimpeza = await p.evaluate(() =>
    (JSON.parse(localStorage.getItem('financeiro-pessoal') || '{}').entries ?? [])
      .map((e) => ({ id: e.id, sujo: 'caixa' in e || 'foraDoCaixa' in e, updatedAt: e.updatedAt })));
  cobrar(depoisDaLimpeza.filter((e) => e.sujo).length === 0,
    `${depoisDaLimpeza.filter((e) => e.sujo).length} lançamentos continuam com o campo de tela gravado`);

  /* O carimbo dos consertados precisa ser novo, senão a correção fica só
     neste aparelho: a sincronização compara `updatedAt`, e sem carimbo novo
     o outro aparelho continuaria recebendo a versão suja do servidor. */
  const velho = '2026-01-01T00:00:00.000Z';
  for (const id of ['a', 'b']) {
    const achado = depoisDaLimpeza.find((e) => e.id === id);
    cobrar(achado !== undefined && achado.updatedAt !== velho,
      `o lançamento ${id} foi consertado sem carimbo novo — a correção não chega ao outro aparelho`);
  }
  cobrar(depoisDaLimpeza.find((e) => e.id === 'c')?.updatedAt === velho,
    'o lançamento que já estava correto ganhou carimbo novo à toa');

  // Fechado o aviso, ele não volta a cada abertura. O clique só acontece se o
  // aviso existir: num seletor ausente ele ficaria trinta segundos esperando e
  // derrubaria a sonda com um rastro de pilha, que acusa sem dizer o que houve.
  const fechar = p.locator('.banner:has-text("Corrigi") button:has-text("Entendi")');
  if ((await fechar.count()) === 0) {
    falhas.push('não há como fechar o aviso de correção');
  } else {
    await fechar.click();
    await p.waitForTimeout(300);
    cobrar((await p.locator('.banner:has-text("Corrigi")').count()) === 0, 'o aviso não fecha');
    /* Recarregar não traz o aviso de volta — e isso prova mais do que
       parece: prova que a carteira LIMPA foi gravada. Se a limpeza vivesse
       só na memória, a carga seguinte acharia o estrago de novo. */
    await p.reload();
    await p.waitForTimeout(900);
    cobrar((await p.locator('.banner:has-text("Corrigi")').count()) === 0,
      'o aviso voltou ao recarregar — a carteira limpa não chegou a ser gravada');
  }

  await ctx.close();
  srv.close();
}

await b.close();

if (falhas.length) {
  console.error('❌ recorrentes:');
  for (const f of falhas) console.error('   ·', f);
  process.exit(1);
}
console.log('✅ recorrentes: daqui em diante muda o futuro e preserva o passado');
