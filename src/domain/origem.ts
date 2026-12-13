/**
 * De onde o lançamento veio: avulso, parcela de uma compra, ou recorrente.
 *
 * É o mesmo vocabulário das três abas de "+ Novo lançamento" — Avulso,
 * Parcelado, Recorrente —, e de propósito: o filtro responde na lista com as
 * mesmas palavras com que a pessoa criou o lançamento.
 *
 * **Por que é um eixo à parte, e não mais opções no filtro de tipo.** Um
 * lançamento tem as três coisas ao mesmo tempo: é uma saída, está em aberto, e
 * é uma parcela. Enfiar "parcelado" na mesma fila de "saídas" obrigaria a
 * escolher entre duas perguntas que não competem — e "as saídas parceladas que
 * estão atrasadas", que é a pergunta de quem quer saber no que o cartão está
 * comprometido, deixaria de ter resposta.
 *
 * A ordem de desempate importa num caso só: uma parcela que tenha vindo de uma
 * regra recorrente conta como parcelada, porque é a compra dividida que
 * explica por que ela existe e quando termina.
 */

import type { DisplayEntry } from './types.ts';

export type OrigemDaLista = 'tudo' | 'avulso' | 'parcelado' | 'recorrente';

export const ORIGENS: { valor: OrigemDaLista; rotulo: string; explicacao: string }[] = [
  { valor: 'tudo', rotulo: 'Tudo', explicacao: 'Avulsos, parcelados e recorrentes juntos.' },
  { valor: 'avulso', rotulo: 'Avulsos', explicacao: 'Lançados um a um, sem repetir nem parcelar.' },
  { valor: 'parcelado', rotulo: 'Parcelados', explicacao: 'Parcelas de uma compra dividida.' },
  { valor: 'recorrente', rotulo: 'Recorrentes', explicacao: 'O que se repete, como assinatura e aluguel.' },
];

/** A origem de um lançamento — sempre uma, e sempre uma só. */
export function origemDoLancamento(entry: DisplayEntry): Exclude<OrigemDaLista, 'tudo'> {
  if (entry.purchaseId) return 'parcelado';
  if (entry.recurringId) return 'recorrente';
  return 'avulso';
}

export function passaNaOrigem(entry: DisplayEntry, origem: OrigemDaLista): boolean {
  return origem === 'tudo' || origemDoLancamento(entry) === origem;
}

export function filtrarPorOrigem(
  entradas: readonly DisplayEntry[],
  origem: OrigemDaLista,
): DisplayEntry[] {
  if (origem === 'tudo') return [...entradas];
  return entradas.filter((entrada) => passaNaOrigem(entrada, origem));
}

/**
 * O sufixo que os rótulos do painel ganham, para o número não ficar ambíguo.
 *
 * No feminino porque é com "Entradas", "Saídas" e "Sobra" que ele se junta —
 * a primeira versão devolvia o masculino e o painel exibiu "SAÍDAS
 * PARCELADOS", que apareceu na captura antes de ir para o ar. A forma existe
 * pelo mesmo motivo que em `situacao.ts`: "Saídas parceladas", mas "Sobra
 * parcelada".
 */
export function sufixoDaOrigem(
  origem: OrigemDaLista,
  forma: 'plural' | 'singular' = 'plural',
): string {
  const plural = forma === 'plural';
  if (origem === 'avulso') return plural ? ' avulsas' : ' avulsa';
  if (origem === 'parcelado') return plural ? ' parceladas' : ' parcelada';
  if (origem === 'recorrente') return plural ? ' recorrentes' : ' recorrente';
  return '';
}
