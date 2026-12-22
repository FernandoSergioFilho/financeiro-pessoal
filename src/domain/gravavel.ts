/**
 * O que de um lançamento pode ser gravado — e o que é só da tela.
 *
 * `DisplayEntry` tem dois campos que **não existem no dado**: `caixa`, o dia
 * em que o dinheiro se move, e `foraDoCaixa`, que marca o rendimento que ficou
 * dentro do investimento. Os dois são calculados a cada montagem da lista, em
 * `state/selectors.ts`, porque dependem da CONTA — e a conta muda.
 *
 * Gravar um deles junto com o lançamento é guardar uma conclusão em vez do
 * fato que a produz, e o estrago apareceu assim:
 *
 *   O salário dela cai no dia 10. Em janeiro de 2027 o dia 10 é um domingo,
 *   então a projeção antecipa a entrada para sexta, 08/01 — e carrega
 *   `caixa: 2027-01-08`. Ela abriu essa ocorrência e mudou a data para
 *   29/12/2026. O lançamento foi gravado com a data nova **e com o `caixa`
 *   velho colado nele**, e a lista posiciona pelo `caixa`: o salário de 29 de
 *   dezembro passou a aparecer em 8 de janeiro, com a etiqueta de cartão
 *   numa conta corrente.
 *
 * O campo não envelhece: ele fica errado para sempre, e nenhuma edição
 * posterior o corrige, porque nada no app volta a escrevê-lo.
 */

import type { DisplayEntry, Entry } from './types.ts';

/** As chaves que a tela acrescenta e o armazenamento não deve ver. */
const DERIVADOS = ['caixa', 'foraDoCaixa'] as const;

/**
 * O lançamento sem os campos que a tela calcula.
 *
 * Devolve o **mesmo objeto** quando não há nada a tirar: a limpeza roda em
 * toda carga e em toda sincronização, e trocar a identidade de mil
 * lançamentos sem necessidade faria a lista inteira redesenhar à toa.
 */
export function semCamposDerivados<T extends object>(entrada: T): T {
  if (!DERIVADOS.some((chave) => chave in entrada)) return entrada;
  const limpo = { ...entrada } as Record<string, unknown>;
  for (const chave of DERIVADOS) delete limpo[chave];
  return limpo as T;
}

/**
 * Idem para uma lista, devolvendo **a mesma lista** quando não há o que tirar.
 *
 * A identidade importa aqui: isto roda em toda carga e em toda sincronização,
 * e uma lista nova a cada vez redesenharia a tela inteira sem nada ter
 * mudado.
 */
export function entriesGravaveis(entries: Entry[]): Entry[] {
  if (!entries.some(temCampoDerivado)) return entries;
  return entries.map((entrada) => semCamposDerivados(entrada));
}

/** Para o teste e para quem precise checar: sobrou campo de tela aqui? */
export function temCampoDerivado(entrada: Entry | DisplayEntry): boolean {
  return DERIVADOS.some((chave) => chave in entrada);
}

/**
 * Quais lançamentos chegaram com o estrago — para o app poder CONTAR.
 *
 * A limpeza é silenciosa por natureza: ela conserta e segue. Mas quem viu um
 * salário no mês errado quer saber se havia outros, e depois de limpos não há
 * mais como procurar. Então a conta é feita antes, uma vez, na carga.
 */
export function lancamentosComCampoDerivado(entries: readonly Entry[]): Entry[] {
  return entries.filter(temCampoDerivado);
}
