/**
 * O dinheiro não se move no fim de semana.
 *
 * Uma conta cadastrada para o dia 5 não sai no dia 5 quando o dia 5 é um
 * domingo, e num fluxo de caixa isso não é detalhe: é a diferença entre o
 * saldo de sexta e o de segunda, que é exatamente onde o aperto aparece.
 *
 * **Entrada antecipa, saída posterga.** É o que os bancos fazem no Brasil: o
 * salário do dia 5 cai na sexta, dia 3; o boleto do dia 5 é pago na segunda,
 * dia 7. As duas regras andam para lados opostos de propósito — juntar as duas
 * numa só faria o salário atrasar, que é justamente o que ninguém vê acontecer.
 *
 * **O que isto NÃO ajusta:** a data que a pessoa digitou. Se ela lançou um
 * gasto num sábado, foi num sábado que ela gastou — cartão e Pix funcionam no
 * fim de semana. A regra vale para as datas que o app **deriva**: a ocorrência
 * de uma conta recorrente e o vencimento de uma fatura.
 *
 * **Feriados contam**, e são os bancários — Carnaval e Corpus Christi
 * incluídos, Quarta-feira de Cinzas não. O porquê da escolha está em
 * `feriados.ts`; aqui só interessa que um dia pode não ser útil por mais de
 * um motivo, e que quem chama não precisa saber qual.
 */

import { addDays } from './date.ts';
import { ehFeriado, ehFimDeSemana } from './feriados.ts';

export { ehFimDeSemana };

/** O dia é útil? Não é fim de semana nem feriado bancário nacional. */
export function ehDiaUtil(iso: string): boolean {
  return !ehFimDeSemana(iso) && !ehFeriado(iso);
}

/**
 * O limite de passos da busca pelo dia útil.
 *
 * Com feriados, a emenda mais longa do calendário brasileiro é o Carnaval —
 * sábado, domingo, segunda e terça, quatro dias. Natal e Ano-Novo em certos
 * anos chegam a três. Dez é folga de sobra e é o que impede um laço infinito
 * caso uma lista futura de feriados cubra uma semana inteira por engano: em
 * vez de travar a tela, a função devolve a data que recebeu.
 */
const MAXIMO_DE_PASSOS = 10;

/** O primeiro dia útil em `iso` ou antes dele. */
export function diaUtilAnterior(iso: string): string {
  let dia = iso;
  for (let i = 0; i < MAXIMO_DE_PASSOS && !ehDiaUtil(dia); i += 1) dia = addDays(dia, -1);
  return ehDiaUtil(dia) ? dia : iso;
}

/** O primeiro dia útil em `iso` ou depois dele. */
export function diaUtilSeguinte(iso: string): string {
  let dia = iso;
  for (let i = 0; i < MAXIMO_DE_PASSOS && !ehDiaUtil(dia); i += 1) dia = addDays(dia, 1);
  return ehDiaUtil(dia) ? dia : iso;
}

/**
 * Quando o dinheiro se move de verdade, para uma data que o app derivou.
 *
 * Entrada antecipa, saída posterga. A transferência entre contas próprias
 * segue a regra da saída: quem manda é quem paga.
 */
export function ajustarParaDiaUtil(iso: string, kind: 'income' | 'expense' | 'transfer'): string {
  if (ehDiaUtil(iso)) return iso;
  return kind === 'income' ? diaUtilAnterior(iso) : diaUtilSeguinte(iso);
}
