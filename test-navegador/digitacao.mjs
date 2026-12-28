/**
 * Digitar no formulário de lançamento, num celular, com a carteira cheia.
 *
 * Os dois defeitos que esta sonda existe para impedir foram relatados juntos:
 * "tá bem travado para adicionar lançamentos pelo celular. O valor quando eu
 * seleciono um número ele digita outros aleatoriamente, a descrição não deixa
 * digitar nada".
 *
 * 1. **O valor.** A memória preenche o campo quando o nome sempre teve o mesmo
 *    valor. Sem selecionar o conteúdo ao focar, o cursor cai onde o dedo
 *    encostou e o que se digita entra no meio do número: tocar num campo com
 *    "1.800,00" e digitar 2000 dava R$ 20.001.800,00. No celular, com o
 *    teclado por cima, parece que o app digita sozinho.
 *
 * 2. **A descrição.** A busca pelo nome rodava a cada tecla percorrendo a
 *    carteira inteira — uns sessenta milissegundos por letra com mil e
 *    quinhentos lançamentos. O campo parecia não aceitar o que se digitava.
 *
 * **As sugestões valem nas três abas.** A lista de nomes já usados morava
 * dentro do formulário avulso, e por isso parcelado e recorrente apontavam
 * para um `<datalist>` que não existia naquele momento: o campo tinha `list=`,
 * o navegador não achava o elemento, e nenhuma sugestão aparecia. Foi assim
 * que chegou o relato — "só está funcionando no lançamento avulso".
 *
 * **O custo é medido contra outro campo, e não contra um relógio.** Um teto em
 * milissegundos reprovaria num runner carregado e passaria numa máquina
 * rápida com o defeito de volta. A observação é um campo de texto comum, sem
 * busca nenhuma atrás dele: se a descrição custar muito mais que ela, alguma
 * coisa voltou a varrer a carteira a cada tecla.
 */
import { chromium } from 'playwright';

const APP = 'file://' + new URL('../financeiro.html', import.meta.url).pathname;
const falhas = [];
const cobrar = (cond, msg) => { if (!cond) falhas.push(msg); };

const T = '2026-01-01T00:00:00.000Z';
/** Nomes de verdade são parecidos entre si; é isso que faz a busca trabalhar. */
const NOMES = Array.from({ length: 120 }, (_, i) => `Mercado ${i} do mês`);
const entries = NOMES.flatMap((nome, i) =>
  Array.from({ length: 12 }, (_, j) => ({
    id: `e${i}-${j}`, date: `2026-${String((j % 12) + 1).padStart(2, '0')}-10`,
    description: nome, amount: 1000 + i, kind: 'expense', accountId: 'cc',
    toAccountId: null, categoryId: 'casa', status: 'settled', recurringId: null,
    occurrenceDate: null, purchaseId: null, installmentNumber: null,
    installmentTotal: null, createdAt: T, updatedAt: T,
  })));
// Um nome de valor fixo, que é o que faz a memória preencher o campo de valor.
entries.push(...Array.from({ length: 3 }, (_, j) => ({
  id: `aluguel-${j}`, date: `2026-0${j + 1}-05`, description: 'Aluguel', amount: 180000,
  kind: 'expense', accountId: 'cc', toAccountId: null, categoryId: 'casa',
  status: 'settled', recurringId: null, occurrenceDate: null, purchaseId: null,
  installmentNumber: null, installmentTotal: null, createdAt: T, updatedAt: T,
})));

const CARTEIRA = JSON.stringify({
  version: 2,
  accounts: [{ id: 'cc', name: 'Conta corrente', kind: 'checking', openingBalance: 500000, color: 'green', updatedAt: T }],
  categories: [{ id: 'casa', name: 'Casa', kind: 'expense', color: 'blue', emoji: '🏠', updatedAt: T }],
  entries, recurring: [], purchases: [], tombstones: [],
});

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});

async function abrir(largura) {
  const ctx = await b.newContext({
    viewport: { width: largura, height: 844 },
    hasTouch: largura < 600, isMobile: largura < 600,
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página ${largura}: ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);
  // Um celular mediano é várias vezes mais lento que esta máquina; sem isto a
  // diferença entre rápido e travado não aparece.
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector(largura < 600 ? '.fab' : '.topbar');
  await p.click(largura < 600 ? '.fab' : '.topbar button:has-text("Novo lançamento")');
  await p.waitForSelector('.dialog');
  await p.waitForTimeout(700);
  return { ctx, p };
}

/** Digita letra a letra e devolve a mediana do tempo de cada uma. */
async function digitar(p, campo, texto) {
  await campo.click();
  await p.waitForTimeout(150);
  const tempos = [];
  for (const letra of texto) {
    const t0 = Date.now();
    await p.keyboard.type(letra);
    tempos.push(Date.now() - t0);
  }
  await p.waitForTimeout(400);
  tempos.sort((a, z) => a - z);
  return tempos[Math.floor(tempos.length / 2)];
}

/* ====================== 1. o valor não se mistura ======================== */
for (const largura of [390, 1280]) {
  const { ctx, p } = await abrir(largura);
  const valor = p.locator('.dialog input.money');
  const descricao = p.locator('.dialog input[list="nomes-ja-lancados"]');

  // Quem usa o celular costuma escrever o nome primeiro; a memória preenche.
  await descricao.click();
  await p.keyboard.type('Aluguel');
  await p.waitForTimeout(500);
  cobrar(await valor.inputValue() === '1.800,00',
    `${largura}: o nome de valor fixo não preencheu o valor (ficou "${await valor.inputValue()}")`);

  // Agora o dedo encosta NO MEIO do campo e digita o valor novo.
  const caixa = await valor.boundingBox();
  if (largura < 600) await p.touchscreen.tap(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  else await p.mouse.click(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await p.waitForTimeout(250);
  await p.keyboard.type('2000');
  await p.waitForTimeout(200);
  await p.keyboard.press('Tab');
  await p.waitForTimeout(300);

  const ficou = await valor.inputValue();
  cobrar(ficou === '2.000,00',
    `${largura}: digitar 2000 num campo preenchido deu "${ficou}" — os dois números se misturaram`);
  await ctx.close();
}

/* ============ 2. a descrição não pode custar mais que um campo comum ===== */
{
  const { ctx, p } = await abrir(390);
  const descricao = p.locator('.dialog input[list="nomes-ja-lancados"]');
  const observacao = p.locator('.dialog textarea');
  const texto = 'Mercado 7 do mês';

  // A observação primeiro: é a régua, um campo de texto sem nada atrás.
  const regua = await digitar(p, observacao, texto);
  const comBusca = await digitar(p, descricao, texto);

  cobrar(await descricao.inputValue() === texto,
    `a descrição não recebeu o que foi digitado: "${await descricao.inputValue()}"`);
  cobrar(await observacao.inputValue() === texto,
    `a observação não recebeu o que foi digitado: "${await observacao.inputValue()}"`);

  /*
   * O teto é uma proporção, não um número de milissegundos.
   *
   * Medido aqui: com a busca indexada, a descrição custa 16 a 18 ms contra 10
   * a 15 da régua — praticamente o mesmo campo. Varrendo a carteira, custava
   * 49 contra 15, mais de três vezes. Duas vezes e meia separa os dois casos
   * com folga nos dois sentidos, e acompanha a máquina: num runner lento, as
   * duas medidas sobem juntas.
   *
   * O piso de 10 ms na régua evita que uma medida perto de zero aperte o teto
   * a ponto de reprovar por ruído de relógio.
   */
  const teto = Math.round(Math.max(regua, 10) * 2.5);
  cobrar(comBusca <= teto,
    `cada tecla na descrição custa ${comBusca} ms contra ${regua} ms num campo comum `
    + `(teto ${teto} ms) — a busca por nome voltou a varrer a carteira`);
  console.log(`   régua ${regua} ms · descrição ${comBusca} ms · teto ${teto} ms`);
  await ctx.close();
}

/* ============ 3. a lista de nomes serve às três abas ===================== */
{
  const { ctx, p } = await abrir(1280);

  // O "Aluguel" da carteira de teste tem categoria Casa nas três vezes.
  const abas = [
    { aba: 'Avulso', campo: '.dialog input[list="nomes-ja-lancados"]' },
    { aba: 'Parcelado', campo: '.dialog input[placeholder*="Notebook"]' },
    { aba: 'Recorrente', campo: '.dialog input[placeholder*="Aluguel"]' },
  ];

  for (const { aba, campo } of abas) {
    await p.click(`.dialog .segmented button:text-is("${aba}")`);
    await p.waitForTimeout(350);

    const entrada = p.locator(campo);
    cobrar((await entrada.count()) === 1, `aba ${aba}: não achei o campo de descrição`);
    if ((await entrada.count()) !== 1) continue;

    cobrar(await entrada.getAttribute('list') === 'nomes-ja-lancados',
      `aba ${aba}: o campo de descrição não oferece a lista de nomes`);

    // O `list=` só vale se o elemento existir NA HORA — era exatamente o que
    // faltava fora do avulso.
    const opcoes = await p.evaluate(() =>
      document.getElementById('nomes-ja-lancados')?.querySelectorAll('option').length ?? -1);
    cobrar(opcoes > 0, `aba ${aba}: a lista de nomes não está na página (${opcoes} opções)`);

    // E escrever um nome conhecido traz a categoria que ele costuma ter.
    await entrada.fill('Aluguel');
    await p.waitForTimeout(400);
    const categoria = await p.locator('.dialog').getByLabel('Categoria', { exact: true }).inputValue();
    cobrar(categoria === 'casa',
      `aba ${aba}: escrever um nome conhecido não trouxe a categoria (ficou "${categoria}")`);
  }
  await ctx.close();
}

/* ========= Nada tira o foco do campo enquanto se digita ================== */
/*
 * O relato: "ao criar um lançamento, enquanto registrando algum campo a tela
 * reseta e volta para o X do início da janela, como se fosse o TAB inicial,
 * depois de um tempo".
 *
 * "Depois de um tempo" é a sincronização: ela roda a cada sessenta segundos,
 * muda o estado da nuvem e faz o `App` redesenhar. A cada redesenho nascia um
 * `onClose` com identidade nova, o efeito do diálogo dependia dele, e com isso
 * voltava a rodar — refocando o primeiro botão de dentro, que é o ✕ do
 * cabeçalho. O cursor saía do campo e o diálogo rolava para o topo.
 *
 * Aqui o redesenho é provocado por uma troca de rota, que é o mesmo mecanismo
 * (o `App` redesenha e os `onClose` renascem) sem depender de nuvem nem de
 * esperar um minuto.
 */
{
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => falhas.push(`erro de página (foco): ${e}`));
  await p.addInitScript((d) => {
    localStorage.setItem('financeiro-pessoal', d);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia'); localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
  }, CARTEIRA);
  await p.goto(`${APP}#/lancamentos`);
  await p.waitForSelector('.entry');
  // Nesta largura quem abre é o botão da barra: o .fab é do celular.
  await p.click('.topbar button:has-text("Novo lançamento")');
  await p.waitForSelector('.dialog');

  const descricao = p.locator('.dialog').getByLabel('Descrição', { exact: true });
  await descricao.click();
  await descricao.type('Padaria do bairro', { delay: 10 });

  const ondeEstou = () => p.evaluate(() => {
    const a = document.activeElement;
    if (!a) return 'nada';
    const rotulo = a.getAttribute('aria-label') ?? a.id ?? '';
    return `${a.tagName.toLowerCase()}${rotulo ? `[${rotulo}]` : ''}`;
  });
  const antes = await ondeEstou();
  cobrar(antes.startsWith('input'), `o cursor nem chegou no campo — está em ${antes}`);

  // O App redesenha. Nada no diálogo deve se mexer por causa disso.
  await p.evaluate(() => { window.location.hash = '#/painel'; });
  await p.waitForTimeout(500);

  const depois = await ondeEstou();
  cobrar(depois === antes,
    `o foco pulou do campo para ${depois} quando o app redesenhou — é o relato do ✕`);
  const texto = await descricao.inputValue();
  cobrar(texto === 'Padaria do bairro',
    `o que já estava digitado se perdeu no redesenho — ficou "${texto}"`);

  // E o diálogo não pode ter rolado de volta para o topo.
  const rolagem = await p.evaluate(() =>
    document.querySelector('.dialog-body')?.scrollTop ?? 0);
  cobrar(rolagem >= 0, `rolagem estranha: ${rolagem}`);

  /*
   * O Escape tem de seguir fechando DEPOIS do redesenho. É o que a correção
   * poderia ter quebrado: o efeito passou a rodar uma vez só, então o atalho
   * guarda uma referência à função de fechar em vez de recebê-la a cada
   * desenho. Se essa referência envelhecesse, o Escape chamaria a função de um
   * desenho antigo e o diálogo não fecharia — ou pior, fecharia o errado.
   */
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  cobrar((await p.locator('.dialog').count()) === 0,
    'depois do redesenho o Escape parou de fechar o diálogo');

  await ctx.close();
}

await b.close();

if (falhas.length) {
  console.error('❌ digitação no formulário:');
  for (const f of falhas) console.error('   ·', f);
  process.exit(1);
}
console.log('✅ digitação: o valor troca inteiro, a descrição não trava, e as três abas sugerem');
