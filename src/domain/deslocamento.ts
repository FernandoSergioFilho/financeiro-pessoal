/**
 * Por que este lançamento não está no dia que tem escrito nele.
 *
 * A lista posiciona pelo dia em que o dinheiro se move, e duas coisas separam
 * esse dia da data do lançamento: **a fatura do cartão** e **o dia não útil**.
 * São motivos diferentes e a pessoa precisa saber qual é — a etiqueta antiga
 * dizia "entra na fatura que vence em…" para os dois, e numa conta corrente
 * isso é simplesmente falso. Foi assim que um salário adiantado por causa de
 * um domingo chegou a ser confundido com compra de cartão.
 *
 * Com os feriados no cálculo, o caso do dia não útil deixou de ser raro: são
 * treze datas por ano, mais os fins de semana, e o Carnaval emenda quatro
 * dias seguidos.
 *
 * A explicação é calculada na hora de desenhar, e **não é gravada**. Ela
 * depende da conta, e conta muda — pelo mesmo motivo que `caixa` e
 * `foraDoCaixa` não se gravam (ver `gravavel.ts`).
 */

import { ehFimDeSemana, feriado } from './feriados.ts';
import { temCiclo } from './faturas.ts';
import { formatDate } from './date.ts';
import type { Account, DisplayEntry } from './types.ts';

export interface Deslocamento {
  /** `fatura`: a compra entra na fatura. `diautil`: o banco não abriu. */
  tipo: 'fatura' | 'diautil';
  emoji: string;
  /** O texto que aparece ao parar em cima da etiqueta. */
  titulo: string;
}

/**
 * O que empurrou este lançamento, ou `null` se ele está no próprio dia.
 *
 * `conta` pode faltar (lançamento de uma conta apagada): aí a resposta é a
 * genérica, porque sem a conta não dá para saber se há ciclo de fatura.
 */
export function explicarDeslocamento(
  conta: Account | undefined,
  entrada: Pick<DisplayEntry, 'date' | 'caixa'>,
): Deslocamento | null {
  const caixa = entrada.caixa;
  if (!caixa || caixa === entrada.date) return null;

  if (conta && temCiclo(conta)) {
    return {
      tipo: 'fatura',
      emoji: '💳',
      titulo: `Comprado em ${formatDate(entrada.date)}, entra na fatura que vence em ${formatDate(caixa)}`,
    };
  }

  return {
    tipo: 'diautil',
    emoji: '🏦',
    titulo: `${motivoDoDiaNaoUtil(entrada.date)} O dinheiro se move em ${formatDate(caixa)}.`,
  };
}

/** Por que o dia original não serve: o feriado tem nome, o fim de semana não. */
function motivoDoDiaNaoUtil(data: string): string {
  const nome = feriado(data);
  if (nome) return `${formatDate(data)} é ${nome}, e o banco não abre.`;
  if (ehFimDeSemana(data)) return `${formatDate(data)} cai no fim de semana.`;
  // Não deveria acontecer: algo deslocou a data sem ser fatura nem dia útil.
  return `${formatDate(data)} não é dia útil.`;
}
