/**
 * O seletor das duas lentes, e o aviso de que uma delas está ligada.
 *
 * O mapa de qual tela usa qual está em `ui/regime.ts`; aqui é só a tela.
 */

import { useEffect, useState } from 'react';

import { REGIMES, type Regime } from '../../domain/competencia.ts';
import { assinarRegime, guardarRegime, lerRegime } from '../regime.ts';

/** O regime escolhido, acompanhando quem trocar em qualquer outra tela. */
export function useRegime(): Regime {
  const [regime, setRegime] = useState<Regime>(lerRegime);
  useEffect(() => assinarRegime(setRegime), []);
  return regime;
}

export function SeletorDeRegime({ dataTour }: { dataTour?: string }) {
  const regime = useRegime();
  const atual = REGIMES.find((r) => r.valor === regime) ?? REGIMES[0]!;
  return (
    <div className="regime" data-tour={dataTour}>
      <div className="segmented regime-botoes" role="group" aria-label="Como contar os lançamentos">
        {REGIMES.map((opcao) => (
          <button
            key={opcao.valor}
            type="button"
            aria-pressed={opcao.valor === regime}
            title={opcao.explicacao}
            onClick={() => guardarRegime(opcao.valor)}
          >
            {opcao.rotulo}
          </button>
        ))}
      </div>
      {/*
        * A explicação aparece só na lente que NÃO é a padrão.
        *
        * Não é economia de espaço por economia: no celular a lista já começa
        * abaixo da dobra, e um parágrafo fixo aqui empurra mais. O risco que
        * a explicação existe para cobrir é o de alguém estar em competência
        * sem saber — e é exatamente aí que ela fica. Na lente de caixa, que
        * é o que o app sempre foi, o botão marcado já diz tudo, e o `title`
        * de cada um explica para quem quiser saber antes de trocar.
        */}
      {regime !== 'caixa' && <p className="regime-explicacao muted">{atual.explicacao}</p>}
    </div>
  );
}

/**
 * O lembrete nos cartões de dinheiro, quando a lente está em competência.
 *
 * Sem ele a pessoa troca a lente, esquece, olha o saldo e lê um número de
 * caixa achando que é de competência — ou pior, o contrário. O cartão diz
 * sozinho de onde o número dele vem.
 */
export function SeloDeCaixa() {
  const regime = useRegime();
  if (regime !== 'competencia') return null;
  return <span className="selo-caixa" title="Saldo não tem versão por competência: ou o dinheiro está na conta, ou não está.">sempre em caixa</span>;
}
