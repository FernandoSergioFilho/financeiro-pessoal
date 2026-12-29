/**
 * Qual lente a tela está usando: caixa ou competência.
 *
 * ## O mapa — qual tela usa qual, e por quê
 *
 * A regra é uma frase: **tudo que responde "dá para pagar?" é caixa, sempre.**
 * Só o que responde "quanto custa o meu mês?" aceita a segunda lente.
 *
 * | Fica em CAIXA, sempre | Por quê |
 * | --- | --- |
 * | Dinheiro disponível | É saldo de conta. Não existe saldo "por competência". |
 * | Ainda vai sair | É o que vai deixar a conta neste período. |
 * | Orçamento do mês | Responde quanto ainda dá para gastar sem furar. |
 * | Alerta vermelho | "Em 03/10 o dinheiro acaba" é um fato de caixa. |
 * | Reserva de emergência | Mede meses de sobrevivência com dinheiro de verdade. |
 * | Saldo por conta | É extrato. |
 * | Gráfico do saldo dia a dia | O eixo é o dia em que o dinheiro se move. |
 *
 * | Aceita a lente | Por quê |
 * | --- | --- |
 * | A lista de lançamentos | A pergunta "o que gastei em setembro" tem duas respostas legítimas. |
 * | Gastos por categoria | Quanto custa comer, morar, ir e voltar — custo, não desembolso. |
 * | Comparação entre meses | Comparar meses só faz sentido com meses comparáveis. |
 *
 * Esta separação é construída, e não combinada: a lente entra por um hook
 * próprio (`useEntriesDoRegime`), e as telas de caixa continuam no
 * `usePeriodEntries` de sempre. Uma tela de caixa não tem como pegar a lente
 * por engano — ela teria de trocar de hook, de propósito. A prova em
 * `src/ui/regime.test.ts` vigia isso.
 *
 * A escolha é guardada no aparelho, como o tema: é jeito de olhar, não dado
 * da carteira, e por isso não entra no backup nem viaja na sincronização.
 */

import type { Regime } from '../domain/competencia.ts';

const CHAVE = 'financeiro-pessoal:regime';

export function ehRegime(valor: unknown): valor is Regime {
  return valor === 'caixa' || valor === 'competencia';
}

/** A escolha guardada, ignorando qualquer imposição. */
function escolhaGuardada(): Regime {
  try {
    const bruto = localStorage.getItem(CHAVE);
    return ehRegime(bruto) ? bruto : 'caixa';
  } catch {
    return 'caixa';
  }
}

/** A lente que vale na tela agora: a imposta pelo tour, ou a escolhida. */
export function lerRegime(): Regime {
  return imposta ?? escolhaGuardada();
}

/**
 * A lente que o tour impôs, fora do que a pessoa escolheu.
 *
 * Vive no módulo, e não num componente, pelo mesmo motivo da vista do painel:
 * o tour troca de página, componentes montam e desmontam, e a imposição tem
 * de atravessar isso. Já houve um defeito exatamente assim — passos do tour
 * apontando para campos que a tela não estava desenhando porque a escolha
 * guardada era outra.
 */
let imposta: Regime | null = null;

const ouvintes = new Set<(regime: Regime) => void>();

export function assinarRegime(ouvinte: (regime: Regime) => void): () => void {
  ouvintes.add(ouvinte);
  return () => { ouvintes.delete(ouvinte); };
}

function avisar(regime: Regime): void {
  for (const ouvinte of ouvintes) ouvinte(regime);
}

/** A pessoa escolheu. Isso vence qualquer imposição e fica guardado. */
export function guardarRegime(regime: Regime): void {
  imposta = null;
  try { localStorage.setItem(CHAVE, regime); } catch { /* aba anônima */ }
  avisar(regime);
}

/**
 * O tour força uma lente, sem guardar.
 *
 * Os passos falam de uma lista em caixa; com a outra lente ligada eles
 * mostrariam fatias de rateio e o texto não bateria com a tela. Isto é
 * emprestado, não escolhido — `soltarRegime` devolve.
 */
export function imporRegime(regime: Regime): void {
  if (imposta === regime) return;
  imposta = regime;
  avisar(regime);
}

/** Devolve a lente que a pessoa tinha escolhido. */
export function soltarRegime(): void {
  if (imposta === null) return;
  imposta = null;
  avisar(escolhaGuardada());
}
