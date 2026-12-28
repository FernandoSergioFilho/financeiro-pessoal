/**
 * O cartão da reserva de emergência.
 *
 * O número que todo planejador pergunta primeiro e que o app tinha as duas
 * metades para calcular havia muito tempo. O porquê de cada escolha de
 * cálculo está em `domain/reserva.ts`; aqui é só a tela.
 *
 * **O alvo fica no aparelho, e não na carteira.** Três meses, seis ou doze é
 * uma preferência de leitura, não um dado financeiro: não muda nenhum
 * lançamento, não precisa viajar entre aparelhos e não vale uma migração de
 * esquema. Se um dia o app tiver um perfil de usuário (o item 5.3 do plano),
 * ele passa a mandar aqui.
 */

import { useMemo, useState } from 'react';

import { addMonthsToKey, monthEnd, monthKey, monthStart, today } from '../../domain/date.ts';
import { saldoDaReserva } from '../../domain/caixa.ts';
import { formatMoney } from '../../domain/money.ts';
import {
  ALVOS, ALVO_PADRAO, MESES_DE_BASE, calcularReserva, frase,
  gastoMensalDeReferencia, recomendacao, sobraMensalMedia,
} from '../../domain/reserva.ts';
import { monthlySeries } from '../../domain/summary.ts';
import { entriesInRange } from '../../state/selectors.ts';
import { useFinance } from '../../state/store.tsx';
import { Card } from './primitives.tsx';

const CHAVE_DO_ALVO = 'financeiro-pessoal:alvo-da-reserva';

function alvoGuardado(): number {
  try {
    const bruto = Number(localStorage.getItem(CHAVE_DO_ALVO));
    return ALVOS.some((a) => a.meses === bruto) ? bruto : ALVO_PADRAO;
  } catch {
    return ALVO_PADRAO;
  }
}

const TOM: Record<string, string> = {
  critica: 'ruim', baixa: 'atencao', caminho: 'neutro', completa: 'bom', 'sem-base': 'neutro',
};

export function ReservaDeEmergencia() {
  const { data } = useFinance();
  const [alvoMeses, setAlvo] = useState(alvoGuardado);

  const reserva = useMemo(() => {
    const hoje = today();
    // Meses FECHADOS: o corrente está pela metade e puxaria a média para baixo.
    const ultimoFechado = addMonthsToKey(monthKey(hoje), -1);
    const meses = Array.from({ length: MESES_DE_BASE }, (_, i) =>
      addMonthsToKey(ultimoFechado, i - (MESES_DE_BASE - 1)));
    const janela = entriesInRange(data, monthStart(meses[0]!), monthEnd(ultimoFechado));
    const serie = monthlySeries(janela, meses);

    const mensal = gastoMensalDeReferencia(serie.map((m) => m.expense));
    const sobra = sobraMensalMedia(serie.filter((m) => m.income > 0 || m.expense > 0).map((m) => m.net));
    const guardado = saldoDaReserva(data.accounts, data.entries, { onlySettled: true, upTo: hoje });
    return calcularReserva(mensal, guardado, alvoMeses, sobra);
  }, [data, alvoMeses]);

  function escolher(meses: number) {
    setAlvo(meses);
    try {
      localStorage.setItem(CHAVE_DO_ALVO, String(meses));
    } catch {
      // Armazenamento bloqueado: a escolha vale só nesta sessão.
    }
  }

  const conselho = recomendacao(reserva);
  const porcento = reserva.alvo > 0 ? Math.min(100, (reserva.guardado / reserva.alvo) * 100) : 0;

  return (
    <Card title="Reserva de emergência">
      {/* O miolo é o que o tour assistido aponta: a frase, a barra e os três
          números. Apontar o cartão inteiro destacava meia tela e não dizia
          nada — ver `domain/tour.ts`. */}
      <div className="reserva-miolo" data-tour="reserva">
      <p className={`reserva-frase ${TOM[reserva.situacao]}`}>{frase(reserva)}</p>

      {reserva.situacao !== 'sem-base' && (
        <>
          <div
            className="reserva-barra"
            role="progressbar"
            aria-valuenow={Math.round(porcento)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progresso da reserva"
          >
            <span className={`preenchido ${TOM[reserva.situacao]}`} style={{ width: `${porcento}%` }} />
          </div>

          <div className="reserva-numeros">
            <span>
              <span className="dim">Guardado</span>
              <strong className="num">{formatMoney(reserva.guardado)}</strong>
            </span>
            <span>
              <span className="dim">Alvo ({reserva.alvoMeses} meses)</span>
              <strong className="num">{formatMoney(reserva.alvo)}</strong>
            </span>
            <span>
              <span className="dim">Gasto por mês</span>
              <strong className="num">{formatMoney(reserva.mensal)}</strong>
            </span>
          </div>

          {reserva.mesesParaCompletar !== null && (
            <p className="dim">
              No ritmo do que você tem sobrado, a reserva fecha em{' '}
              <strong>
                {reserva.mesesParaCompletar} {reserva.mesesParaCompletar === 1 ? 'mês' : 'meses'}
              </strong>
              .
            </p>
          )}
        </>
      )}
      </div>

      {conselho && <p className="reserva-conselho">{conselho}</p>}

      <div className="field">
        <label className="dim">Quantos meses você quer cobrir</label>
        {/* `aria-pressed` e não uma classe: é assim que todo segmentado deste
            app marca o escolhido, e foi o que faltou na primeira versão —
            nenhum dos três parecia selecionado. */}
        <div className="segmented">
          {ALVOS.map((a) => (
            <button
              key={a.meses}
              type="button"
              aria-pressed={a.meses === alvoMeses}
              onClick={() => escolher(a.meses)}
              title={a.rotulo}
            >
              {a.meses} meses
            </button>
          ))}
        </div>
        <p className="dim reserva-nota">
          Três meses bastam para servidor ou renda muito estável; seis é a regra para carteira
          assinada; doze para quem é autônomo ou tem renda que varia.
        </p>
      </div>

      <p className="dim reserva-nota">
        O gasto por mês é a média das saídas dos últimos meses fechados — é quanto custa viver
        como você vive hoje. Num aperto de verdade esses gastos caem, então a reserva dura mais
        do que diz aqui. O que conta como guardado são as contas marcadas como reserva, em
        Ajustes.
      </p>
    </Card>
  );
}
