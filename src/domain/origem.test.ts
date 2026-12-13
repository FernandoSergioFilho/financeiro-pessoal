import { describe, expect, it } from 'vitest';

import { filtrarPorOrigem, origemDoLancamento, passaNaOrigem, sufixoDaOrigem } from './origem.ts';
import { passaNoRecorte, RECORTE_ABERTO } from './recorte-lista.ts';
import type { DisplayEntry } from './types.ts';

const T = '2026-01-01T00:00:00.000Z';
let n = 0;
function lanc(over: Partial<DisplayEntry> = {}): DisplayEntry {
  n += 1;
  return {
    id: `e${n}`, date: '2026-12-10', description: 'Coisa', amount: 1000, kind: 'expense',
    accountId: 'cc', toAccountId: null, categoryId: null, status: 'pending',
    recurringId: null, occurrenceDate: null, purchaseId: null,
    installmentNumber: null, installmentTotal: null, createdAt: T, updatedAt: T,
    ...over,
  } as DisplayEntry;
}

const AVULSO = lanc({ description: 'Mercado' });
const PARCELA = lanc({ description: 'Geladeira 3/10', purchaseId: 'c1', installmentNumber: 3, installmentTotal: 10 });
const RECORRENTE = lanc({ description: 'Aluguel', recurringId: 'r1', occurrenceDate: '2026-12-10' });
const PREVISTO = { ...lanc({ description: 'Netflix', recurringId: 'r2', occurrenceDate: '2026-12-15' }), projected: true } as DisplayEntry;

describe('origemDoLancamento', () => {
  it('separa os três jeitos de lançar', () => {
    expect(origemDoLancamento(AVULSO)).toBe('avulso');
    expect(origemDoLancamento(PARCELA)).toBe('parcelado');
    expect(origemDoLancamento(RECORRENTE)).toBe('recorrente');
  });

  it('a ocorrência ainda não gravada também é recorrente', () => {
    expect(origemDoLancamento(PREVISTO)).toBe('recorrente');
  });

  it('parcela vinda de regra conta como parcelada', () => {
    // É a compra dividida que explica por que ela existe e quando termina.
    const hibrido = lanc({ purchaseId: 'c1', recurringId: 'r1' });
    expect(origemDoLancamento(hibrido)).toBe('parcelado');
  });

  it('todo lançamento tem uma origem, e uma só', () => {
    for (const entrada of [AVULSO, PARCELA, RECORRENTE, PREVISTO]) {
      const quantas = (['avulso', 'parcelado', 'recorrente'] as const)
        .filter((origem) => passaNaOrigem(entrada, origem)).length;
      expect(quantas, entrada.description).toBe(1);
    }
  });
});

describe('filtrarPorOrigem', () => {
  const todos = [AVULSO, PARCELA, RECORRENTE, PREVISTO];

  it('"tudo" não tira nada', () => {
    expect(filtrarPorOrigem(todos, 'tudo')).toHaveLength(4);
  });

  it('cada origem traz só a sua', () => {
    expect(filtrarPorOrigem(todos, 'avulso').map((e) => e.description)).toEqual(['Mercado']);
    expect(filtrarPorOrigem(todos, 'parcelado').map((e) => e.description)).toEqual(['Geladeira 3/10']);
    expect(filtrarPorOrigem(todos, 'recorrente').map((e) => e.description)).toEqual(['Aluguel', 'Netflix']);
  });

  it('as três somadas dão o total, sem sobra e sem falta', () => {
    const soma = (['avulso', 'parcelado', 'recorrente'] as const)
      .reduce((total, origem) => total + filtrarPorOrigem(todos, origem).length, 0);
    expect(soma).toBe(todos.length);
  });

  it('não devolve a mesma lista, para quem chamar não mexer na de dentro', () => {
    const devolvida = filtrarPorOrigem(todos, 'tudo');
    expect(devolvida).not.toBe(todos);
  });
});

describe('o terceiro eixo combina com os outros dois', () => {
  const hoje = '2026-12-13';
  const saidaParceladaAtrasada = lanc({
    kind: 'expense', status: 'pending', date: '2026-12-01',
    purchaseId: 'c9', description: 'Sofá 2/6',
  });
  const saidaAvulsaAtrasada = lanc({ kind: 'expense', status: 'pending', date: '2026-12-01' });

  it('"saídas parceladas atrasadas" passa a ter resposta', () => {
    const recorte = { tipo: 'expense', situacao: 'atrasado', origem: 'parcelado' } as const;
    expect(passaNoRecorte(saidaParceladaAtrasada, recorte, hoje)).toBe(true);
    expect(passaNoRecorte(saidaAvulsaAtrasada, recorte, hoje)).toBe(false);
  });

  it('cada eixo recorta sozinho, sem apagar os outros', () => {
    expect(passaNoRecorte(saidaAvulsaAtrasada, { ...RECORTE_ABERTO, origem: 'parcelado' }, hoje)).toBe(false);
    expect(passaNoRecorte(saidaAvulsaAtrasada, { ...RECORTE_ABERTO, origem: 'avulso' }, hoje)).toBe(true);
    expect(passaNoRecorte(saidaAvulsaAtrasada, RECORTE_ABERTO, hoje)).toBe(true);
  });
});

describe('sufixoDaOrigem', () => {
  it('concorda com o rótulo a que se junta', () => {
    // "Saídas parcelados" foi o que o painel exibiu na primeira versão, e
    // apareceu na captura antes de ir para o ar.
    expect(`Saídas${sufixoDaOrigem('parcelado')}`).toBe('Saídas parceladas');
    expect(`Entradas${sufixoDaOrigem('avulso')}`).toBe('Entradas avulsas');
    expect(`Saídas${sufixoDaOrigem('recorrente')}`).toBe('Saídas recorrentes');
    expect(`Sobra${sufixoDaOrigem('parcelado', 'singular')}`).toBe('Sobra parcelada');
  });

  it('sem recorte, não sobra espaço no rótulo', () => {
    expect(sufixoDaOrigem('tudo')).toBe('');
    expect(`Saídas${sufixoDaOrigem('tudo')}`).toBe('Saídas');
  });
});
