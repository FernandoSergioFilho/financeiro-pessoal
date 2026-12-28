import { describe, expect, it } from 'vitest';

import {
  calcularReserva, frase, gastoMensalDeReferencia, recomendacao, sobraMensalMedia,
} from './reserva.ts';

describe('gastoMensalDeReferencia', () => {
  it('é a média dos meses com movimento', () => {
    expect(gastoMensalDeReferencia([300000, 400000, 350000])).toBe(350000);
  });

  it('mês vazio não entra na média', () => {
    /*
     * Mês zerado é mês em que a pessoa não usou o app, não mês em que ela não
     * gastou. Incluí-lo dividiria o alvo pela metade — e um alvo que a pessoa
     * sabe estar errado é um alvo que ela ignora.
     */
    expect(gastoMensalDeReferencia([300000, 0, 0, 400000])).toBe(350000);
  });

  it('sem nenhum mês, devolve zero em vez de dividir por zero', () => {
    expect(gastoMensalDeReferencia([])).toBe(0);
    expect(gastoMensalDeReferencia([0, 0])).toBe(0);
  });
});

describe('calcularReserva', () => {
  it('conta quantos meses o guardado cobre', () => {
    const r = calcularReserva(300000, 750000, 6);
    expect(r.meses).toBe(2.5);
    expect(r.alvo).toBe(1800000);
    expect(r.falta).toBe(1050000);
    expect(r.situacao).toBe('baixa');
  });

  it('sem base de gasto não inventa um alvo', () => {
    const r = calcularReserva(0, 500000, 6);
    expect(r.meses).toBe(null);
    expect(r.situacao).toBe('sem-base');
    expect(frase(r)).toContain('Ainda não tenho meses fechados');
  });

  it('acima do alvo está completa, e o que falta é zero e não negativo', () => {
    const r = calcularReserva(300000, 2500000, 6);
    expect(r.situacao).toBe('completa');
    expect(r.falta).toBe(0);
  });

  it('menos de um mês é crítica', () => {
    expect(calcularReserva(300000, 200000, 6).situacao).toBe('critica');
    expect(recomendacao(calcularReserva(300000, 200000, 6))).toContain('vira dívida');
  });

  it('o alvo muda com o perfil, e com ele a situação', () => {
    // Quatro meses guardados: completa para servidor, a caminho para CLT.
    expect(calcularReserva(300000, 1200000, 3).situacao).toBe('completa');
    expect(calcularReserva(300000, 1200000, 6).situacao).toBe('caminho');
    expect(calcularReserva(300000, 1200000, 12).situacao).toBe('caminho');
  });

  it('projeta quando a reserva fecha, no ritmo de sobra atual', () => {
    // Faltam R$ 10.500 e sobram R$ 1.500 por mês: sete meses.
    expect(calcularReserva(300000, 750000, 6, 150000).mesesParaCompletar).toBe(7);
  });

  it('sem sobra, não promete data nenhuma', () => {
    /*
     * "Faltam 9.999 meses" é pior do que não dizer nada: quem não tem sobra
     * precisa de outra conversa, não de uma projeção absurda.
     */
    expect(calcularReserva(300000, 750000, 6, 0).mesesParaCompletar).toBe(null);
    expect(calcularReserva(300000, 750000, 6, -50000).mesesParaCompletar).toBe(null);
  });

  it('completa não projeta nada', () => {
    expect(calcularReserva(300000, 2500000, 6, 150000).mesesParaCompletar).toBe(null);
  });
});

describe('sobraMensalMedia', () => {
  it('média simples, inclusive de meses negativos', () => {
    expect(sobraMensalMedia([100000, -50000, 150000])).toBe(66667);
  });

  it('lista vazia é zero', () => {
    expect(sobraMensalMedia([])).toBe(0);
  });
});

describe('frase', () => {
  it('concorda em número', () => {
    expect(frase(calcularReserva(300000, 300000, 6))).toContain('1,0 mês');
    expect(frase(calcularReserva(300000, 900000, 6))).toContain('3,0 meses');
  });
});
