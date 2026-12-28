import { describe, expect, it } from 'vitest';

import {
  CAPITULOS_DO_TOUR, PASSOS, TOTAL_DE_PASSOS, alvosDoTour, iniciosDosCapitulos,
  passoEm, posicaoNoCapitulo,
} from './tour.ts';

describe('os passos como dado', () => {
  it('nenhum id se repete', () => {
    const ids = PASSOS.map((p) => p.id);
    expect(ids.length - new Set(ids).size).toBe(0);
  });

  it('todo passo tem título e texto de verdade', () => {
    for (const passo of PASSOS) {
      expect({ id: passo.id, vazio: passo.titulo.trim() === '' }).toEqual({ id: passo.id, vazio: false });
      // Um texto de dez letras é um passo que alguém esqueceu de escrever.
      expect({ id: passo.id, curto: passo.texto.trim().length < 40 })
        .toEqual({ id: passo.id, curto: false });
    }
  });

  it('todo capítulo declarado tem pelo menos um passo, e vice-versa', () => {
    const usados = new Set(PASSOS.map((p) => p.capitulo));
    expect([...usados].sort()).toEqual([...CAPITULOS_DO_TOUR].sort());
  });

  it('os passos de um capítulo são contíguos', () => {
    /*
     * Capítulo que volta no meio da lista quebra a contagem "2 de 4" e faz a
     * pessoa achar que andou para trás.
     */
    const ordem: string[] = [];
    for (const passo of PASSOS) {
      if (ordem[ordem.length - 1] !== passo.capitulo) ordem.push(passo.capitulo);
    }
    expect(ordem.length - new Set(ordem).size).toBe(0);
  });

  it('a contagem dentro do capítulo fecha', () => {
    const { atual, total } = posicaoNoCapitulo(0);
    expect(atual).toBe(1);
    expect(total).toBeGreaterThan(0);
    const ultimo = posicaoNoCapitulo(TOTAL_DE_PASSOS - 1);
    expect(ultimo.atual).toBe(ultimo.total);
  });

  it('índice fora da lista não quebra', () => {
    expect(passoEm(-1)).toBe(null);
    expect(passoEm(TOTAL_DE_PASSOS)).toBe(null);
    expect(posicaoNoCapitulo(999)).toEqual({ atual: 0, total: 0 });
  });

  it('cada capítulo começa uma vez só', () => {
    expect(iniciosDosCapitulos()).toHaveLength(CAPITULOS_DO_TOUR.length);
  });
});

describe('todo alvo existe no aplicativo', () => {
  /*
   * **O teste que mantém o tour vivo.**
   *
   * Um passo aponta para uma marca `data-tour`. Se alguém apagar o elemento
   * ou renomear a marca, o passo passa a apontar para o nada — e o tour não
   * reclama: ele mostra um balão no centro e segue. Quem mais precisa dele é
   * quem menos sabe dizer que está quebrado.
   *
   * Aqui a lista de alvos é confrontada com o código-fonte. É varredura de
   * texto, e não de DOM, de propósito: é barata, roda em todo commit e pega
   * justamente o caso do elemento que sumiu. Que a marca APAREÇA na tela é
   * outra prova, e ela está na sonda de navegador.
   *
   * Lê pelo glob do Vite, e não por `node:fs`, pelo mesmo motivo das outras
   * provas que varrem o código: não precisar dos tipos do Node no projeto.
   */
  const fontes = Object.entries(
    import.meta.glob('../ui/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }),
  )
    .filter(([caminho]) => !caminho.includes('.test.'))
    .map(([, texto]) => texto as string)
    .join('\n');

  /*
   * As três formas de marcar que o código usa:
   *   data-tour="x"              — direto no elemento
   *   dataTour="x"               — propriedade que `Card` e `EntryRow` repassam
   *   dataTour={cond ? 'x' : …}  — marca condicional, como "só a primeira linha"
   */
  const marcasNoCodigo = (): Set<string> => {
    const achadas = new Set<string>();
    for (const m of fontes.matchAll(/(?:data-tour|dataTour)="([a-z-]+)"/g)) achadas.add(m[1]!);
    for (const m of fontes.matchAll(/(?:data-tour|dataTour)=\{([^}]*)\}/g)) {
      for (const texto of m[1]!.matchAll(/'([a-z-]+)'/g)) achadas.add(texto[1]!);
    }
    return achadas;
  };

  it.each(alvosDoTour())('a marca "%s" existe em algum componente', (alvo) => {
    const achou = marcasNoCodigo().has(alvo);
    expect({ alvo, achou }).toEqual({ alvo, achou: true });
  });

  it('nenhuma marca sobra no código sem passo que a use', () => {
    /*
     * O outro lado: marca órfã é peso morto que confunde quem lê o componente
     * e acha que aquilo está sendo apontado por alguma coisa.
     */
    const nosPassos = new Set(alvosDoTour());
    const orfas = [...marcasNoCodigo()].filter((marca) => !nosPassos.has(marca));
    expect(orfas).toEqual([]);
  });
});
