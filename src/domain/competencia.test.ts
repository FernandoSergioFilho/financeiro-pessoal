import { describe, expect, it } from 'vitest';

import {
  MAXIMO_DE_MESES, ehRateado, fatiasDeCompetencia, mesesDeCompetencia, quandoPertence, repartir,
} from './competencia.ts';

describe('quantos meses o lançamento cobre', () => {
  it('sem o campo é um mês — toda carteira que já existe', () => {
    expect(mesesDeCompetencia({})).toBe(1);
    expect(mesesDeCompetencia({ competenciaMeses: undefined })).toBe(1);
    expect(mesesDeCompetencia({ competenciaMeses: null })).toBe(1);
  });

  it('valores sem sentido caem para um mês em vez de quebrar', () => {
    /*
     * O campo pode chegar de um backup antigo, de um JSON editado à mão ou
     * do aparelho de outra pessoa com uma versão diferente. Nenhum desses
     * casos pode virar NaN no meio de uma soma de dinheiro.
     */
    // Infinity cai para 1, e não para o teto: valor absurdo é lixo, não um
    // pedido de rateio em 120 meses.
    for (const bruto of [0, -3, 0.4, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect({ bruto, meses: mesesDeCompetencia({ competenciaMeses: bruto }) })
        .toEqual({ bruto, meses: 1 });
    }
  });

  it('corta no teto, para um dedo escorregado não criar dez mil fatias', () => {
    expect(mesesDeCompetencia({ competenciaMeses: 99999 })).toBe(MAXIMO_DE_MESES);
  });

  it('arredonda para baixo um número quebrado', () => {
    expect(mesesDeCompetencia({ competenciaMeses: 12.9 })).toBe(12);
  });
});

describe('repartir centavos', () => {
  it('a soma das fatias é sempre o total, sem centavo perdido', () => {
    /*
     * R$ 1.420 em doze dá R$ 118,333… Doze vezes R$ 118,33 são R$ 1.419,96 —
     * quatro centavos a menos. Um relatório anual que fecha com quatro
     * centavos de diferença é um relatório em que ninguém confia.
     */
    for (const total of [142000, 100000, 1, 7, 99999, 333333]) {
      for (const partes of [1, 2, 3, 7, 12, 60]) {
        const fatias = repartir(total, partes);
        expect({ total, partes, soma: fatias.reduce((s, v) => s + v, 0) })
          .toEqual({ total, partes, soma: total });
        expect({ total, partes, n: fatias.length }).toEqual({ total, partes, n: partes });
      }
    }
  });

  it('os centavos que sobram vão para as primeiras, como em todo carnê', () => {
    expect(repartir(100, 3)).toEqual([34, 33, 33]);
    expect(repartir(142000, 12)).toEqual([
      11834, 11834, 11834, 11834, 11833, 11833, 11833, 11833, 11833, 11833, 11833, 11833,
    ]);
  });

  it('valor negativo reparte mantendo o sinal e a soma', () => {
    const fatias = repartir(-100, 3);
    expect(fatias).toEqual([-34, -33, -33]);
    expect(fatias.reduce((s, v) => s + v, 0)).toBe(-100);
  });

  it('as fatias nunca diferem entre si por mais de um centavo', () => {
    const fatias = repartir(142000, 12);
    expect(Math.max(...fatias) - Math.min(...fatias)).toBe(1);
  });
});

describe('em que meses o lançamento entra', () => {
  it('um gasto comum dá uma fatia só, no mês da compra', () => {
    expect(fatiasDeCompetencia({ date: '2026-09-02', amount: 4325 }))
      .toEqual([{ mes: '2026-09', valor: 4325, parte: 1, de: 1 }]);
  });

  it('o seguro anual se espalha pelos doze meses seguintes', () => {
    const fatias = fatiasDeCompetencia({
      date: '2026-12-21', amount: 142000, competenciaMeses: 12,
    });
    expect(fatias).toHaveLength(12);
    expect(fatias[0]).toEqual({ mes: '2026-12', valor: 11834, parte: 1, de: 12 });
    expect(fatias[11]).toEqual({ mes: '2027-11', valor: 11833, parte: 12, de: 12 });
    expect(fatias.reduce((s, f) => s + f.valor, 0)).toBe(142000);
  });

  it('o rateio atravessa a virada do ano sem pular mês', () => {
    const meses = fatiasDeCompetencia({ date: '2026-11-10', amount: 300, competenciaMeses: 4 })
      .map((f) => f.mes);
    expect(meses).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
  });

  it('o dia da compra não muda o mês das fatias', () => {
    const primeiro = fatiasDeCompetencia({ date: '2026-03-01', amount: 600, competenciaMeses: 3 });
    const ultimo = fatiasDeCompetencia({ date: '2026-03-31', amount: 600, competenciaMeses: 3 });
    expect(primeiro.map((f) => f.mes)).toEqual(ultimo.map((f) => f.mes));
  });
});

describe('a que mês o lançamento pertence', () => {
  it('é a data da compra, e não a de caixa — é o espelho de quandoSai', () => {
    /*
     * Uma compra de 2 de setembro numa fatura que vence em 10 de outubro SAI
     * em outubro e PERTENCE a setembro. É esta linha que separa os dois
     * regimes, e o dado para isso sempre esteve gravado.
     */
    expect(quandoPertence({ date: '2026-09-02' })).toBe('2026-09-02');
  });
});

describe('ehRateado', () => {
  it('só é rateado quem cobre mais de um mês', () => {
    expect(ehRateado({})).toBe(false);
    expect(ehRateado({ competenciaMeses: 1 })).toBe(false);
    expect(ehRateado({ competenciaMeses: 12 })).toBe(true);
  });
});
