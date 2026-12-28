import { describe, expect, it } from 'vitest';

import { explicarDeslocamento } from './deslocamento.ts';
import type { Account } from './types.ts';

const T = '2026-01-01T00:00:00.000Z';
function conta(over: Partial<Account> = {}): Account {
  return {
    id: 'a', name: 'Conta', kind: 'checking', openingBalance: 0,
    color: 'green', updatedAt: T, ...over,
  };
}
const CARTAO = conta({ kind: 'credit_card', closingDay: 20, dueDay: 28 });

describe('explicarDeslocamento', () => {
  it('sem deslocamento, não há nada a explicar', () => {
    expect(explicarDeslocamento(conta(), { date: '2026-10-15' })).toBe(null);
    expect(explicarDeslocamento(conta(), { date: '2026-10-15', caixa: '2026-10-15' })).toBe(null);
  });

  it('no cartão, fala de fatura', () => {
    const d = explicarDeslocamento(CARTAO, { date: '2026-09-01', caixa: '2026-10-28' })!;
    expect(d.tipo).toBe('fatura');
    expect(d.emoji).toBe('💳');
    expect(d.titulo).toContain('fatura');
  });

  it('na conta corrente NÃO fala de fatura — era o texto falso', () => {
    /*
     * O caso que motivou o módulo: um salário antecipado por causa de um
     * domingo ganhava a etiqueta 💳 e a frase "entra na fatura que vence
     * em…", numa conta sem fatura nenhuma.
     */
    const d = explicarDeslocamento(conta(), { date: '2027-01-10', caixa: '2027-01-08' })!;
    expect(d.tipo).toBe('diautil');
    expect(d.emoji).toBe('🏦');
    expect(d.titulo).not.toContain('fatura');
    expect(d.titulo).toContain('fim de semana');
  });

  it('quando é feriado, diz o nome dele', () => {
    const d = explicarDeslocamento(conta(), { date: '2026-09-07', caixa: '2026-09-08' })!;
    expect(d.titulo).toContain('Independência');
    expect(d.titulo).toContain('o banco não abre');
    expect(d.titulo).toContain('08/09/2026');
  });

  it('o Carnaval também tem nome', () => {
    const d = explicarDeslocamento(conta(), { date: '2027-02-09', caixa: '2027-02-10' })!;
    expect(d.titulo).toContain('Carnaval');
  });

  it('cartão sem ciclo cadastrado cai na explicação de dia útil', () => {
    // Sem dia de fechamento não há fatura, então o deslocamento só pode ser
    // de dia útil — e dizer "fatura" seria inventar.
    const semCiclo = conta({ kind: 'credit_card', closingDay: null, dueDay: null });
    const d = explicarDeslocamento(semCiclo, { date: '2026-09-07', caixa: '2026-09-08' })!;
    expect(d.tipo).toBe('diautil');
  });

  it('conta apagada não quebra a tela', () => {
    const d = explicarDeslocamento(undefined, { date: '2026-09-07', caixa: '2026-09-08' })!;
    expect(d.tipo).toBe('diautil');
  });
});
