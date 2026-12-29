/**
 * O mapa dos dois regimes, vigiado pelo código-fonte.
 *
 * O risco desta funcionalidade não é a conta errada — a conta tem prova em
 * `state/competencia.test.ts`. O risco é **a lente vazar**: um dia alguém
 * troca `usePeriodEntries` por `useEntriesDoRegime` numa tela de saldo, acha
 * que melhorou a consistência, e o app passa a dizer que a pessoa tem
 * dinheiro que ela não tem.
 *
 * Um app de finanças que mistura os dois regimes mente nos dois. Estas provas
 * leem o fonte e não deixam.
 */

import { describe, expect, it } from 'vitest';

import { REGIMES } from '../domain/competencia.ts';
import { ehRegime } from './regime.ts';

const fontes = Object.entries(
  import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
).filter(([caminho]) => !caminho.includes('.test.')) as [string, string][];

const fonteDe = (fim: string): string => {
  const achado = fontes.find(([caminho]) => caminho.endsWith(fim));
  if (!achado) throw new Error(`fonte não encontrada: ${fim} (de ${fontes.length} arquivos)`);
  return achado[1];
};

describe('o que é de caixa continua de caixa', () => {
  /*
   * Cada um destes responde "dá para pagar?" e não tem resposta em
   * competência. Saldo por competência não existe: ou o dinheiro está na
   * conta, ou não está.
   */
  const soDeCaixa = [
    'components/Reserva.tsx',
    'components/Orcamento.tsx',
    'domain/caixa.ts',
    'domain/orcamento.ts',
  ];

  for (const arquivo of soDeCaixa) {
    const existe = fontes.some(([caminho]) => caminho.endsWith(arquivo));
    it.skipIf(!existe)(`${arquivo} não usa a lente de competência`, () => {
      const fonte = fonteDe(arquivo);
      expect({ arquivo, usa: fonte.includes('useEntriesDoRegime') })
        .toEqual({ arquivo, usa: false });
      expect({ arquivo, usa: fonte.includes('entriesPorCompetencia') })
        .toEqual({ arquivo, usa: false });
    });
  }

  it('o Painel calcula saldo, orçamento e reserva por entriesInRange', () => {
    /*
     * O Painel é a tela mista: a lista e as categorias aceitam a lente, os
     * números de dinheiro não. Esta prova fixa que ele ainda chama a função
     * de caixa — se alguém a apagar de lá, os números viraram competência.
     */
    const painel = fonteDe('pages/Dashboard.tsx');
    expect(painel.includes('entriesInRange')).toBe(true);
  });
});

describe('a lente é escolha do aparelho, não dado da carteira', () => {
  it('não entra no backup nem na sincronização', () => {
    /*
     * Se o regime virasse campo de `FinanceData`, trocar a lente no celular
     * mudaria a tela da outra pessoa — e, pior, uma troca de lente contaria
     * como alteração a sincronizar.
     */
    const tipos = fonteDe('domain/types.ts');
    const dentroDeFinanceData = tipos.slice(
      tipos.indexOf('interface FinanceData'),
      tipos.indexOf('}', tipos.indexOf('interface FinanceData')),
    );
    expect(dentroDeFinanceData.includes('regime')).toBe(false);
  });

  it('o valor guardado é validado, porque vem de fora', () => {
    expect(ehRegime('caixa')).toBe(true);
    expect(ehRegime('competencia')).toBe(true);
    for (const lixo of ['', 'COMPETENCIA', 'competência', null, 7, {}]) {
      expect({ lixo, aceito: ehRegime(lixo) }).toEqual({ lixo, aceito: false });
    }
  });
});

describe('o rótulo diz o que a lente é, sem jargão', () => {
  it('nenhum rótulo é só a palavra técnica', () => {
    /*
     * "Caixa" e "Competência" sozinhos na tela não querem dizer nada para
     * quem não é contador — e este app é para quem não é.
     */
    for (const regime of REGIMES) {
      expect({ v: regime.valor, rotulo: regime.rotulo.toLowerCase() })
        .not.toEqual({ v: regime.valor, rotulo: regime.valor });
      expect(regime.rotulo.length).toBeGreaterThan(10);
    }
  });

  it('cada lente explica a que pergunta responde', () => {
    for (const regime of REGIMES) {
      expect({ v: regime.valor, tem: regime.explicacao.includes('?') })
        .toEqual({ v: regime.valor, tem: true });
      expect(regime.explicacao.length).toBeGreaterThan(40);
    }
  });
});
