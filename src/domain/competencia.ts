/**
 * Os dois regimes: quando o dinheiro sai, e a que mês o gasto pertence.
 *
 * ## A diferença, no exemplo que motivou isto
 *
 * O seguro do carro custa R$ 1.420 uma vez por ano, em dezembro.
 *
 * - **Caixa** diz: em dezembro saíram R$ 1.420. Está certo, e é o que você
 *   precisa saber para não passar aperto em dezembro.
 * - **Competência** diz: o seguro custa R$ 118,33 por mês, todo mês. Também
 *   está certo, e é o que você precisa saber para responder *quanto custa a
 *   minha vida*.
 *
 * As duas respostas são verdadeiras e servem a perguntas diferentes. Um app
 * que só tem a primeira faz você achar que dezembro foi um desastre e que nos
 * outros onze meses você foi um santo — e as duas conclusões são falsas.
 *
 * O cartão é o mesmo caso pelo avesso: uma compra de 2 de setembro numa
 * fatura que vence em 10 de outubro **sai** em outubro e **pertence** a
 * setembro.
 *
 * ## Metade disto já existia
 *
 * Todo lançamento sempre guardou as duas datas: `date`, que é a da compra, e
 * `caixa`, que é a de quando o dinheiro sai (ver `faturas.ts`). O app inteiro
 * posiciona pela segunda. A competência do cartão é, literalmente, posicionar
 * pela primeira — o dado está lá desde o começo.
 *
 * O que é novo aqui é o **rateio**: dizer que um gasto cobre mais de um mês.
 *
 * ## O campo é opcional, e ausente quer dizer um mês
 *
 * Carteira que já existe não tem o campo, e continua lida exatamente como
 * sempre foi: a visão de competência nasce idêntica à de caixa, e só diverge
 * nos lançamentos que a pessoa marcar. Nenhuma migração, nenhum dado mexido,
 * e o aparelho que ainda não atualizou continua entendendo o que o outro
 * gravou — um campo que ele não conhece ele ignora.
 */

import { addMonthsToKey, monthKey } from './date.ts';

export type Regime = 'caixa' | 'competencia';

export const REGIMES: { valor: Regime; rotulo: string; explicacao: string }[] = [
  {
    valor: 'caixa',
    rotulo: 'Quando o dinheiro sai',
    explicacao: 'Responde "dá para pagar?". A compra no cartão conta no mês em que a fatura vence.',
  },
  {
    valor: 'competencia',
    rotulo: 'A que mês pertence',
    explicacao: 'Responde "quanto custa o meu mês?". A compra conta no mês em que foi feita, e o gasto anual se divide pelos meses que cobre.',
  },
];

/** O maior rateio que faz sentido, e que protege contra um dedo escorregado. */
export const MAXIMO_DE_MESES = 120;

export function mesesDeCompetencia(entrada: { competenciaMeses?: number | null }): number {
  const bruto = entrada.competenciaMeses;
  if (typeof bruto !== 'number' || !Number.isFinite(bruto)) return 1;
  const inteiro = Math.trunc(bruto);
  if (inteiro <= 1) return 1;
  return Math.min(inteiro, MAXIMO_DE_MESES);
}

/**
 * Divide um valor em centavos por N, sem perder nem inventar centavo.
 *
 * R$ 1.420 em doze dá R$ 118,333… — e doze vezes R$ 118,33 são R$ 1.419,96,
 * quatro centavos a menos. Os centavos que sobram vão para as PRIMEIRAS
 * parcelas, que é a convenção de todo carnê e boleto do Brasil: quem paga
 * paga o arredondamento no começo, não no fim.
 *
 * A soma das fatias é sempre exatamente o total. Isso não é preciosismo: é o
 * que impede o relatório anual de fechar com um erro de centavos que ninguém
 * consegue explicar depois.
 */
export function repartir(total: number, partes: number): number[] {
  if (partes <= 1) return [total];
  const sinal = total < 0 ? -1 : 1;
  const absoluto = Math.abs(total);
  const base = Math.floor(absoluto / partes);
  const resto = absoluto - base * partes;
  return Array.from({ length: partes }, (_, i) => sinal * (base + (i < resto ? 1 : 0)));
}

export interface FatiaDeCompetencia {
  /** O mês a que esta fatia pertence, como `AAAA-MM`. */
  mes: string;
  /** Quanto deste lançamento pertence a este mês, em centavos. */
  valor: number;
  /** Qual fatia é esta, de 1 a `de`. */
  parte: number;
  /** Em quantas fatias o lançamento foi repartido. */
  de: number;
}

/**
 * Em que meses um lançamento entra, e com quanto em cada um.
 *
 * Um lançamento comum dá uma fatia só, com o valor inteiro, no mês da compra
 * — e é por isso que a visão de competência não muda nada para quem nunca
 * marcou um rateio.
 */
export function fatiasDeCompetencia(
  entrada: { date: string; amount: number; competenciaMeses?: number | null },
): FatiaDeCompetencia[] {
  const partes = mesesDeCompetencia(entrada);
  const inicio = monthKey(entrada.date);
  if (partes === 1) return [{ mes: inicio, valor: entrada.amount, parte: 1, de: 1 }];
  const valores = repartir(entrada.amount, partes);
  return valores.map((valor, i) => ({
    mes: addMonthsToKey(inicio, i),
    valor,
    parte: i + 1,
    de: partes,
  }));
}

/**
 * O mês a que o lançamento pertence — o começo do rateio, quando há um.
 *
 * É o espelho de `quandoSai()`: lá a pergunta é quando o dinheiro se move,
 * aqui é a que mês o gasto é atribuído.
 */
export function quandoPertence(entrada: { date: string }): string {
  return entrada.date;
}

/** Um lançamento repartido, para a tela poder dizer "1/12" como diz "2/10". */
export function ehRateado(entrada: { competenciaMeses?: number | null }): boolean {
  return mesesDeCompetencia(entrada) > 1;
}
