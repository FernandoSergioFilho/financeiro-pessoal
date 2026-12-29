/**
 * Os dois regimes lado a lado, no mesmo lançamento.
 *
 * Cada prova aqui faz a MESMA pergunta às duas funções e exige respostas
 * diferentes. É isso que impede uma "simplificação" futura de fundir as duas
 * — que seria apagar metade da informação que o app guarda desde o começo.
 */

import { describe, expect, it } from 'vitest';

import { monthEnd, monthStart } from '../domain/date.ts';
import { formatMoney } from '../domain/money.ts';
import type { Account, Entry, FinanceData, RecurringRule } from '../domain/types.ts';
import { entriesInRange, entriesPorCompetencia } from './selectors.ts';

const STAMP = '2026-01-01T00:00:00.000Z';

/** Fecha dia 1º, vence dia 10 — o cartão do caso que originou tudo isto. */
const cartao: Account = {
  id: 'cartao', name: 'Cartão', kind: 'credit_card', openingBalance: 0, color: 'blue',
  closingDay: 1, dueDay: 10, updatedAt: STAMP,
};
const conta: Account = {
  id: 'conta', name: 'Conta', kind: 'checking', openingBalance: 0, color: 'green',
  updatedAt: STAMP,
};

function gasto(dados: Partial<Entry> & { id: string; date: string; amount: number }): Entry {
  return {
    description: `gasto ${dados.id}`, kind: 'expense', accountId: conta.id,
    toAccountId: null, categoryId: null, status: 'pending', recurringId: null,
    occurrenceDate: null, purchaseId: null, installmentNumber: null, installmentTotal: null,
    createdAt: STAMP, updatedAt: STAMP, ...dados,
  };
}

function carteira(entries: Entry[], recurring: RecurringRule[] = []): FinanceData {
  return {
    version: 2, accounts: [cartao, conta], categories: [], entries,
    recurring, purchases: [], tombstones: [],
  };
}

const mes = (chave: string) => ({ de: monthStart(chave), ate: monthEnd(chave) });
const caixa = (d: FinanceData, m: string) => entriesInRange(d, mes(m).de, mes(m).ate);
const comp = (d: FinanceData, m: string) => entriesPorCompetencia(d, mes(m).de, mes(m).ate);

describe('a compra no cartão sai num mês e pertence a outro', () => {
  // Compra de 2 de setembro: entra na fatura que fecha em 01/10 e vence em
  // 10/10. SAI em outubro, PERTENCE a setembro.
  const data = carteira([gasto({ id: 'a', date: '2026-09-02', amount: -4325, accountId: cartao.id })]);

  it('no caixa ela aparece em outubro, e não em setembro', () => {
    expect(caixa(data, '2026-09').map((e) => e.id)).toEqual([]);
    expect(caixa(data, '2026-10').map((e) => e.id)).toEqual(['a']);
  });

  it('na competência ela aparece em setembro, e não em outubro', () => {
    expect(comp(data, '2026-09').map((e) => e.id)).toEqual(['a']);
    expect(comp(data, '2026-10').map((e) => e.id)).toEqual([]);
  });
});

describe('o seguro anual', () => {
  /*
   * O caso que motivou a visão inteira: R$ 1.420 uma vez por ano. No caixa é
   * um desastre em dezembro e onze meses de santidade. Na competência é
   * R$ 118,33 por mês, que é quanto o seguro CUSTA.
   */
  const seguro = gasto({
    id: 'seguro', date: '2026-12-21', amount: -142000, competenciaMeses: 12,
  });
  const data = carteira([seguro]);

  it('no caixa é um tranco só, em dezembro', () => {
    expect(caixa(data, '2026-12').map((e) => e.amount)).toEqual([-142000]);
    expect(caixa(data, '2027-05')).toEqual([]);
  });

  it('na competência são doze meses de R$ 118,33', () => {
    const dezembro = comp(data, '2026-12');
    expect(dezembro).toHaveLength(1);
    expect(formatMoney(dezembro[0]!.amount)).toBe(formatMoney(-11834));
    expect(dezembro[0]!.competenciaParte).toEqual({ parte: 1, de: 12 });

    const maio = comp(data, '2027-05');
    expect(maio).toHaveLength(1);
    expect(formatMoney(maio[0]!.amount)).toBe(formatMoney(-11833));
    expect(maio[0]!.competenciaParte).toEqual({ parte: 6, de: 12 });
  });

  it('as doze fatias somam exatamente o valor do seguro', () => {
    let soma = 0;
    for (let i = 0; i < 12; i += 1) {
      const chave = `20${26 + Math.floor((11 + i) / 12)}-${String(((11 + i) % 12) + 1).padStart(2, '0')}`;
      for (const linha of comp(data, chave)) soma += linha.amount;
    }
    expect(formatMoney(soma)).toBe(formatMoney(-142000));
  });

  it('o décimo terceiro mês já não tem nada', () => {
    expect(comp(data, '2027-12')).toEqual([]);
  });
});

describe('a carteira que já existe não muda', () => {
  /*
   * A prova que protege os dados em produção. Nenhum lançamento de hoje tem o
   * campo, então as duas visões têm de dar a MESMA lista — a competência
   * nasce idêntica ao caixa e só diverge no que a pessoa marcar.
   */
  const data = carteira([
    gasto({ id: 'mercado', date: '2026-06-03', amount: -18000 }),
    gasto({ id: 'salario', date: '2026-06-05', amount: 700000, kind: 'income' }),
    gasto({ id: 'luz', date: '2026-06-18', amount: -23150 }),
  ]);

  it('sem nenhum rateio e fora do cartão, as duas visões coincidem', () => {
    const porCaixa = caixa(data, '2026-06').map((e) => [e.id, e.amount]);
    const porCompetencia = comp(data, '2026-06').map((e) => [e.id, e.amount]);
    expect(porCompetencia).toEqual(porCaixa);
  });

  it('nenhuma linha ganha marca de fatia quando não há rateio', () => {
    expect(comp(data, '2026-06').some((e) => e.competenciaParte)).toBe(false);
  });

  it('o id só muda quando a linha é de fato uma fatia', () => {
    // Um id alterado quebraria a edição e o apagar. Só a fatia 2ª em diante
    // ganha sufixo, e a fatia que É o lançamento inteiro mantém o id cru.
    expect(comp(data, '2026-06').map((e) => e.id)).toEqual(['mercado', 'salario', 'luz']);
  });
});

describe('a regra recorrente anual', () => {
  const regra: RecurringRule = {
    id: 'ipva', description: 'IPVA', amount: -98000, kind: 'expense',
    accountId: conta.id, toAccountId: null, categoryId: null,
    frequency: 'yearly', interval: 1, startDate: '2027-01-15',
    endDate: null, maxOccurrences: null, active: true, skippedDates: [],
    competenciaMeses: 12, createdAt: STAMP, updatedAt: STAMP,
  };
  const data = carteira([], [regra]);

  it('a ocorrência projetada herda o rateio da regra', () => {
    const janeiro = comp(data, '2027-01');
    expect(janeiro).toHaveLength(1);
    expect(janeiro[0]!.competenciaParte).toEqual({ parte: 1, de: 12 });
  });

  it('e aparece nos onze meses seguintes, que o caixa não conhece', () => {
    expect(comp(data, '2027-07')).toHaveLength(1);
    expect(caixa(data, '2027-07')).toEqual([]);
  });
});

describe('o deslocamento por feriado é coisa do caixa', () => {
  /*
   * 10/10/2026 é sábado e a segunda é Nossa Senhora Aparecida: no caixa a
   * fatura só é paga na terça, dia 13. Isso não pode mover de mês nada na
   * competência — o feriado não muda a que mês a compra pertence.
   */
  const data = carteira([gasto({ id: 'b', date: '2026-09-01', amount: -5000, accountId: cartao.id })]);

  it('o caixa desloca para 13 de outubro', () => {
    expect(caixa(data, '2026-10')[0]?.caixa).toBe('2026-10-13');
  });

  it('a competência fica em setembro, no dia da compra', () => {
    const linha = comp(data, '2026-09')[0];
    expect(linha?.date).toBe('2026-09-01');
  });
});

describe('o custo do mês muda de verdade entre os dois regimes', () => {
  /*
   * A prova que resume o porquê de tudo isto: o mesmo dezembro, duas somas
   * legítimas e muito diferentes. Se um dia as duas derem o mesmo número,
   * alguém fundiu os regimes.
   */
  const data = carteira([
    gasto({ id: 'seguro', date: '2026-12-21', amount: -142000, competenciaMeses: 12 }),
    gasto({ id: 'ceia', date: '2026-12-24', amount: -30000 }),
  ]);

  it('dezembro no caixa pesa R$ 1.720 e na competência R$ 418,34', () => {
    const soma = (linhas: { amount: number }[]) => linhas.reduce((s, l) => s + l.amount, 0);
    expect(formatMoney(soma(caixa(data, '2026-12')))).toBe(formatMoney(-172000));
    expect(formatMoney(soma(comp(data, '2026-12')))).toBe(formatMoney(-41834));
  });
});
