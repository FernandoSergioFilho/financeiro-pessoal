/**
 * O tour assistido percorrido inteiro, em três larguras.
 *
 * O teste de `domain/tour.test.ts` prova que toda marca `data-tour` existe
 * em ALGUM arquivo. Isso não é a mesma coisa que a marca estar NA TELA no
 * passo certo: o elemento pode estar numa aba fechada, escondido por
 * `@media`, ou numa página que o passo não visita. Aqui o tour é percorrido
 * de verdade e cada passo é cobrado.
 *
 * As três larguras não são zelo: o balão é posicionado em JavaScript a
 * partir do retângulo do alvo, e foi justamente a conta de posição que
 * quebrou no desenvolvimento — o balão ia parar mil pixels abaixo da tela,
 * sem nenhum erro no console. Nada além de olhar a tela pegava isso, e é por
 * isso que esta sonda mede onde o balão foi parar em vez de só contar se ele
 * existe.
 */
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url);
const PORTA = 4604;
const falhas = [];
const checar = (condicao, mensagem) => { if (!condicao) falhas.push(mensagem); };

const servidor = createServer((_pedido, resposta) => {
  resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  resposta.end(readFileSync(ARQUIVO));
});
await new Promise((pronto) => servidor.listen(PORTA, pronto));

const navegador = await chromium.launch();

/*
 * `teto` é quanto da tela um passo pode acender. Ele muda com o tamanho da
 * tela porque a física muda: um gráfico que come 14% de um notebook come 35%
 * de um celular sem ter crescido um pixel. Um teto único ou deixaria passar
 * o erro no notebook ou reprovaria o acerto no celular.
 */
const TELAS = [
  { nome: 'notebook', viewport: { width: 1280, height: 860 }, teto: 34 },
  { nome: 'tablet', viewport: { width: 820, height: 1180 }, teto: 34 },
  { nome: 'celular', viewport: { width: 390, height: 844 }, teto: 55 },
  /*
   * Celular deitado, ou uma janela de notebook espremida. É a tela mais
   * cruel para o balão: larga demais para virar folha ancorada embaixo, e
   * baixa demais para caber uma bolha ao lado de um cartão. Foi a única que
   * exercita o grampo que mantém o balão dentro da tela — sem ela, tirar o
   * grampo não quebrava nada, e um guarda que não pode falhar não guarda.
   */
  { nome: 'tela baixa', viewport: { width: 844, height: 390 }, teto: 55 },
];

for (const tela of TELAS) {
  const contexto = await navegador.newContext({ viewport: tela.viewport, colorScheme: 'dark' });
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(erro.message));

  await pagina.goto(`http://localhost:${PORTA}/`);
  // O aviso de novidades roubaria o clique do convite.
  await pagina.evaluate((chave) => localStorage.setItem(chave, 'em-dia'), 'financeiro-pessoal:novidades-vistas');
  await pagina.goto(`http://localhost:${PORTA}/#/painel`);
  await pagina.reload();
  await pagina.waitForTimeout(900);

  // ---- O convite só aparece com a carteira vazia, e é ele que traz exemplos.
  const convite = pagina.locator('.dialog.convite');
  checar(await convite.count() === 1, `[${tela.nome}] o convite não apareceu na carteira vazia`);
  if (await convite.count() === 0) { await contexto.close(); continue; }

  await pagina.click('.dialog.convite button:has-text("Começar o tour com exemplos")');
  await pagina.waitForTimeout(900);

  // ---- Os exemplos têm de ter história, senão o tour mostra telas vazias.
  const contas = await pagina.evaluate(() => {
    const bruto = localStorage.getItem('financeiro-pessoal');
    const dados = bruto ? JSON.parse(bruto) : { entries: [], accounts: [] };
    const meses = new Set(dados.entries.map((e) => e.date.slice(0, 7)));
    return {
      lancamentos: dados.entries.length,
      meses: meses.size,
      investimento: dados.accounts.some((c) => c.kind === 'investment'),
    };
  });
  checar(contas.lancamentos > 50, `[${tela.nome}] poucos exemplos: ${contas.lancamentos} lançamentos`);
  checar(contas.meses >= 6, `[${tela.nome}] exemplos sem história: ${contas.meses} meses`);
  checar(contas.investimento, `[${tela.nome}] os exemplos não têm conta de investimento`);

  // ---- Percorrer o tour inteiro.
  const total = Number(
    (await pagina.locator('.tour-contagem').first().textContent({ timeout: 5000 }) ?? '')
      .replace(/^.* de /, '').trim(),
  ) || 0;
  checar(total > 15, `[${tela.nome}] o tour tem só ${total} passos`);

  const semAlvo = [];
  for (let passo = 1; passo <= total; passo += 1) {
    await pagina.waitForTimeout(650);
    const balao = pagina.locator('.tour-balao');
    if (await balao.count() !== 1) {
      falhas.push(`[${tela.nome}] passo ${passo}: o balão sumiu`);
      break;
    }

    /*
     * O tour nunca corre sobre uma tela vazia.
     *
     * Sem lançamento nenhum o painel mostra só o cartão de "Vamos começar",
     * e os vinte e um passos falam de saldo, fatura e reserva apontando para
     * o nada. Era o que acontecia a quem clicava em "Fazer o tour na
     * carteira vazia" — o botão com a palavra "tour", o mais natural de
     * escolher. O tour inteiro saía vazio, e quem olhava concluía, com
     * razão, que estava quebrado.
     */
    checar(
      await pagina.locator('.empty:has-text("Vamos começar")').count() === 0,
      `[${tela.nome}] passo ${passo}: o tour está correndo sobre a carteira vazia`,
    );

    const estado = await pagina.evaluate(() => {
      const b = document.querySelector('.tour-balao');
      const h = document.querySelector('.tour-holofote');
      const r = b.getBoundingClientRect();
      const hr = h?.getBoundingClientRect();
      const pe = b.querySelector('.tour-pe').getBoundingClientRect();
      return {
        id: b.dataset.tourBalao,
        titulo: b.querySelector('h3')?.textContent ?? '',
        texto: b.querySelector('p')?.textContent ?? '',
        dentro: r.top >= 0 && r.left >= 0
          && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1,
        caixa: `${Math.round(r.top)},${Math.round(r.left)} ${Math.round(r.width)}x${Math.round(r.height)}`,
        // Os botões, especificamente. Um texto longo empurrando "Próximo"
        // para fora da tela é o jeito mais rápido de alguém abandonar o tour.
        peDentro: pe.bottom <= window.innerHeight + 1 && pe.top >= 0,
        pePos: `${Math.round(pe.top)}–${Math.round(pe.bottom)} de ${window.innerHeight}`,
        temAlvo: Boolean(h),
        alvoVisivel: hr ? hr.bottom > 0 && hr.top < window.innerHeight : false,
        // Quanto da tela o holofote come. Apontar o cartão inteiro iluminava
        // meia tela e não apontava nada; ver o comentário do `checar` abaixo.
        fatia: hr ? Math.round((hr.width * hr.height) / (window.innerWidth * window.innerHeight) * 100) : 0,
        alvoPos: hr ? `${Math.round(hr.top)}–${Math.round(hr.bottom)} de ${window.innerHeight}` : '-',
      };
    });

    // O balão SEMPRE dentro da tela. Foi isto que quebrou de verdade.
    checar(estado.dentro, `[${tela.nome}] passo ${passo} (${estado.id}): balão fora da tela — ${estado.caixa}`);
    checar(
      estado.peDentro,
      `[${tela.nome}] passo ${passo} (${estado.id}): os botões ficaram fora da tela — ${estado.pePos}`,
    );
    checar(estado.titulo.length > 3, `[${tela.nome}] passo ${passo} (${estado.id}): sem título`);
    checar(estado.texto.length > 40, `[${tela.nome}] passo ${passo} (${estado.id}): texto curto demais`);
    if (estado.temAlvo) {
      checar(
        estado.alvoVisivel,
        `[${tela.nome}] passo ${passo} (${estado.id}): holofote fora da parte visível — ${estado.alvoPos}`,
      );
      /*
       * O alvo tem de ser um CAMPO, não um pedaço de tela.
       *
       * A primeira versão marcava cartões inteiros, e dois passos acendiam um
       * terço da tela cada um: o holofote deixava de apontar e virava só uma
       * área mais clara. Pior, dois deles marcavam só o RÓTULO do número
       * ("Dinheiro disponível") e não o número — a pessoa lia sobre um valor
       * que estava apagado ao lado. Daí o teto de cada tela. No notebook o
       * maior passo come 23%.
       */
      checar(
        estado.fatia <= tela.teto,
        `[${tela.nome}] passo ${passo} (${estado.id}): o holofote cobre ${estado.fatia}% da tela (teto ${tela.teto}%) — aponte o campo, não o cartão`,
      );
    } else {
      semAlvo.push(estado.id);
    }

    await pagina.click('[data-tour-proximo]');
  }

  /*
   * Quatro passos são conceito e não têm alvo de propósito (as boas-vindas, a
   * regra da fatura, o alcance da edição de recorrente, o fim). Mais do que
   * isso quer dizer que marcas sumiram da tela e os passos viraram balão
   * central em silêncio — que é exatamente o apodrecimento que esta sonda
   * existe para pegar.
   */
  checar(
    semAlvo.length <= 4,
    `[${tela.nome}] ${semAlvo.length} passos sem alvo na tela: ${semAlvo.join(', ')}`,
  );

  /*
   * ---- A pessoa rola a página com o tour aberto.
   *
   * O holofote não captura clique de propósito: com o tour aberto dá para
   * continuar mexendo no app. A consequência é que o alvo pode sair da parte
   * visível a qualquer momento — e o balão, que é posicionado a partir dele,
   * ia junto. Este é o caso que exercita o grampo; sem ele o balão some por
   * baixo da tela e o tour fica inutilizável sem nenhum erro no console.
   */
  {
    // Reabre pela porta de Ajustes: a carteira agora tem os exemplos, então
    // o convite da primeira abertura não volta mais (e nem deve).
    await pagina.goto(`http://localhost:${PORTA}/#/ajustes`);
    await pagina.waitForTimeout(600);
    /*
     * Contar antes de clicar, sempre. Um `click` que não acha o alvo estoura
     * em trinta segundos com um rastro do Playwright, e o motivo real fica
     * enterrado; contar primeiro transforma o mesmo defeito numa linha que
     * se lê. Aqui o caso concreto é o convite ficar aberto por cima de
     * Ajustes e interceptar o clique — que é exatamente o que acontece
     * quando a guarda da carteira vazia some.
     */
    const reabrir = pagina.locator('button:has-text("Fazer o tour")');
    const convitePorCima = await pagina.locator('.dialog.convite').count();
    checar(convitePorCima === 0, `[${tela.nome}] o convite ficou aberto por cima de Ajustes`);
    checar(await reabrir.count() === 1, `[${tela.nome}] não há como reabrir o tour em Ajustes`);
    const podeSeguir = convitePorCima === 0 && (await reabrir.count()) === 1;
    if (podeSeguir) {
    await reabrir.click();
    await pagina.waitForTimeout(700);
    // Um passo com alvo no meio da página.
    for (let i = 0; i < 4; i += 1) {
      await pagina.click('[data-tour-proximo]');
      await pagina.waitForTimeout(500);
    }
    for (const onde of ['topo', 'fundo']) {
      await pagina.evaluate(
        (destino) => window.scrollTo({ top: destino === 'topo' ? 0 : document.body.scrollHeight }),
        onde,
      );
      await pagina.waitForTimeout(400);
      const fora = await pagina.evaluate(() => {
        const b = document.querySelector('.tour-balao');
        if (!b) return 'o balão sumiu';
        const r = b.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= window.innerHeight + 1
          ? null
          : `${Math.round(r.top)}–${Math.round(r.bottom)} de ${window.innerHeight}`;
      });
      checar(fora === null, `[${tela.nome}] rolando até o ${onde}, o balão saiu da tela — ${fora}`);
    }
    // E volta ao fim do tour, para o resto da sonda seguir.
    const restam = Number(
      ((await pagina.locator('.tour-contagem').first().textContent()) ?? '').replace(/^.* de /, ''),
    ) || 0;
    for (let i = 5; i <= restam; i += 1) {
      await pagina.click('[data-tour-proximo]');
      await pagina.waitForTimeout(120);
    }
    }
  }

  // ---- Terminou: fecha e não volta sozinho.
  await pagina.waitForTimeout(500);
  checar(await pagina.locator('.tour-balao').count() === 0, `[${tela.nome}] o tour não fechou no fim`);
  await pagina.reload();
  await pagina.waitForTimeout(800);
  checar(await pagina.locator('.tour-balao').count() === 0, `[${tela.nome}] o tour voltou sozinho depois de feito`);
  checar(await pagina.locator('.dialog.convite').count() === 0, `[${tela.nome}] o convite voltou depois de feito`);

  checar(erros.length === 0, `[${tela.nome}] erro de JavaScript: ${erros[0] ?? ''}`);
  await contexto.close();
}

// ---- Com carteira cheia o convite NÃO aparece: ele oferece carregar
// exemplos, e isso por cima de dados reais seria um botão que apaga tudo.
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 } });
  const pagina = await contexto.newPage();
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.evaluate((chave) => localStorage.setItem(chave, 'em-dia'), 'financeiro-pessoal:novidades-vistas');
  await pagina.waitForTimeout(800);
  /*
   * A carteira é enchida pelo próprio app, e não por um objeto escrito à mão
   * aqui: dados forjados envelhecem junto com o esquema e passam a provar
   * outra coisa. Carrega os exemplos de verdade e depois apaga só as marcas
   * do tour, que é o estado que interessa — carteira cheia, tour não feito.
   */
  await pagina.click('.dialog.convite button:has-text("Começar o tour com exemplos")');
  await pagina.waitForTimeout(900);
  await pagina.evaluate(() => {
    localStorage.removeItem('financeiro-pessoal:tour-feito');
    localStorage.removeItem('financeiro-pessoal:tour-passo');
  });
  await pagina.reload();
  await pagina.waitForTimeout(900);
  checar(
    await pagina.locator('.dialog.convite').count() === 0,
    'o convite apareceu numa carteira com lançamentos — ele oferece apagar o que existe',
  );
  // E mesmo assim o tour tem de poder ser refeito pela mão, em Ajustes.
  await pagina.goto(`http://localhost:${PORTA}/#/ajustes`);
  await pagina.waitForTimeout(600);
  const botao = pagina.locator('button:has-text("Fazer o tour")');
  checar(await botao.count() === 1, 'não há como refazer o tour em Ajustes');
  if (await botao.count() === 1) {
    await botao.click();
    await pagina.waitForTimeout(900);
    checar(await pagina.locator('.tour-balao').count() === 1, 'o tour não abriu pelo botão de Ajustes');
    // E os dados continuam lá: abrir o tour não mexe em lançamento nenhum.
    const sobreviveu = await pagina.evaluate(
      () => JSON.parse(localStorage.getItem('financeiro-pessoal')).entries.length,
    );
    checar(sobreviveu > 50, `o tour mexeu nos dados: ${sobreviveu} lançamentos`);
  }
  await contexto.close();
}

/*
 * ---- A bancada: o convite volta toda vez, mesmo com o tour feito.
 *
 * `scripts/build-bancada.mjs` injeta `window.__BANCADA__` na cópia que vai
 * para o artefato de teste. Aqui a marca é posta pela sonda, no MESMO arquivo
 * que todo o resto verificou — é exatamente o que o script faz, e assim a
 * regra fica provada sem um segundo build.
 */
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 } });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => {
    window.__BANCADA__ = true;
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
    // O estado que ESCONDIA o convite no app de verdade: tour já feito.
    localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  });
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.waitForTimeout(900);
  // Contar antes de clicar: um `click` que não acha o alvo estoura em trinta
  // segundos com um rastro do Playwright, e o motivo real fica enterrado.
  const voltou = await pagina.locator('.dialog.convite').count() === 1;
  checar(voltou, 'na bancada o convite não voltou depois do tour feito');

  // E volta de novo na recarga seguinte — "toda vez" é toda vez.
  if (voltou) {
  await pagina.click('.dialog.convite button:has-text("Começar o tour com exemplos")');
  await pagina.waitForTimeout(900);
  await pagina.reload();
  await pagina.waitForTimeout(900);
  const convite = pagina.locator('.dialog.convite');
  checar(await convite.count() === 1, 'na bancada o convite não voltou na recarga');
  /*
   * Com a carteira cheia o botão que APAGA tudo não pode ser o primeiro. Na
   * bancada ele continua existindo — ela serve para recomeçar —, mas em
   * segundo lugar e dizendo o que faz.
   */
  const primeiro = await convite.locator('.convite-botoes button').first().textContent();
  checar(
    (primeiro ?? '').includes('Fazer o tour'),
    `na bancada com carteira cheia, o primeiro botão é "${primeiro}" e deveria ser o tour`,
  );
  checar(
    await convite.locator('button:has-text("Recomeçar com os lançamentos de exemplo")').count() === 1,
    'sumiu o botão de recarregar os exemplos na bancada',
  );
  }
  await contexto.close();
}

// ---- E sem a marca da bancada nada disso vale: é a mesma prova pelo avesso.
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 } });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => {
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
    localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  });
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.waitForTimeout(900);
  checar(
    await pagina.locator('.dialog.convite').count() === 0,
    'sem a marca da bancada, o convite voltou depois do tour feito',
  );
  await contexto.close();
}

/*
 * ---- O tour tem de pôr a tela no estado de que o passo precisa.
 *
 * A vista do painel ("Tudo", "Números", "Gráficos", "Lançamentos") fica
 * guardada neste aparelho. Com ela em "Gráficos", QUATRO passos seguidos
 * apontavam para cartões que não estavam na tela — e o tour, que de
 * propósito não quebra quando não acha o alvo, mostrava quatro balões soltos
 * no meio do nada falando de números que a pessoa não via. Nenhum teste
 * pegava: cada peça funcionava, só não estavam juntas.
 *
 * E a vista é dela: tem de estar de volta quando o tour sair.
 */
for (const vista of ['graficos', 'lancamentos', 'numeros']) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 } });
  const pagina = await contexto.newPage();
  await pagina.addInitScript((escolhida) => {
    window.__BANCADA__ = true;
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
    localStorage.setItem('financeiro-pessoal:vista-do-painel', escolhida);
  }, vista);
  await pagina.goto(`http://localhost:${PORTA}/`);
  await pagina.waitForTimeout(900);

  const convite = pagina.locator('.dialog.convite button:has-text("Começar o tour com exemplos")');
  if (await convite.count() !== 1) {
    falhas.push(`[vista ${vista}] o convite não apareceu`);
    await contexto.close();
    continue;
  }
  await convite.click();
  await pagina.waitForTimeout(1000);

  /*
   * O convite tem de SAIR quando o tour começa — e isto só se prova aqui,
   * com a marca da bancada ligada.
   *
   * No app de verdade ele sumia sozinho: a condição dele é "carteira vazia",
   * e carregar os exemplos a enchia. Na bancada, onde ele aparece sempre,
   * nada o fechava — ficava atrás do tour inteiro, com o escurecido dele
   * somado ao do tour e o "Bem-vindo" vazando por dentro do holofote. Nos
   * passos 2 e 3, que são os que mais importam, a tela virava uma sopa.
   *
   * A primeira versão deste guarda ficou no laço de cima, onde a marca está
   * desligada e o convite some por conta própria: passava com o defeito
   * presente. Um guarda no lugar errado é pior que nenhum, porque dá a
   * impressão de que o caso está coberto.
   */
  checar(
    await pagina.locator('.dialog.convite').count() === 0,
    `[vista ${vista}] o convite ficou aberto atrás do tour`,
  );
  checar(
    await pagina.locator('.overlay').count() === 0,
    `[vista ${vista}] sobrou um diálogo escurecendo a tela por trás do tour`,
  );

  const semAlvo = [];
  const total = Number(
    ((await pagina.locator('.tour-contagem').first().textContent()) ?? '').replace(/^.* de /, ''),
  ) || 0;
  for (let passo = 1; passo <= total; passo += 1) {
    await pagina.waitForTimeout(420);
    const estado = await pagina.evaluate(() => ({
      id: document.querySelector('.tour-balao')?.dataset.tourBalao ?? '?',
      tem: Boolean(document.querySelector('.tour-holofote')),
    }));
    if (!estado.tem) semAlvo.push(estado.id);
    await pagina.click('[data-tour-proximo]');
  }
  /*
   * Os mesmos quatro de sempre, e nenhum a mais. Comparar a LISTA, e não só
   * o tamanho dela: trocar um passo conceitual por um que perdeu o alvo
   * manteria a conta e esconderia o defeito.
   */
  checar(
    semAlvo.join(',') === 'boas-vindas,cartao-conceito,recorrentes-editar,fim',
    `[vista ${vista}] passos sem alvo: ${semAlvo.join(', ') || 'nenhum'}`,
  );

  // E a vista dela de volta, sem ter sido gravada por cima.
  await pagina.waitForTimeout(400);
  const depois = await pagina.evaluate(
    () => localStorage.getItem('financeiro-pessoal:vista-do-painel'),
  );
  checar(depois === vista, `[vista ${vista}] o tour gravou "${depois}" por cima da escolha dela`);
  const naTela = await pagina.evaluate(() => {
    const ativo = [...document.querySelectorAll('[aria-pressed="true"]')]
      .map((b) => b.textContent?.trim());
    return ativo;
  });
  const rotulo = { graficos: 'Gráficos', lancamentos: 'Lançamentos', numeros: 'Números' }[vista];
  checar(
    naTela.includes(rotulo),
    `[vista ${vista}] depois do tour o painel ficou em ${naTela.join('/')} e não em ${rotulo}`,
  );
  await contexto.close();
}

/*
 * ---- Abrir o tour pela porta de Ajustes com a carteira VAZIA.
 *
 * O outro caminho para a mesma armadilha: nada impedia alguém de recusar o
 * convite, nunca lançar nada e pedir o tour em Ajustes — e receber vinte e
 * um balões apontando para uma tela com um cartão só.
 */
{
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 860 } });
  const pagina = await contexto.newPage();
  await pagina.addInitScript(() => {
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
    localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  });
  await pagina.goto(`http://localhost:${PORTA}/#/ajustes`);
  await pagina.waitForTimeout(900);

  const vazia = await pagina.evaluate(() => {
    const bruto = localStorage.getItem('financeiro-pessoal');
    return !bruto || JSON.parse(bruto).entries.length === 0;
  });
  checar(vazia, 'a carteira deveria estar vazia para este caso');

  const botao = pagina.locator('button:has-text("Fazer o tour")');
  if (await botao.count() !== 1) {
    falhas.push('não há como abrir o tour em Ajustes numa carteira vazia');
  } else {
    await botao.click();
    await pagina.waitForTimeout(1200);
    checar(
      await pagina.locator('.tour-balao').count() === 1,
      'o tour não abriu pelo botão de Ajustes com a carteira vazia',
    );
    checar(
      await pagina.locator('.empty:has-text("Vamos começar")').count() === 0,
      'o tour abriu por Ajustes sobre a carteira vazia, sem nada para apontar',
    );
    // Andar alguns passos: o defeito aparecia do segundo em diante.
    let cegos = 0;
    for (let passo = 1; passo <= 7; passo += 1) {
      await pagina.waitForTimeout(500);
      if (await pagina.locator('.tour-holofote').count() === 0) cegos += 1;
      await pagina.click('[data-tour-proximo]');
    }
    // Dos sete primeiros, só "boas-vindas" é conceito e não tem alvo.
    checar(cegos <= 1, `abrindo por Ajustes na carteira vazia, ${cegos} dos 7 primeiros passos ficaram sem alvo`);
  }
  await contexto.close();
}

await navegador.close();
servidor.close();

if (falhas.length > 0) {
  console.error('TOUR FALHOU:');
  for (const falha of falhas) console.error(`  - ${falha}`);
  process.exit(1);
}
console.log('tour: ok (notebook, tablet, celular e tela baixa)');
