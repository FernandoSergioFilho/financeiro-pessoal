/**
 * As duas lentes na tela de verdade.
 *
 * As contas já têm prova em `src/state/competencia.test.ts`, e o mapa de qual
 * tela usa qual tem prova de fonte em `src/ui/regime.test.ts`. O que só o
 * navegador prova é o que acontece quando alguém **troca a lente e olha o
 * resto do app**: é aqui que um vazamento apareceria como número diferente
 * num cartão que deveria ser imutável.
 *
 * A prova central é essa: trocar a lente NÃO pode mexer em nenhum número de
 * dinheiro. Se mexer, o app está dizendo que a pessoa tem um saldo que ela
 * não tem.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url);
const PORTA = 4637;

const falhas = [];
const checar = (condicao, mensagem) => { if (!condicao) falhas.push(mensagem); };

const TELAS = [
  { nome: 'notebook', viewport: { width: 1280, height: 860 } },
  { nome: 'tablet', viewport: { width: 820, height: 1180 } },
  { nome: 'celular', viewport: { width: 390, height: 844 } },
];

const servidor = createServer((_pedido, resposta) => {
  resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  resposta.end(readFileSync(ARQUIVO));
});
await new Promise((pronto) => servidor.listen(PORTA, pronto));

const navegador = await chromium.launch();

/** Põe exemplos na carteira e fecha o tour, sem depender do convite. */
async function preparar(pagina) {
  await pagina.addInitScript(() => {
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
  });
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.waitForTimeout(700);
  const convite = pagina.locator('.dialog.convite button:has-text("Começar o tour com exemplos")');
  if (await convite.count()) {
    await convite.click();
    await pagina.waitForTimeout(1100);
  }
  const sair = pagina.locator('.tour-pe button:has-text("Sair")');
  if (await sair.count()) {
    await sair.click();
    await pagina.waitForTimeout(500);
  }
}

/**
 * Os VALORES de um cartão, para comparar antes e depois de trocar a lente.
 *
 * Só os números, e não o texto inteiro: o cartão ganha o selo "sempre em
 * caixa" quando a outra lente está ligada, e comparar o texto cru fazia a
 * prova disparar por causa do próprio selo — um falso positivo que esconde
 * o verdadeiro. O que não pode mudar é o dinheiro.
 */
async function numeroDe(pagina, alvo) {
  const no = pagina.locator(`[data-tour="${alvo}"]`).first();
  if ((await no.count()) === 0) return null;
  const texto = (await no.textContent() ?? '').replace(/\s+/g, ' ');
  const valores = texto.match(/R\$\s*[\d.,]+|[\d,]+ meses/g) ?? [];
  return valores.join(' | ');
}

/**
 * Troca a lente, e NUNCA trava.
 *
 * Um `click` do Playwright num elemento que existe mas não recebe o clique
 * espera trinta segundos e estoura com um TimeoutError que não diz nada
 * sobre a causa. Já aconteceu nesta mesma sonda: um vazamento mudou a tela,
 * o botão ficou coberto, e em vez de "o número X mudou" saiu um rastro de
 * pilha. Com prazo curto, a falha vira frase.
 */
async function trocarPara(pagina, indice, onde) {
  const botoes = pagina.locator('.regime-botoes button');
  const quantos = await botoes.count();
  if (quantos < 2) {
    checar(false, `${onde}: esperava duas lentes no seletor e achei ${quantos}`);
    return false;
  }
  try {
    await botoes.nth(indice).click({ timeout: 4000 });
  } catch (erro) {
    checar(false, `${onde}: não consegui clicar na lente ${indice} — ${String(erro).split('\n')[0]}`);
    return false;
  }
  await pagina.waitForTimeout(700);
  return true;
}

for (const tela of TELAS) {
  const contexto = await navegador.newContext({ ...tela.viewport ? { viewport: tela.viewport } : {}, colorScheme: 'dark' });
  const pagina = await contexto.newPage();
  await preparar(pagina);

  // ---- 1. O seletor existe, está visível e cabe na largura da tela.
  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(900);
  const seletor = pagina.locator('.regime');
  checar(await seletor.count() === 1, `${tela.nome}: o seletor de lente não está na página de lançamentos`);
  if (await seletor.count() === 1) {
    const caixa = await seletor.boundingBox();
    checar(
      caixa.x >= -1 && caixa.x + caixa.width <= tela.viewport.width + 1,
      `${tela.nome}: o seletor de lente vaza da tela (${Math.round(caixa.x)}–${Math.round(caixa.x + caixa.width)} de ${tela.viewport.width})`,
    );
  }

  // ---- 2. Os NÚMEROS DE CAIXA não podem mudar ao trocar de lente.
  //
  // É a prova que justifica a sonda inteira. "Dinheiro disponível", "ainda
  // vai sair", o orçamento e a reserva respondem "dá para pagar?" e não têm
  // versão por competência. Se algum deles mudar aqui, a lente vazou.
  await pagina.goto(`http://localhost:${PORTA}/#/painel`);
  await pagina.waitForTimeout(900);
  const DE_CAIXA = ['disponivel', 'ainda-vai-sair', 'orcamento', 'reserva'];
  const antes = {};
  for (const alvo of DE_CAIXA) {
    antes[alvo] = await numeroDe(pagina, alvo);
    // Sem isto um cartão ausente passaria calado: `null === null` compara
    // igual, e a prova inteira viraria enfeite. Foi o que aconteceu na
    // primeira falsificação desta sonda.
    checar(
      antes[alvo] !== null,
      `${tela.nome}: o cartão "${alvo}" não está no painel — sem ele não dá para provar que a lente não o afeta`,
    );
  }

  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(700);
  await trocarPara(pagina, 1, tela.nome);

  await pagina.goto(`http://localhost:${PORTA}/#/painel`);
  await pagina.waitForTimeout(900);
  for (const alvo of DE_CAIXA) {
    const depois = await numeroDe(pagina, alvo);
    checar(
      antes[alvo] === depois,
      `${tela.nome}: "${alvo}" MUDOU ao trocar a lente — a competência vazou para um número de caixa.\n`
      + `      caixa:       ${antes[alvo]}\n`
      + `      competência: ${depois}`,
    );
  }

  // ---- 3. Na lente de competência o seguro anual aparece repartido.
  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(900);
  const fatias = pagina.locator('.tag.competencia');
  checar(
    await fatias.count() > 0,
    `${tela.nome}: nenhuma fatia de rateio na lente de competência — o seguro anual dos exemplos deveria aparecer como "1/12 do custo"`,
  );
  const seguro = pagina.locator('.entry:has-text("Seguro do carro")').first();
  if (await seguro.count()) {
    const texto = (await seguro.textContent() ?? '').replace(/\s+/g, ' ');
    checar(/\d+\/12 do custo/.test(texto), `${tela.nome}: a linha do seguro não diz de qual fatia se trata: ${texto.slice(0, 90)}`);
    // Um doze avos não se paga, então não pode estar "Atrasado" nem "Previsto".
    checar(
      !texto.includes('Atrasado') && !texto.includes('Previsto'),
      `${tela.nome}: a fatia do rateio mostra estado de pagamento, que é fato de caixa: ${texto.slice(0, 90)}`,
    );
    // E o valor tem de ser o doze avos, não o cheio.
    checar(
      !texto.includes('1.420'),
      `${tela.nome}: a fatia mostra o valor cheio do seguro em vez do doze avos: ${texto.slice(0, 90)}`,
    );
  }

  // ---- 4. Na lente de caixa o seguro volta inteiro, e sem fatia.
  await trocarPara(pagina, 0, tela.nome);
  checar(
    await pagina.locator('.tag.competencia').count() === 0,
    `${tela.nome}: ainda há marca de fatia depois de voltar para a lente de caixa`,
  );

  // ---- 5. A escolha sobrevive a recarregar — senão não é uma escolha.
  await trocarPara(pagina, 1, tela.nome);
  await pagina.reload();
  await pagina.waitForTimeout(1100);
  const marcado = await pagina.locator('.regime-botoes button[aria-pressed="true"]').first().textContent();
  checar(
    (marcado ?? '').includes('pertence'),
    `${tela.nome}: a lente escolhida não sobreviveu ao recarregar (ficou "${(marcado ?? '').trim()}")`,
  );

  // ---- 6. A explicação aparece justamente na lente que não é a padrão.
  checar(
    await pagina.locator('.regime-explicacao').count() === 1,
    `${tela.nome}: a lente de competência está ligada e não explica o que é`,
  );
  await trocarPara(pagina, 0, tela.nome);
  checar(
    await pagina.locator('.regime-explicacao').count() === 0,
    `${tela.nome}: a lente padrão não precisa do parágrafo de explicação, e ele empurra a lista para baixo da dobra`,
  );

  await contexto.close();
}

// ---- 7. O tour empresta a lente e DEVOLVE.
//
// Já houve este defeito com a vista do painel: o tour mostrava passos
// apontando para campos que a tela não desenhava, porque a escolha guardada
// era outra. Aqui o tour impõe caixa — senão os passos sobre a lista falariam
// de uma tela cheia de fatias de rateio — e ao sair tem de devolver a lente
// que a pessoa tinha escolhido. Emprestar sem devolver é pior que não pegar.
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const pagina = await contexto.newPage();
  await preparar(pagina);

  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(800);
  await trocarPara(pagina, 1, 'tour');
  const escolhida = await pagina.locator('.regime-botoes button[aria-pressed="true"]').first().textContent();
  checar((escolhida ?? '').includes('pertence'), `tour: não consegui deixar a lente em competência antes de abrir o tour`);

  // Abre o tour por Ajustes, que é a porta de quem já fez o tour uma vez.
  await pagina.goto(`http://localhost:${PORTA}/#/ajustes`);
  await pagina.waitForTimeout(700);
  const abrir = pagina.locator('button:has-text("Fazer o tour")');
  if ((await abrir.count()) === 0) {
    checar(false, 'tour: não achei o botão de refazer o tour em Ajustes');
  } else {
    await abrir.first().click({ timeout: 4000 }).catch((erro) => {
      checar(false, `tour: não consegui abrir o tour por Ajustes — ${String(erro).split('\n')[0]}`);
    });
    await pagina.waitForTimeout(1200);

    // Caminha até um passo da lista e confere que não há fatia na tela.
    for (let i = 0; i < 12; i += 1) {
      const proximo = pagina.locator('.tour-pe button:has-text("Próximo")');
      if ((await proximo.count()) === 0) break;
      await proximo.first().click({ timeout: 4000 }).catch(() => {});
      await pagina.waitForTimeout(260);
      if ((await pagina.locator('.entry').count()) > 0) break;
    }
    checar(
      await pagina.locator('.tag.competencia').count() === 0,
      'tour: o tour está rodando com a lente de competência ligada — os passos falam de uma lista em caixa',
    );

    const sair = pagina.locator('.tour-pe button:has-text("Sair")');
    if ((await sair.count()) === 0) {
      checar(false, 'tour: não achei o botão de sair do tour');
    } else {
      await sair.first().click({ timeout: 4000 }).catch(() => {});
      await pagina.waitForTimeout(800);
      await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
      await pagina.waitForTimeout(900);
      const devolvida = await pagina.locator('.regime-botoes button[aria-pressed="true"]').first().textContent();
      checar(
        (devolvida ?? '').includes('pertence'),
        `tour: o tour NÃO devolveu a lente ao sair — a pessoa escolheu "a que mês pertence" e voltou em "${(devolvida ?? '').trim()}"`,
      );
    }
  }
  await contexto.close();
}

// ---- 8. A LENTE NÃO ESCREVE NA CARTEIRA. NUNCA.
//
// A preocupação, dita com todas as letras: em produção já existem
// lançamentos, e nada disto pode apagar ou mexer em nada. Ler de outro jeito
// não é motivo para gravar.
//
// Esta prova tira uma fotografia byte a byte da carteira, caminha pelo app
// com a lente trocada, e exige a MESMA fotografia no fim. Qualquer gravação
// acidental — um `date` normalizado, um id com sufixo que escapou da tela
// para o banco, um campo novo escrito "só para completar" — aparece aqui.
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const pagina = await contexto.newPage();
  await preparar(pagina);

  const carteira = () => pagina.evaluate(() => localStorage.getItem('financeiro-pessoal'));
  const antesDeTudo = await carteira();
  checar(
    antesDeTudo !== null && antesDeTudo.length > 200,
    'não escreve: não consegui fotografar a carteira antes — sem isso a prova não vale nada',
  );

  // Caminha pelo app inteiro com a lente trocada, que é o uso real.
  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(800);
  await trocarPara(pagina, 1, 'não escreve');
  for (const pagina_ of ['painel', 'lancamentos', 'recorrentes', 'parceladas', 'investimentos', 'ajustes']) {
    await pagina.goto(`http://localhost:${PORTA}/#/${pagina_}`);
    await pagina.waitForTimeout(500);
  }
  await pagina.goto(`http://localhost:${PORTA}/#/lancamentos`);
  await pagina.waitForTimeout(600);
  await trocarPara(pagina, 0, 'não escreve');
  await pagina.reload();
  await pagina.waitForTimeout(1100);

  const depoisDeTudo = await carteira();
  checar(
    antesDeTudo === depoisDeTudo,
    'não escreve: a CARTEIRA MUDOU só de trocar a lente e navegar. Nenhum lançamento pode ser tocado por uma maneira de olhar.'
    + `\n      antes:  ${(antesDeTudo ?? '').length} caracteres`
    + `\n      depois: ${(depoisDeTudo ?? '').length} caracteres`,
  );

  // E a lente mora numa chave só dela, fora da carteira: trocar de lente não
  // pode contar como alteração a sincronizar com o outro aparelho.
  const chaves = await pagina.evaluate(() => Object.keys(localStorage).sort());
  checar(
    chaves.includes('financeiro-pessoal:regime'),
    `não escreve: a lente deveria ter chave própria e não tem (achei ${chaves.join(', ')})`,
  );

  await contexto.close();
}

await navegador.close();
servidor.close();

if (falhas.length) {
  console.error('COMPETÊNCIA FALHOU:');
  for (const falha of falhas) console.error(`  - ${falha}`);
  process.exit(1);
}
console.log(`competência: ok (${TELAS.map((t) => t.nome).join(', ')})`);
