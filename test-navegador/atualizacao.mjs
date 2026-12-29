/**
 * Subir uma atualização não pode mexer no que já existe.
 *
 * O requisito, dito por quem usa o app: "quando for pra subir, é pra subir as
 * atualizações, não é pra mudar, criar ou excluir os lançamentos, contas e
 * demais configurações existentes".
 *
 * É um requisito de verdade e ele tem onde quebrar. Os dados moram no
 * navegador, e `data/schema.ts` roda um `migrate()` em TODA abertura do app.
 * Hoje ele só acrescenta o que falta — mas é exatamente o lugar onde um dia
 * alguém vai "limpar" um campo, "normalizar" uma data ou "consertar" um
 * registro antigo, e a carteira de quem já usa vai junto.
 *
 * Esta sonda carrega uma carteira GRAVADA PELA VERSÃO ANTERIOR
 * (`carteiras/producao.json`, capturada de uma build de produção de verdade),
 * abre o app novo em cima dela, caminha pelas seis páginas, recarrega duas
 * vezes — e exige que tudo continue exatamente igual, campo por campo.
 *
 * Não é "parece que não mexeu": é a comparação de cada lançamento, cada
 * conta, cada recorrente, cada parcelada e cada categoria.
 */

import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';

const ARQUIVO = new URL('../financeiro.html', import.meta.url);
const CARTEIRA = readFileSync(new URL('./carteiras/producao.json', import.meta.url), 'utf8');
const PORTA = 4654;

const falhas = [];
const checar = (condicao, mensagem) => { if (!condicao) falhas.push(mensagem); };

const servidor = createServer((_pedido, resposta) => {
  resposta.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  resposta.end(readFileSync(ARQUIVO));
});
await new Promise((pronto) => servidor.listen(PORTA, pronto));

const navegador = await chromium.launch();
const contexto = await navegador.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
const pagina = await contexto.newPage();

// A carteira entra ANTES de a versão nova abrir pela primeira vez, que é o
// que acontece quando o deploy chega no aparelho de quem já usava o app.
await pagina.addInitScript((dados) => {
  if (!localStorage.getItem('financeiro-pessoal')) {
    localStorage.setItem('financeiro-pessoal', dados);
    localStorage.setItem('financeiro-pessoal:novidades-vistas', 'em-dia');
    localStorage.setItem('financeiro-pessoal:tour-feito', 'sim');
    localStorage.setItem('financeiro-pessoal:tema', 'escuro');
  }
}, CARTEIRA);

/**
 * O retrato da carteira: cada registro INTEIRO, e não uma lista de campos
 * escolhidos a dedo.
 *
 * A primeira versão desta prova listava os campos que eu achava importantes,
 * e por isso deixou passar a falsificação mais sorrateira das três: uma
 * migração que ACRESCENTA um campo (`notes: ''` em todo lançamento) não
 * aparecia, porque o campo acrescentado não estava na minha lista. Um campo
 * que eu não pensei em listar é justamente o que uma migração futura vai
 * mexer.
 *
 * Agora é o objeto inteiro, com as chaves em ordem alfabética para a ordem
 * de serialização não contar como diferença. Qualquer campo novo, removido
 * ou alterado aparece.
 */
const retrato = () => pagina.evaluate(() => {
  const bruto = localStorage.getItem('financeiro-pessoal');
  if (!bruto) return null;
  const d = JSON.parse(bruto);
  const inteiro = (o) => JSON.stringify(o, Object.keys(o).sort());
  return {
    lancamentos: d.entries.map(inteiro).sort(),
    contas: d.accounts.map(inteiro).sort(),
    recorrentes: d.recurring.map(inteiro).sort(),
    parceladas: d.purchases.map(inteiro).sort(),
    categorias: d.categories.map(inteiro).sort(),
    tombstones: (d.tombstones ?? []).map(inteiro).sort(),
    chaves: Object.keys(localStorage).filter((k) => k.startsWith('financeiro-pessoal')).sort(),
  };
});

// A carteira como a versão anterior a gravou, lida do próprio arquivo.
const original = JSON.parse(CARTEIRA);

await pagina.goto(`http://localhost:${PORTA}/`);
await pagina.waitForTimeout(1500);

const logoAoAbrir = await retrato();
checar(logoAoAbrir !== null, 'a carteira sumiu de localStorage assim que o app novo abriu');

// Caminha pelo app inteiro e recarrega duas vezes: é o uso de um dia.
for (const rota of ['painel', 'lancamentos', 'recorrentes', 'parceladas', 'investimentos', 'ajustes']) {
  await pagina.goto(`http://localhost:${PORTA}/#/${rota}`);
  await pagina.waitForTimeout(450);
}
await pagina.reload();
await pagina.waitForTimeout(1300);
await pagina.goto(`http://localhost:${PORTA}/#/painel`);
await pagina.waitForTimeout(700);
await pagina.reload();
await pagina.waitForTimeout(1300);

const agora = await retrato();

if (logoAoAbrir && agora) {
  // 1. Contra o ARQUIVO original: os números têm de bater com o que a versão
  //    anterior gravou, e não só com o que o app novo leu de si mesmo.
  const contagens = [
    ['lançamentos', original.entries.length, agora.lancamentos.length],
    ['contas', original.accounts.length, agora.contas.length],
    ['contas recorrentes', original.recurring.length, agora.recorrentes.length],
    ['compras parceladas', original.purchases.length, agora.parceladas.length],
    ['categorias', original.categories.length, agora.categorias.length],
  ];
  for (const [nome, antes, depois] of contagens) {
    checar(
      antes === depois,
      `a atualização MUDOU a quantidade de ${nome}: a versão anterior tinha ${antes} e a nova mostra ${depois}`,
    );
  }

  // 2. Contra o ARQUIVO: cada registro, inteiro, como a versão anterior
  //    gravou. É esta comparação que pega a migração que ACRESCENTA um
  //    campo — o primeiro retrato já teria o campo acrescentado, então
  //    comparar só o app consigo mesmo não bastaria.
  const inteiroNoArquivo = (o) => JSON.stringify(o, Object.keys(o).sort());
  const doArquivo = {
    lancamentos: original.entries.map(inteiroNoArquivo).sort(),
    contas: original.accounts.map(inteiroNoArquivo).sort(),
    recorrentes: original.recurring.map(inteiroNoArquivo).sort(),
    parceladas: original.purchases.map(inteiroNoArquivo).sort(),
    categorias: original.categories.map(inteiroNoArquivo).sort(),
  };
  for (const parte of Object.keys(doArquivo)) {
    const naVersaoAnterior = doArquivo[parte];
    const naVersaoNova = agora[parte];
    if (JSON.stringify(naVersaoAnterior) === JSON.stringify(naVersaoNova)) continue;
    const sumiram = naVersaoAnterior.filter((x) => !naVersaoNova.includes(x));
    const nasceram = naVersaoNova.filter((x) => !naVersaoAnterior.includes(x));
    checar(false,
      `a atualização ALTEROU ${parte} em relação ao que a versão anterior tinha gravado.`
      + (sumiram.length ? `\n      sumiram ou mudaram ${sumiram.length}: ${sumiram.slice(0, 1).join('')}` : '')
      + (nasceram.length ? `\n      nasceram ou mudaram ${nasceram.length}: ${nasceram.slice(0, 1).join('')}` : ''),
    );
  }

  // 3. E o app não pode mexer sozinho enquanto a pessoa navega.
  for (const parte of ['lancamentos', 'contas', 'recorrentes', 'parceladas', 'categorias', 'tombstones']) {
    const antes = logoAoAbrir[parte];
    const depois = agora[parte];
    if (JSON.stringify(antes) === JSON.stringify(depois)) continue;
    const sumiram = antes.filter((x) => !depois.includes(x));
    const nasceram = depois.filter((x) => !antes.includes(x));
    checar(false,
      `a atualização ALTEROU ${parte} só de abrir e navegar.`
      + (sumiram.length ? `\n      sumiram ou mudaram ${sumiram.length}: ${sumiram.slice(0, 2).join(' / ')}` : '')
      + (nasceram.length ? `\n      nasceram ${nasceram.length}: ${nasceram.slice(0, 2).join(' / ')}` : ''),
    );
  }

  // 4. As configurações do aparelho continuam lá.
  for (const chave of ['financeiro-pessoal:tema', 'financeiro-pessoal:tour-feito']) {
    checar(
      agora.chaves.includes(chave),
      `a atualização apagou a configuração "${chave}"`,
    );
  }
}

await navegador.close();
servidor.close();

if (falhas.length) {
  console.error('ATUALIZAÇÃO FALHOU — ela mexeu em dados que já existiam:');
  for (const falha of falhas) console.error(`  - ${falha}`);
  process.exit(1);
}
console.log(`atualização: ok (${original.entries.length} lançamentos, ${original.accounts.length} contas, ${original.recurring.length} recorrentes intactos)`);
