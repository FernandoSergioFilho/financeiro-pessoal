/**
 * Os dias em que o dinheiro não se move no Brasil.
 *
 * **O calendário aqui é o BANCÁRIO, e não o das leis.** A diferença importa e
 * é deliberada: Carnaval (segunda e terça) e Corpus Christi são *ponto
 * facultativo*, não feriado nacional por lei — mas os bancos não abrem, a
 * compensação não roda e o boleto não é pago. Num fluxo de caixa o que vale é
 * se o dinheiro andou, não o que diz o decreto. A referência é o calendário
 * de feriados bancários nacionais.
 *
 * Pelo mesmo motivo **a Quarta-feira de Cinzas é dia útil**: o banco abre ao
 * meio-dia e a compensação do dia acontece.
 *
 * **O que fica de fora, de propósito:** feriados estaduais e municipais. São
 * centenas, mudam por cidade, e errar para mais seria pior do que errar para
 * menos — dizer que um dia útil não é útil empurra um pagamento que de fato
 * aconteceu. Quem quiser precisão municipal precisará de uma lista própria, e
 * o desenho abaixo aceita isso sem reescrita: `ehFeriado` responde por uma
 * data, e nada mais no app sabe de onde a resposta veio.
 *
 * **A Consciência Negra só vale a partir de 2024.** Virou feriado nacional
 * pela Lei 14.759/2023; antes disso era estadual em parte do país. Um
 * lançamento de 2022 não deve ser empurrado por um feriado que não existia.
 */

import { addDays, weekday } from './date.ts';

/** Feriados de data fixa, como `MM-DD`. */
const FIXOS: Record<string, string> = {
  '01-01': 'Confraternização Universal',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência',
  '10-12': 'Nossa Senhora Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação da República',
  '12-25': 'Natal',
};

/** Lei 14.759/2023: nacional a partir de 2024. */
const CONSCIENCIA_NEGRA = { md: '11-20', desde: 2024, nome: 'Consciência Negra' };

/**
 * O domingo de Páscoa, pelo algoritmo gregoriano anônimo (Meeus/Jones/Butcher).
 *
 * Três feriados bancários saem daí — Carnaval, Sexta-feira Santa e Corpus
 * Christi —, então a data da Páscoa é a única conta de calendário que este
 * módulo precisa fazer.
 */
export function pascoa(ano: number): string {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const total = h + l - 7 * m + 114;
  const mes = Math.floor(total / 31);
  const dia = (total % 31) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Os feriados móveis de um ano, contados a partir da Páscoa. */
export function moveis(ano: number): Record<string, string> {
  const domingo = pascoa(ano);
  return {
    [addDays(domingo, -48)]: 'Carnaval',
    [addDays(domingo, -47)]: 'Carnaval',
    [addDays(domingo, -2)]: 'Sexta-feira Santa',
    [addDays(domingo, 60)]: 'Corpus Christi',
  };
}

/**
 * O nome do feriado nesta data, ou `null` se for dia comum.
 *
 * Devolve o nome em vez de um booleano porque a tela quer explicar: "o dia 10
 * é Corpus Christi, então sai no dia 11" é uma frase que o usuário entende, e
 * "não é dia útil" não é.
 */
export function feriado(iso: string): string | null {
  const ano = Number(iso.slice(0, 4));
  const md = iso.slice(5);
  if (FIXOS[md]) return FIXOS[md];
  if (md === CONSCIENCIA_NEGRA.md && ano >= CONSCIENCIA_NEGRA.desde) return CONSCIENCIA_NEGRA.nome;
  return moveis(ano)[iso] ?? null;
}

/** Esta data é feriado bancário nacional? */
export function ehFeriado(iso: string): boolean {
  return feriado(iso) !== null;
}

/** Sábado ou domingo? */
export function ehFimDeSemana(iso: string): boolean {
  const dia = weekday(iso);
  return dia === 0 || dia === 6;
}

/**
 * Todos os feriados de um ano, em ordem, para quem quiser listar.
 *
 * Inclui os que caem no fim de semana: quem mostra o calendário decide se
 * quer escondê-los, e quem calcula dia útil não se importa.
 */
export function feriadosDoAno(ano: number): { data: string; nome: string }[] {
  const lista = Object.entries(FIXOS).map(([md, nome]) => ({ data: `${ano}-${md}`, nome }));
  if (ano >= CONSCIENCIA_NEGRA.desde) {
    lista.push({ data: `${ano}-${CONSCIENCIA_NEGRA.md}`, nome: CONSCIENCIA_NEGRA.nome });
  }
  for (const [data, nome] of Object.entries(moveis(ano))) lista.push({ data, nome });
  return lista.sort((a, b) => a.data.localeCompare(b.data));
}
