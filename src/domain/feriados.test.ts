import { describe, expect, it } from 'vitest';

import { ehFeriado, feriado, feriadosDoAno, pascoa } from './feriados.ts';

describe('pascoa', () => {
  /*
   * Datas conferidas contra o calendário, e não contra a própria conta: um
   * algoritmo de Páscoa escrito errado produz datas plausíveis — sempre um
   * domingo, sempre entre março e abril — e só um ano conhecido o desmente.
   */
  it('acerta anos conhecidos, inclusive os extremos do intervalo', () => {
    expect(pascoa(2024)).toBe('2024-03-31');
    expect(pascoa(2025)).toBe('2025-04-20');
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2027)).toBe('2027-03-28');
    expect(pascoa(2028)).toBe('2028-04-16');
    expect(pascoa(2030)).toBe('2030-04-21');
    expect(pascoa(2038)).toBe('2038-04-25'); // a mais tardia deste século
    expect(pascoa(2035)).toBe('2035-03-25'); // das mais cedo
  });

  it('é sempre um domingo', () => {
    for (let ano = 2020; ano <= 2050; ano += 1) {
      const dia = new Date(`${pascoa(ano)}T00:00:00Z`).getUTCDay();
      expect({ ano, dia }).toEqual({ ano, dia: 0 });
    }
  });
});

describe('feriado', () => {
  it('nomeia os fixos', () => {
    expect(feriado('2027-01-01')).toBe('Confraternização Universal');
    expect(feriado('2027-04-21')).toBe('Tiradentes');
    expect(feriado('2027-09-07')).toBe('Independência');
    expect(feriado('2027-12-25')).toBe('Natal');
  });

  it('nomeia os móveis, que mudam de data todo ano', () => {
    expect(feriado('2027-02-08')).toBe('Carnaval');
    expect(feriado('2027-02-09')).toBe('Carnaval');
    expect(feriado('2027-03-26')).toBe('Sexta-feira Santa');
    expect(feriado('2027-05-27')).toBe('Corpus Christi');
    // E no ano seguinte são outras datas.
    expect(feriado('2027-02-08')).toBe('Carnaval');
    expect(feriado('2028-02-28')).toBe('Carnaval');
  });

  it('dia comum não é feriado', () => {
    expect(feriado('2027-03-15')).toBe(null);
    expect(ehFeriado('2027-03-15')).toBe(false);
  });

  it('a Quarta-feira de Cinzas não entra: o banco abre e compensa', () => {
    expect(feriado('2027-02-10')).toBe(null);
  });

  it('a Consciência Negra entra só a partir de 2024', () => {
    expect(feriado('2023-11-20')).toBe(null);
    expect(feriado('2024-11-20')).toBe('Consciência Negra');
  });
});

describe('feriadosDoAno', () => {
  it('traz treze datas por ano a partir de 2024, em ordem', () => {
    const lista = feriadosDoAno(2027);
    expect(lista).toHaveLength(13);
    expect(lista.map((f) => f.data)).toEqual([...lista.map((f) => f.data)].sort());
    expect(lista[0]).toEqual({ data: '2027-01-01', nome: 'Confraternização Universal' });
  });

  it('antes de 2024 são doze, sem a Consciência Negra', () => {
    expect(feriadosDoAno(2023)).toHaveLength(12);
  });

  it('nenhum ano tem data repetida', () => {
    for (let ano = 2024; ano <= 2040; ano += 1) {
      const datas = feriadosDoAno(ano).map((f) => f.data);
      // Carnaval são dois dias seguidos, não repetidos. Só a colisão importa:
      // um feriado móvel caindo exatamente num fixo apagaria um dos dois.
      expect({ ano, repetidas: datas.length - new Set(datas).size }).toEqual({ ano, repetidas: 0 });
    }
  });
});
