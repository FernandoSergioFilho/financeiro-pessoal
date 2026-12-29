import { describe, expect, it } from 'vitest';
import { demoData } from '../data/seed.ts';
import { INICIO_DOS_TEMPOS } from '../domain/period.ts';
import { entriesPorCompetencia } from './selectors.ts';

describe('a lente de competência aguenta qualquer janela', () => {
  /*
   * Uma falsificação desta funcionalidade passou `INICIO_DOS_TEMPOS` à lente
   * e o app parou de renderizar — tela em branco, não número errado. A lente
   * é pública e um dia alguém vai chamá-la com o intervalo largo que o resto
   * do app usa para somar saldo. Ela tem de aguentar, ou pelo menos não
   * explodir.
   */
  const data = demoData();

  it('não estoura desde o ano zero', () => {
    expect(() => entriesPorCompetencia(data, INICIO_DOS_TEMPOS, '2027-12-31')).not.toThrow();
  });

  it('e responde em tempo de tela, não em tempo de café', () => {
    const comeco = Date.now();
    entriesPorCompetencia(data, INICIO_DOS_TEMPOS, '2027-12-31');
    expect(Date.now() - comeco).toBeLessThan(3000);
  });

  it('janela invertida devolve lista vazia em vez de lixo', () => {
    expect(entriesPorCompetencia(data, '2027-01-01', '2026-01-01')).toEqual([]);
  });
});
