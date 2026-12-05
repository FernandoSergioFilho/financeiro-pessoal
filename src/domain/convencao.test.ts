import { describe, expect, it } from 'vitest';

import { lerConvencao, pareceCredito } from './convencao.ts';
import type { LinhaDeExtrato } from './conciliacao.ts';

let n = 0;
function linha(descricao: string, valor: number, data = '2026-11-10'): LinhaDeExtrato {
  return { data, descricao, valor, identificador: null, linha: (n += 1) };
}

/** Uma fatura do jeito que os bancos mandam: tudo positivo, menos o pagamento. */
const FATURA = [
  linha('Pagamento recebido', -180000),
  linha('MERCADOLIVRE*LOJA', 12990),
  linha('PAG*Padaria', 2350),
  linha('UBER *TRIP', 1890),
  linha('Estorno de IFOOD', -4500),
];

const EXTRATO = [
  linha('Salário', 500000),
  linha('PIX ENVIADO JOAO', -20000),
  linha('Compra no débito PADARIA', -1850),
  linha('Rendimento', 1200),
];

describe('pareceCredito', () => {
  it('reconhece o que abate uma fatura', () => {
    expect(pareceCredito('Pagamento recebido')).toBe(true);
    expect(pareceCredito('PAGAMENTO EFETUADO')).toBe(true);
    expect(pareceCredito('Estorno de compra')).toBe(true);
    expect(pareceCredito('Cashback Nubank')).toBe(true);
    expect(pareceCredito('Devolução loja')).toBe(true);
  });

  it('não confunde compra com crédito', () => {
    expect(pareceCredito('MERCADOLIVRE*LOJA')).toBe(false);
    expect(pareceCredito('PAG*Padaria')).toBe(false);
    expect(pareceCredito('Desconto parcela 2/6')).toBe(false);
    expect(pareceCredito('Credito Imobiliario')).toBe(false);
  });
});

describe('fatura de cartão', () => {
  it('o pagamento da fatura não vira mais uma compra', () => {
    const c = lerConvencao(FATURA, true);
    expect(c.tipo).toBe('fatura');
    expect(c.creditos.map((l) => l.descricao)).toEqual(['Pagamento recebido', 'Estorno de IFOOD']);
    expect(c.debitos).toHaveLength(3);
    expect(c.confianca).not.toBe('duvidosa');
  });

  it('fatura sem sinal nenhum: tudo é compra, menos o que o texto diz', () => {
    const semSinal = [
      linha('Pagamento recebido', 180000),
      linha('MERCADO', 12990),
      linha('POSTO', 20000),
    ];
    const c = lerConvencao(semSinal, true);
    expect(c.tipo).toBe('fatura');
    expect(c.creditos.map((l) => l.descricao)).toEqual(['Pagamento recebido']);
    expect(c.debitos).toHaveLength(2);
    expect(c.pergunta).toBeNull();
  });

  it('diz por que concluiu o que concluiu', () => {
    const c = lerConvencao(FATURA, true);
    expect(c.evidencias.join(' ')).toMatch(/fatura/i);
    expect(c.evidencias.length).toBeGreaterThan(0);
  });
});

describe('extrato de conta', () => {
  it('negativo sai, positivo entra', () => {
    const c = lerConvencao(EXTRATO, false);
    expect(c.tipo).toBe('extrato');
    expect(c.creditos.map((l) => l.descricao)).toEqual(['Salário', 'Rendimento']);
    expect(c.debitos).toHaveLength(2);
    expect(c.confianca).toBe('certa');
  });

  it('tudo negativo é tudo saída', () => {
    const c = lerConvencao([linha('A', -100), linha('B', -200)], false);
    expect(c.creditos).toHaveLength(0);
    expect(c.debitos).toHaveLength(2);
    expect(c.pergunta).toBeNull();
  });
});

describe('quando o app não tem certeza, ele pergunta', () => {
  it('conta comum com tudo positivo: não dá para saber pelo arquivo', () => {
    const c = lerConvencao([linha('MERCADO', 5000), linha('POSTO', 20000)], false);
    expect(c.confianca).toBe('duvidosa');
    expect(c.pergunta).not.toBeNull();
    expect(c.pergunta!.opcoes.length).toBeGreaterThanOrEqual(2);
  });

  it('cartão com mais negativos que positivos: pode ser o menos sendo compra', () => {
    const invertida = [
      linha('MERCADO', -5000),
      linha('POSTO', -20000),
      linha('PADARIA', -1500),
      linha('Pagamento recebido', 180000),
    ];
    const c = lerConvencao(invertida, true);
    expect(c.confianca).toBe('duvidosa');
    expect(c.evidencias.join(' ')).toMatch(/menos/);
  });

  it('a resposta manda, e a leitura passa a descrevê-la', () => {
    const invertida = [
      linha('MERCADO', -5000),
      linha('POSTO', -20000),
      linha('Pagamento recebido', 18000),
    ];
    const respondida = lerConvencao(invertida, true, { tipo: 'fatura', negativoEhCredito: false });
    expect(respondida.confianca).toBe('certa');
    expect(respondida.pergunta).toBeNull();
    // O menos é compra: as duas negativas são débito, e o pagamento abate.
    expect(respondida.debitos.map((l) => l.descricao)).toEqual(['MERCADO', 'POSTO']);
    expect(respondida.creditos.map((l) => l.descricao)).toEqual(['Pagamento recebido']);
  });

  it('nada é dado por certo quando a dúvida existe', () => {
    const c = lerConvencao([linha('A', 100), linha('B', 200)], false);
    expect(c.confianca).toBe('duvidosa');
  });
});

describe('cada linha cai de um lado só', () => {
  it('crédito e débito somados dão o total de linhas, sempre', () => {
    for (const [linhas, cartao] of [[FATURA, true], [EXTRATO, false]] as const) {
      const c = lerConvencao(linhas, cartao);
      expect(c.creditos.length + c.debitos.length).toBe(linhas.length);
      const ids = [...c.creditos, ...c.debitos].map((l) => l.linha);
      expect(new Set(ids).size).toBe(linhas.length);
    }
  });

  it('duas linhas iguais no mesmo dia não se confundem', () => {
    const iguais = [linha('MERCADO', 5000), linha('MERCADO', 5000)];
    const c = lerConvencao(iguais, true);
    expect(c.debitos).toHaveLength(2);
  });
});
