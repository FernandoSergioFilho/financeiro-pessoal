/**
 * "Achei isto e consertei."
 *
 * Um lançamento gravado com a data de caixa colada nele aparecia no dia
 * errado para sempre (ver `domain/gravavel.ts`). O conserto é automático e
 * silencioso — e silencioso é justamente o problema para quem perguntou
 * "tem outros iguais?". Depois de limpos não há mais como procurar.
 *
 * Então a contagem é feita na carga, antes da limpeza, e aparece aqui: quais
 * lançamentos estavam errados, em que dia estavam caindo e para que dia
 * voltaram. É a resposta à pergunta, com nome e data, em vez da minha
 * palavra.
 *
 * **Aparece uma vez, e sem precisar lembrar que apareceu.** A contagem é feita
 * na carga, e a carga seguinte já encontra o dado limpo: o aviso some sozinho
 * porque não há mais o que contar. Uma marca guardada para "não mostrar de
 * novo" seria código que nunca roda — e código que nunca roda é código que
 * ninguém sabe se funciona.
 */

import { useState } from 'react';

import { formatDate } from '../domain/date.ts';
import { useFinance } from '../state/store.tsx';

export function AvisoDeCorrecao() {
  const { corrigidos } = useFinance();
  const [escondido, setEscondido] = useState(false);

  if (escondido || corrigidos.length === 0) return null;

  const quantos = corrigidos.length;
  return (
    <div className="banner ok" role="status">
      <span className="emoji" aria-hidden="true">🛠️</span>
      <span>
        <strong>
          {quantos === 1
            ? 'Corrigi 1 lançamento que estava aparecendo no dia errado'
            : `Corrigi ${quantos} lançamentos que estavam aparecendo no dia errado`}
        </strong>
        <br />
        <span className="dim">
          {quantos === 1 ? 'Ele voltou' : 'Eles voltaram'} para a própria data, e nada do que você
          lançou mudou de valor.
        </span>
        <ul className="lista-repetidos" style={{ marginTop: 8 }}>
          {corrigidos.slice(0, 8).map((entrada) => (
            <li key={entrada.id}>
              {entrada.description} · <span className="num">{formatDate(entrada.date)}</span>
            </li>
          ))}
          {quantos > 8 && <li className="dim">e mais {quantos - 8}.</li>}
        </ul>
        <button
          type="button"
          className="btn sm ghost"
          style={{ marginTop: 4 }}
          onClick={() => setEscondido(true)}
        >
          Entendi
        </button>
      </span>
    </div>
  );
}
