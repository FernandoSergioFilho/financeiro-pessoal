/**
 * A reserva de emergência: quantos meses você sobrevive sem renda.
 *
 * É o primeiro número que um planejador pergunta e o app não respondia,
 * embora tivesse as duas metades havia muito tempo — quanto se gasta por mês
 * e quanto está guardado. Antes de investir em qualquer coisa, antes de
 * quitar dívida barata, antes de qualquer meta: a reserva.
 *
 * **O que conta como gasto mensal.** A média das saídas dos últimos meses
 * FECHADOS, pelo dia em que o dinheiro sai. O mês corrente fica de fora
 * porque está pela metade e puxaria a média para baixo.
 *
 * Esta é a medida conservadora de propósito: é quanto custa viver **como se
 * vive hoje**, com restaurante e streaming incluídos. Numa emergência de
 * verdade esses gastos caem, então a reserva calculada aqui dura mais do que
 * diz. Errar para o lado de sobrar é o lado certo de errar. (A medida fina —
 * só os gastos essenciais — exigiria marcar categoria por categoria, e isso é
 * outro item do plano.)
 *
 * **O que conta como guardado.** As contas marcadas como reserva — a marcação
 * em si é `contaEhReserva`, que mora em `caixa.ts` junto das outras perguntas
 * sobre a natureza de uma conta, para não criar um ciclo de importação. O padrão
 * segue a natureza da conta: corrente, poupança e dinheiro entram;
 * investimento e cartão, não. Mas o padrão é só o padrão — quem guarda a
 * reserva num Tesouro Selic marca aquela conta e ela passa a contar, que é o
 * caso mais comum de quem já organizou a vida. Sem essa marcação o app diria
 * "sua reserva cobre 0,2 mês" para alguém com trinta mil guardados.
 *
 * **O alvo não é universal.** Seis meses é a regra para quem tem carteira
 * assinada. Servidor estável suporta três; autônomo, com renda que varia,
 * precisa de doze. Dar um número só a todo mundo seria errar para dois terços
 * das pessoas.
 */

import { formatMoney } from './money.ts';

/** Meses fechados usados para a média de gasto. */
export const MESES_DE_BASE = 6;

/** Os alvos, por estabilidade de renda. */
export const ALVOS = [
  { meses: 3, rotulo: 'Servidor ou renda muito estável' },
  { meses: 6, rotulo: 'Carteira assinada' },
  { meses: 12, rotulo: 'Autônomo ou renda que varia' },
] as const;

export const ALVO_PADRAO = 6;

export type SituacaoDaReserva = 'sem-base' | 'critica' | 'baixa' | 'caminho' | 'completa';

export interface Reserva {
  /** Gasto mensal de referência, em centavos. */
  mensal: number;
  /** Quanto está guardado nas contas marcadas como reserva. */
  guardado: number;
  /** Quantos meses o guardado cobre. `null` quando não há base de gasto. */
  meses: number | null;
  alvoMeses: number;
  /** O valor que fecharia o alvo. */
  alvo: number;
  /** Quanto falta para o alvo, nunca negativo. */
  falta: number;
  situacao: SituacaoDaReserva;
  /**
   * Em quantos meses a reserva fecha, guardando a sobra média de cada mês.
   * `null` quando já está completa, ou quando não sobra nada — e nesse caso
   * dizer "faltam 999 meses" seria pior que não dizer nada.
   */
  mesesParaCompletar: number | null;
}

/**
 * A média de saídas dos meses fechados.
 *
 * Ignora meses sem movimento nenhum: um mês vazio é mês que a pessoa não
 * usou o app, não mês em que ela não gastou, e incluí-lo dividiria a média
 * pela metade. Essa diferença é o que separa um alvo útil de um alvo que
 * ninguém acredita.
 */
export function gastoMensalDeReferencia(saidasPorMes: readonly number[]): number {
  const comMovimento = saidasPorMes.filter((valor) => valor > 0);
  if (comMovimento.length === 0) return 0;
  return Math.round(comMovimento.reduce((a, b) => a + b, 0) / comMovimento.length);
}

/** A sobra média mensal, que é o ritmo com que a reserva cresce. */
export function sobraMensalMedia(sobras: readonly number[]): number {
  if (sobras.length === 0) return 0;
  return Math.round(sobras.reduce((a, b) => a + b, 0) / sobras.length);
}

export function calcularReserva(
  mensal: number,
  guardado: number,
  alvoMeses: number,
  sobraMensal = 0,
): Reserva {
  const alvo = mensal * alvoMeses;
  const falta = Math.max(0, alvo - guardado);
  const meses = mensal > 0 ? guardado / mensal : null;

  let situacao: SituacaoDaReserva;
  if (meses === null) situacao = 'sem-base';
  else if (meses >= alvoMeses) situacao = 'completa';
  else if (meses < 1) situacao = 'critica';
  else if (meses < 3) situacao = 'baixa';
  else situacao = 'caminho';

  const mesesParaCompletar =
    falta > 0 && sobraMensal > 0 ? Math.ceil(falta / sobraMensal) : null;

  return { mensal, guardado, meses, alvoMeses, alvo, falta, situacao, mesesParaCompletar };
}

/** A frase que resume a situação, para a tela não ter que montá-la. */
export function frase(r: Reserva): string {
  if (r.situacao === 'sem-base') {
    return 'Ainda não tenho meses fechados o bastante para saber quanto você gasta por mês.';
  }
  const meses = (r.meses ?? 0).toFixed(1).replace('.', ',');
  if (r.situacao === 'completa') {
    return `Sua reserva cobre ${meses} meses — o alvo de ${r.alvoMeses} está cumprido.`;
  }
  return `Sua reserva cobre ${meses} ${(r.meses ?? 0) < 2 ? 'mês' : 'meses'}. Faltam ${formatMoney(r.falta)} para os ${r.alvoMeses} meses.`;
}

/** O que fazer com isso — o conselho que segue do número, e não genérico. */
export function recomendacao(r: Reserva): string | null {
  switch (r.situacao) {
    case 'critica':
      return 'Com menos de um mês guardado, qualquer imprevisto vira dívida. Antes de investir em qualquer outra coisa, complete pelo menos um mês.';
    case 'baixa':
      return 'Você já tem de onde tirar para um susto pequeno. O próximo degrau são três meses, que é o que cobre uma recolocação curta.';
    case 'caminho':
      return 'A reserva já segura um aperto sério. Daqui em diante dá para dividir o que sobra entre completar o alvo e começar a investir.';
    case 'completa':
      return 'Reserva fechada. O que sobrar a partir daqui pode ir para objetivos de prazo mais longo — e deve render mais do que ela.';
    default:
      return null;
  }
}
