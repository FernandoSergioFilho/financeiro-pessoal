import { describe, expect, it } from 'vitest';

import { entriesGravaveis, semCamposDerivados, temCampoDerivado } from './gravavel.ts';
import type { DisplayEntry, Entry } from './types.ts';

const T = '2026-01-01T00:00:00.000Z';
function entry(over: Partial<Entry> = {}): Entry {
  return {
    id: 'e1', date: '2026-12-29', description: 'Salário', amount: 264475, kind: 'income',
    accountId: 'thayna', toAccountId: null, categoryId: 'sal', status: 'pending',
    recurringId: 'r1', occurrenceDate: '2027-01-10', purchaseId: null,
    installmentNumber: null, installmentTotal: null, createdAt: T, updatedAt: T, ...over,
  };
}

describe('semCamposDerivados', () => {
  it('tira o dia de caixa, que é cálculo de tela', () => {
    const sujo = { ...entry(), caixa: '2027-01-08' } as DisplayEntry;
    const limpo = semCamposDerivados(sujo);
    expect('caixa' in limpo).toBe(false);
    expect(limpo.date).toBe('2026-12-29');
  });

  it('tira também a marca de fora do caixa', () => {
    const sujo = { ...entry(), foraDoCaixa: true } as DisplayEntry;
    expect(temCampoDerivado(semCamposDerivados(sujo))).toBe(false);
  });

  it('não inventa nem perde nenhum campo de verdade', () => {
    const original = entry();
    const limpo = semCamposDerivados({ ...original, caixa: '2027-01-08' } as DisplayEntry);
    expect({ ...limpo }).toEqual({ ...original });
  });

  it('devolve o mesmo objeto quando não há o que tirar', () => {
    const limpo = entry();
    expect(semCamposDerivados(limpo)).toBe(limpo);
  });
});

describe('entriesGravaveis', () => {
  it('limpa só o que precisa', () => {
    const lista = [entry({ id: 'a' }), { ...entry({ id: 'b' }), caixa: '2027-01-08' } as Entry];
    const limpa = entriesGravaveis(lista);
    expect(limpa.map(temCampoDerivado)).toEqual([false, false]);
    // O que já estava limpo não troca de identidade.
    expect(limpa[0]).toBe(lista[0]);
  });

  it('devolve a mesma lista quando nada precisa mudar', () => {
    const lista = [entry({ id: 'a' }), entry({ id: 'b' })];
    expect(entriesGravaveis(lista)).toBe(lista);
  });

  it('lista vazia não quebra', () => {
    const vazia: Entry[] = [];
    expect(entriesGravaveis(vazia)).toBe(vazia);
  });
});
