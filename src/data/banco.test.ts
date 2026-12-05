import { describe, expect, it } from 'vitest';

import { lerTextoColado } from './banco.ts';

describe('texto colado', () => {
  it('um CSV colado é lido pelas colunas, e não como linha solta', () => {
    // Os dois leitores acham as três linhas; quem ganha o empate decide se a
    // descrição vem limpa ou com os separadores grudados.
    const lido = lerTextoColado(
      'data;descricao;valor\n'
      + '10/11/2026;Pagamento recebido;-1800,00\n'
      + '11/11/2026;MERCADOLIVRE*LOJA;129,90\n'
      + '12/11/2026;PAG*Padaria;23,50',
    );
    expect(lido.linhas.map((l) => l.descricao)).toEqual([
      'Pagamento recebido', 'MERCADOLIVRE*LOJA', 'PAG*Padaria',
    ]);
    expect(lido.linhas[0]!.valor).toBe(-180000);
  });

  it('texto sem cabeçalho continua sendo lido como linha solta', () => {
    const lido = lerTextoColado(
      '10/11/2026 Mercado do mês 129,90\n'
      + '11/11/2026 Posto Shell 200,00',
    );
    expect(lido.linhas).toHaveLength(2);
    expect(lido.linhas[0]!.descricao).toContain('Mercado');
  });
});
