/**
 * Percorrer o gráfico do saldo com o dedo.
 *
 * O defeito relatado: no celular a caixinha com o valor exigia acertar o dia
 * com o dedo. Cada dia tinha uma faixa invisível de cerca de dez pixels, e um
 * dedo tem quarenta. Pior: o toque não acompanhava o arrasto — quem errava
 * precisava levantar o dedo e tentar de novo.
 *
 * O que esta sonda exige:
 *   1. tocar em QUALQUER lugar do gráfico escolhe o dia mais próximo;
 *   2. arrastar percorre os dias UM A UM, sem pular;
 *   3. a página continua rolando na vertical por cima do gráfico;
 *   4. as setas do teclado andam de um dia em um dia;
 *   5. a caixinha nunca sai da tela, nem no primeiro dia nem no último;
 *   6. no notebook o sobrevoo com o mouse continua funcionando.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url);
const PORTA = 4643;

const falhas = [];
const checar = (condicao, mensagem) => { if (!condicao) falhas.push(mensagem); };

const servidor = createServer((_pedido, resposta) => {
  resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  resposta.end(readFileSync(ARQUIVO));
});
await new Promise((pronto) => servidor.listen(PORTA, pronto));

const navegador = await chromium.launch();

async function comExemplos(pagina) {
  await pagina.addInitScript(() => {
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
  });
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.waitForTimeout(700);
  const convite = pagina.locator('.dialog.convite button:has-text("Começar o tour com exemplos")');
  if (await convite.count()) { await convite.click(); await pagina.waitForTimeout(1100); }
  const sair = pagina.locator('.tour-pe button:has-text("Sair")');
  if (await sair.count()) { await sair.click(); await pagina.waitForTimeout(600); }
}

/** O gráfico, trazido para o meio da tela e medido. */
async function acharGrafico(pagina, onde) {
  const grafico = pagina.locator('.linha-saldo').first();
  if ((await grafico.count()) === 0) {
    checar(false, `${onde}: não achei o gráfico do saldo no painel`);
    return null;
  }
  await grafico.scrollIntoViewIfNeeded();
  await pagina.waitForTimeout(400);
  return grafico.boundingBox();
}

const diaNaCaixinha = async (pagina) => {
  const dica = pagina.locator('.linha-saldo-dica .dim');
  if ((await dica.count()) === 0) return null;
  return ((await dica.textContent()) ?? '').trim();
};

// ====================== CELULAR: o caso do defeito ======================
{
  const onde = 'celular';
  const contexto = await navegador.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark',
  });
  const pagina = await contexto.newPage();
  await comExemplos(pagina);
  const r = await acharGrafico(pagina, onde);

  if (r) {
    const cdp = await contexto.newCDPSession(pagina);
    const y = r.y + r.height / 2;
    const dedo = (x) => [{ x, y, radiusX: 12, radiusY: 12, force: 1, id: 1 }];

    // ---- 1. Tocar em qualquer lugar escolhe um dia. Em QUALQUER lugar.
    for (const fracao of [0.03, 0.2, 0.5, 0.75, 0.97]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(r.x + r.width * fracao) });
      await pagina.waitForTimeout(170);
      const dia = await diaNaCaixinha(pagina);
      checar(
        dia !== null && dia.length > 0,
        `${onde}: tocar a ${Math.round(fracao * 100)}% da largura do gráfico não escolheu dia nenhum — era exatamente este o defeito`,
      );
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await pagina.waitForTimeout(80);
    }

    // ---- 2. Arrastar anda de um dia em um dia, sem pular.
    const passo = (r.width * 0.8) / 30;
    const x0 = r.x + r.width * 0.1;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(x0) });
    const dias = [];
    for (let i = 0; i <= 8; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedo(x0 + i * passo) });
      await pagina.waitForTimeout(80);
      dias.push((await diaNaCaixinha(pagina) ?? '').slice(0, 6));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

    const numeros = dias.map((d) => Number.parseInt(d, 10)).filter((n) => Number.isFinite(n));
    checar(
      numeros.length === dias.length,
      `${onde}: o arrasto deixou de mostrar o dia em algum momento: ${dias.join(' | ')}`,
    );
    const pulos = numeros.slice(1).map((n, i) => n - numeros[i]);
    checar(
      pulos.every((d) => d === 1),
      `${onde}: arrastar um passo de dia pulou dias em vez de andar um a um: ${dias.join(' → ')}`,
    );
    checar(
      new Set(numeros).size >= 8,
      `${onde}: o arrasto não percorreu os dias — a caixinha travou em ${dias[0]}`,
    );

    // ---- 3. A página ainda rola na vertical por cima do gráfico.
    //
    // É o preço que este tipo de gesto costuma cobrar, e não pode cobrar:
    // ninguém aceita um gráfico que prende a tela.
    const antes = await pagina.evaluate(() => window.scrollY);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(r.x + r.width / 2) });
    for (let i = 1; i <= 6; i += 1) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: r.x + r.width / 2, y: y - i * 22, radiusX: 12, radiusY: 12, force: 1, id: 1 }],
      });
      await pagina.waitForTimeout(30);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await pagina.waitForTimeout(500);
    const depois = await pagina.evaluate(() => window.scrollY);
    checar(
      depois > antes,
      `${onde}: arrastar para cima sobre o gráfico NÃO rolou a página (${antes} → ${depois}) — o gesto prendeu a tela`,
    );

    // ---- 5. A caixinha não sai da tela em nenhuma das pontas.
    for (const [nome, fracao] of [['primeiro dia', 0.01], ['último dia', 0.99]]) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(r.x + r.width * fracao) });
      await pagina.waitForTimeout(200);
      const dica = await pagina.locator('.linha-saldo-dica').boundingBox();
      if (dica) {
        checar(
          dica.x >= -1 && dica.x + dica.width <= 391,
          `${onde}: no ${nome} a caixinha vaza da tela (${Math.round(dica.x)}–${Math.round(dica.x + dica.width)} de 390)`,
        );
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
  }
  await contexto.close();
}

// ====================== NOTEBOOK: o mouse não regrediu ======================
{
  const onde = 'notebook';
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 }, colorScheme: 'dark' });
  const pagina = await contexto.newPage();
  await comExemplos(pagina);
  const r = await acharGrafico(pagina, onde);

  if (r) {
    // ---- 6. Sobrevoar com o mouse continua mostrando o dia, sem clicar.
    await pagina.mouse.move(r.x + r.width * 0.3, r.y + r.height / 2);
    await pagina.waitForTimeout(250);
    const sobrevoo = await diaNaCaixinha(pagina);
    checar(sobrevoo !== null, `${onde}: sobrevoar o gráfico com o mouse parou de mostrar o dia`);

    // Mover o cursor muda o dia.
    await pagina.mouse.move(r.x + r.width * 0.7, r.y + r.height / 2);
    await pagina.waitForTimeout(250);
    const outro = await diaNaCaixinha(pagina);
    checar(
      sobrevoo !== outro,
      `${onde}: mover o cursor pelo gráfico não mudou o dia (ficou em ${sobrevoo})`,
    );

    // Sair com o mouse limpa — senão a caixinha fica presa na tela.
    await pagina.mouse.move(r.x + r.width / 2, r.y - 80);
    await pagina.waitForTimeout(300);
    checar(
      await pagina.locator('.linha-saldo-dica').count() === 0,
      `${onde}: a caixinha ficou na tela depois de o cursor sair do gráfico`,
    );

    // ---- 4. As setas do teclado andam de um dia em um dia.
    const camada = pagina.locator('.linha-saldo-toque').first();
    if ((await camada.count()) === 0) {
      checar(false, `${onde}: não achei a camada de toque do gráfico`);
    } else {
      await camada.focus();
      await pagina.keyboard.press('End');
      await pagina.waitForTimeout(200);
      const fim = await diaNaCaixinha(pagina);
      await pagina.keyboard.press('ArrowLeft');
      await pagina.waitForTimeout(200);
      const umAntes = await diaNaCaixinha(pagina);
      checar(
        fim !== null && umAntes !== null && fim !== umAntes,
        `${onde}: a seta para a esquerda não andou um dia (${fim} → ${umAntes})`,
      );
      const n1 = Number.parseInt(fim ?? '', 10);
      const n2 = Number.parseInt(umAntes ?? '', 10);
      checar(
        Number.isFinite(n1) && Number.isFinite(n2) && n1 - n2 === 1,
        `${onde}: a seta andou ${n1 - n2} dias em vez de um (${fim} → ${umAntes})`,
      );
    }
  }
  await contexto.close();
}

await navegador.close();
servidor.close();

if (falhas.length) {
  console.error('GRÁFICO (TOQUE) FALHOU:');
  for (const falha of falhas) console.error(`  - ${falha}`);
  process.exit(1);
}
console.log('gráfico (toque): ok (celular e notebook)');
