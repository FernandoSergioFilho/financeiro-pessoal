import { describe, expect, it } from 'vitest';

import { ajustarParaDiaUtil, diaUtilAnterior, diaUtilSeguinte, ehDiaUtil, ehFimDeSemana } from './diautil.ts';

/*
 * Outubro de 2026, uma semana sem feriado nenhum: 16 é sexta, 17 sábado,
 * 18 domingo e 19 segunda.
 *
 * A semana anterior era a de setembro, e ela saiu daqui depois que os
 * feriados entraram: a "segunda-feira" dela era 07/09/2026, **Independência**.
 * Os seis testes que quebraram diziam que o boleto de domingo seria pago no
 * feriado — e é exatamente o defeito que esta mudança existe para corrigir.
 * Ficam logo abaixo, agora cobrados de propósito.
 */
const SABADO = '2026-10-17';
const DOMINGO = '2026-10-18';
const SEXTA = '2026-10-16';
const SEGUNDA = '2026-10-19';

describe('ehFimDeSemana', () => {
  it('reconhece sábado e domingo', () => {
    expect(ehFimDeSemana(SABADO)).toBe(true);
    expect(ehFimDeSemana(DOMINGO)).toBe(true);
  });

  it('a sexta e a segunda são dias úteis', () => {
    expect(ehDiaUtil(SEXTA)).toBe(true);
    expect(ehDiaUtil(SEGUNDA)).toBe(true);
  });
});

describe('diaUtilAnterior e diaUtilSeguinte', () => {
  it('do domingo, volta dois dias e avança um', () => {
    expect(diaUtilAnterior(DOMINGO)).toBe(SEXTA);
    expect(diaUtilSeguinte(DOMINGO)).toBe(SEGUNDA);
  });

  it('do sábado, volta um e avança dois', () => {
    expect(diaUtilAnterior(SABADO)).toBe(SEXTA);
    expect(diaUtilSeguinte(SABADO)).toBe(SEGUNDA);
  });

  it('um dia útil é ele mesmo, para os dois lados', () => {
    expect(diaUtilAnterior(SEXTA)).toBe(SEXTA);
    expect(diaUtilSeguinte(SEXTA)).toBe(SEXTA);
  });

  it('atravessa a virada do mês sem tropeçar', () => {
    // 01/11/2026 é domingo; o dia útil anterior está em outubro. E o dia 2 é
    // Finados, então o seguinte pula para o dia 3.
    expect(diaUtilAnterior('2026-11-01')).toBe('2026-10-30');
    expect(diaUtilSeguinte('2026-10-31')).toBe('2026-11-03');
  });
});

describe('feriado nacional também não é dia útil', () => {
  /*
   * Os casos que a versão sem feriados errava. Cada um é um dia em que o
   * banco não abre, a compensação não roda e o boleto não é pago — e em que o
   * app dizia que o dinheiro tinha se movido.
   */
  it('a Independência de 2026 cai numa segunda, e não é dia útil', () => {
    expect(ehFimDeSemana('2026-09-07')).toBe(false);
    expect(ehDiaUtil('2026-09-07')).toBe(false);
    // Era este o erro: o boleto de domingo "pago" no feriado.
    expect(ajustarParaDiaUtil('2026-09-06', 'expense')).toBe('2026-09-08');
    // E o salário de domingo recua para a sexta, sem tropeçar no feriado.
    expect(ajustarParaDiaUtil('2026-09-06', 'income')).toBe('2026-09-04');
  });

  it('o Carnaval leva quatro dias seguidos, e a busca atravessa os quatro', () => {
    // 2027: Páscoa em 28/03, logo Carnaval em 8 e 9 de fevereiro (seg e ter).
    expect(ehDiaUtil('2027-02-08')).toBe(false);
    expect(ehDiaUtil('2027-02-09')).toBe(false);
    // Sábado 6, domingo 7, Carnaval 8 e 9: o boleto do sábado só sai na quarta.
    expect(ajustarParaDiaUtil('2027-02-06', 'expense')).toBe('2027-02-10');
    expect(ajustarParaDiaUtil('2027-02-06', 'income')).toBe('2027-02-05');
  });

  it('a Quarta-feira de Cinzas é dia útil: o banco abre e compensa', () => {
    expect(ehDiaUtil('2027-02-10')).toBe(true);
  });

  it('Corpus Christi e Sexta-feira Santa saem da Páscoa', () => {
    expect(ehDiaUtil('2027-03-26')).toBe(false); // Sexta-feira Santa
    expect(ehDiaUtil('2027-05-27')).toBe(false); // Corpus Christi
  });

  it('a Consciência Negra só vale de 2024 em diante', () => {
    // Lei 14.759/2023. Antes disso era estadual em parte do país, e empurrar
    // um lançamento de 2022 por ela seria inventar um feriado que não havia.
    expect(ehDiaUtil('2022-11-21')).toBe(true); // 20/11/2022 foi domingo; o 21 era útil
    expect(ehDiaUtil('2025-11-20')).toBe(false);
  });

  it('o Natal de 2026 cai na sexta, e o boleto só sai na segunda', () => {
    expect(ajustarParaDiaUtil('2026-12-25', 'expense')).toBe('2026-12-28');
    expect(ajustarParaDiaUtil('2026-12-25', 'income')).toBe('2026-12-24');
  });
});

describe('ajustarParaDiaUtil', () => {
  /*
   * As duas regras andam para lados opostos de propósito. Juntar numa só
   * ("tudo vai para a segunda") faria o salário atrasar, que é justamente o
   * que ninguém vê acontecer na vida real.
   */
  it('o salário do domingo cai na sexta', () => {
    expect(ajustarParaDiaUtil(DOMINGO, 'income')).toBe(SEXTA);
  });

  it('o boleto do domingo é pago na segunda', () => {
    expect(ajustarParaDiaUtil(DOMINGO, 'expense')).toBe(SEGUNDA);
  });

  it('a transferência segue a regra de quem paga', () => {
    expect(ajustarParaDiaUtil(DOMINGO, 'transfer')).toBe(SEGUNDA);
  });

  it('em dia útil não mexe em nada, qualquer que seja o tipo', () => {
    expect(ajustarParaDiaUtil(SEXTA, 'income')).toBe(SEXTA);
    expect(ajustarParaDiaUtil(SEXTA, 'expense')).toBe(SEXTA);
  });
});
