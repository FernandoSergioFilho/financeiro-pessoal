/**
 * O tour assistido na tela: o holofote e o balão.
 *
 * O conteúdo e o porquê de cada passo estão em `domain/tour.ts`. Aqui só
 * mora o mecanismo, e ele tem três decisões que valem explicar.
 *
 * **O escuro é um `box-shadow` gigante, e não quatro retângulos.** Um
 * elemento posicionado em cima do alvo, com `box-shadow: 0 0 0 9999px`,
 * escurece todo o resto numa única camada — sem quatro divs para manter em
 * sincronia e sem buraco de um pixel nas quebras de arredondamento.
 *
 * **O holofote não captura clique** (`pointer-events: none`): a pessoa
 * continua podendo usar o app com o tour aberto. Travar a tela para ensinar
 * é uma troca ruim quando o que está embaixo é o dinheiro dela.
 *
 * **O alvo some? O passo continua.** Carteira sem cartão não tem etiqueta de
 * fatura, e nem por isso a explicação do cartão deve desaparecer: o balão vai
 * para o centro e o texto é o mesmo. Um tour que muda conforme os dados
 * ensina coisas diferentes para cada pessoa.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  PASSOS, TOTAL_DE_PASSOS, posicaoNoCapitulo, type PassoDoTour,
} from '../domain/tour.ts';
import { imporRegime, soltarRegime } from './regime.ts';
import { imporVista, soltarVista } from './vista-do-painel.ts';

/** Onde o tour parou, para poder ser retomado. */
const CHAVE_DO_PASSO = 'financeiro-pessoal:tour-passo';
/** Se já foi feito alguma vez, para não aparecer sozinho de novo. */
export const CHAVE_DO_TOUR = 'financeiro-pessoal:tour-feito';

/** Quanto de folga o escuro deixa em volta do alvo. */
const FOLGA = 6;
/** O balão nunca encosta na borda da tela. */
const MARGEM = 12;

/**
 * Abaixo desta largura o balão vira folha ancorada embaixo, em vez de bolha
 * perseguindo o alvo.
 *
 * No celular a bolha não tem para onde ir: um cartão de 700px de altura numa
 * tela de 844 não deixa vão nem acima nem abaixo, e o balão acabava em cima
 * do próprio alvo com os botões cortados pela borda. Ancorado embaixo, o
 * alvo fica na metade de cima, o texto rola por dentro e Sair/Próximo nunca
 * saem da tela. É a mesma solução que todo app de celular usa para isto, e
 * por este motivo.
 */
const LARGURA_DE_FOLHA = 576;

/**
 * Esta cópia é a bancada de testes, e não o app de verdade?
 *
 * A marca é posta no HTML por `scripts/build-bancada.mjs`, e só lá. Serve
 * para uma coisa: na bancada o convite do tour aparece TODA vez que a página
 * abre, mesmo depois do tour inteiro feito.
 *
 * Por que isso não vale no app de verdade: lá o convite aparecer de novo a
 * cada abertura seria uma porta batendo na cara de quem já aprendeu. Na
 * bancada é o contrário — ela existe para ser aberta vinte vezes seguidas
 * para conferir a mesma tela, e um convite que some na segunda vez torna a
 * bancada inútil justamente para o que ela serve.
 *
 * Lê de `window` e não de `import.meta.env` de propósito: assim a bancada é
 * o MESMO arquivo que as sondas verificam, com duas linhas injetadas depois,
 * e não um segundo build que ninguém testa.
 */
export function ehBancada(): boolean {
  return Boolean((window as unknown as { __BANCADA__?: boolean }).__BANCADA__);
}

export function jaFezOTour(): boolean {
  if (ehBancada()) return false;
  try {
    return localStorage.getItem(CHAVE_DO_TOUR) !== null;
  } catch {
    return false;
  }
}

function marcarFeito(): void {
  try {
    localStorage.setItem(CHAVE_DO_TOUR, 'sim');
    localStorage.removeItem(CHAVE_DO_PASSO);
  } catch {
    /* Armazenamento bloqueado: o tour reaparece, e isso é melhor que sumir. */
  }
}

function guardarPasso(indice: number): void {
  try {
    localStorage.setItem(CHAVE_DO_PASSO, String(indice));
  } catch {
    /* idem */
  }
}

export function passoGuardado(): number {
  try {
    const bruto = Number(localStorage.getItem(CHAVE_DO_PASSO));
    return Number.isInteger(bruto) && bruto > 0 && bruto < TOTAL_DE_PASSOS ? bruto : 0;
  } catch {
    return 0;
  }
}

interface Retangulo { top: number; left: number; width: number; height: number }

/**
 * O primeiro elemento VISÍVEL com a marca — não o primeiro do DOM.
 *
 * A mesma marca aparece em mais de um lugar de propósito: "novo lançamento"
 * é o botão da barra no notebook e o botão redondo no celular, e cada um está
 * escondido por `@media` na largura do outro. Pegar o primeiro do DOM
 * acertaria metade das telas; pegar o primeiro que tem tamanho acerta as
 * duas, e de quebra resolve o caso do cartão numa aba fechada.
 */
export function alvoVisivel(alvo: string): HTMLElement | null {
  for (const elemento of document.querySelectorAll<HTMLElement>(`[data-tour="${alvo}"]`)) {
    const r = elemento.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) return elemento;
  }
  return null;
}

function medir(alvo: string | undefined): Retangulo | null {
  if (!alvo) return null;
  const elemento = alvoVisivel(alvo);
  if (!elemento) return null;
  const r = elemento.getBoundingClientRect();
  return { top: r.top - FOLGA, left: r.left - FOLGA, width: r.width + FOLGA * 2, height: r.height + FOLGA * 2 };
}

export function Tour({
  aoSair,
  irParaPagina,
  comecarEm = 0,
}: {
  aoSair: () => void;
  irParaPagina: (pagina: string) => void;
  comecarEm?: number;
}) {
  const [indice, setIndice] = useState(comecarEm);
  const [area, setArea] = useState<Retangulo | null>(null);
  const [folha, setFolha] = useState(() => window.innerWidth <= LARGURA_DE_FOLHA);
  const balao = useRef<HTMLDivElement>(null);
  const passo: PassoDoTour = PASSOS[indice] ?? PASSOS[0]!;

  const remedir = useCallback(() => {
    setArea(medir(passo.alvo));
  }, [passo.alvo]);

  /**
   * Rolar até o alvo — na mão, e não com `scrollIntoView`.
   *
   * Dois motivos, os dois descobertos com a sonda falhando:
   *
   * 1. `block: 'center'` centraliza na tela INTEIRA. No celular a folha come
   *    quase metade de baixo, e centralizar punha o alvo justamente atrás
   *    dela. Aqui a conta é feita sobre a faixa que sobra.
   * 2. A rolagem suave leva tempo indeterminado, e a medição acontecia no
   *    meio do caminho: o holofote era desenhado onde o alvo ESTAVA. A
   *    segunda passada é seca, para garantir a chegada.
   */
  const mirar = useCallback((suave: boolean) => {
    if (!passo.alvo) return;
    const elemento = alvoVisivel(passo.alvo);
    if (!elemento) return;
    const r = elemento.getBoundingClientRect();
    const folhaAltura = folha ? (balao.current?.getBoundingClientRect().height ?? 0) + 24 : 0;
    /*
     * A faixa visível começa embaixo da barra fixa do topo, e não em zero.
     * Encostar o alvo em zero o escondia atrás do cabeçalho: no celular o
     * título do cartão e o primeiro número sumiam justamente no passo que
     * falava deles.
     */
    const topo = (document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0) + MARGEM;
    const fundo = window.innerHeight - folhaAltura;
    // Alvo mais alto que a faixa: encosta o topo dele no topo da faixa, que é
    // onde está o que importa (o título do cartão, o primeiro número).
    const desejado = r.height > fundo - topo
      ? r.top - topo
      : r.top - topo - (fundo - topo - r.height) / 2;
    if (Math.abs(desejado) < 2) return;
    window.scrollBy({ top: desejado, behavior: suave ? 'smooth' : 'auto' });
  }, [passo.alvo, folha]);

  /*
   * Trocar de tela, DEPOIS rolar até o alvo, DEPOIS medir — nessa ordem, e
   * numa coisa só.
   *
   * A ordem não é detalhe: `navigate` leva a rolagem de volta ao topo, que é
   * o certo para quem clica no menu. Quando a rolagem até o alvo acontecia
   * antes, o passo mirava um cartão no meio da página e a troca de tela
   * mandava a tela de volta ao começo — o balão ia parar a mil pixels abaixo
   * do que dava para ver, e o tour ficava invisível sem nenhum erro no
   * console. Só uma captura de tela mostrou.
   *
   * E só troca de página quando ela realmente muda: cinco passos seguidos no
   * painel não podem ficar jogando a rolagem para o topo entre um e outro.
   */
  const paginaMostrada = useRef<string | null>(null);
  useEffect(() => {
    guardarPasso(indice);
    if (paginaMostrada.current !== passo.pagina) {
      paginaMostrada.current = passo.pagina;
      irParaPagina(passo.pagina);
    }
    /*
     * O painel aberto por inteiro enquanto o tour corre nele.
     *
     * A vista do painel ("Tudo", "Números", "Gráficos", "Lançamentos") fica
     * guardada neste aparelho. Quem a tinha em "Gráficos" via quatro passos
     * seguidos — disponível, ainda vai sair, orçamento e reserva — apontarem
     * para cartões que não estavam na tela: o tour não quebra quando não acha
     * o alvo, então mostrava quatro balões soltos no meio do nada, falando de
     * números que a pessoa não via. Ninguém reportaria isso como defeito; só
     * acharia o tour ruim.
     *
     * Forçado sem gravar: a vista é escolha dela, e volta a ser a dela
     * quando o tour sair — ver a limpeza mais abaixo.
     */
    if (passo.pagina === 'painel') imporVista('tudo');
    // Os passos descrevem a lista em caixa. Com a outra lente ligada eles
    // mostrariam fatias de rateio e o texto não bateria com a tela — foi
    // esse o defeito da vista do painel, e não se repete aqui.
    imporRegime('caixa');

    let vivo = true;
    // Depois do próximo quadro: a página nova já foi desenhada e o
    // `scrollTo(0)` da navegação já aconteceu.
    const quadro = requestAnimationFrame(() => {
      if (!vivo) return;
      mirar(true);
      remedir();
    });
    // E de novo, seca, para garantir a chegada quando o cartão só apareceu
    // depois ou a rolagem suave ainda estava no meio do caminho.
    const depois = setTimeout(() => {
      if (!vivo) return;
      mirar(false);
      remedir();
    }, 420);
    return () => {
      vivo = false;
      cancelAnimationFrame(quadro);
      clearTimeout(depois);
    };
  }, [indice, passo.pagina, mirar, irParaPagina, remedir]);

  useEffect(() => {
    const aoRedimensionar = () => {
      setFolha(window.innerWidth <= LARGURA_DE_FOLHA);
      remedir();
    };
    window.addEventListener('resize', aoRedimensionar);
    window.addEventListener('scroll', remedir, true);
    return () => {
      window.removeEventListener('resize', aoRedimensionar);
      window.removeEventListener('scroll', remedir, true);
    };
  }, [remedir]);

  // Ao fechar, o painel volta a ser o que a pessoa escolheu.
  useEffect(() => soltarVista, []);
  useEffect(() => soltarRegime, []);

  const ultimo = indice >= TOTAL_DE_PASSOS - 1;
  const avancar = useCallback(() => {
    if (ultimo) {
      marcarFeito();
      aoSair();
    } else {
      setIndice((i) => i + 1);
    }
  }, [ultimo, aoSair]);

  const sair = useCallback(() => {
    marcarFeito();
    aoSair();
  }, [aoSair]);

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') sair();
      else if (evento.key === 'ArrowRight') avancar();
      else if (evento.key === 'ArrowLeft') setIndice((i) => Math.max(0, i - 1));
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [avancar, sair]);

  // O balão fica abaixo do alvo quando cabe, acima quando não cabe, e no
  // centro quando não há alvo. Medido depois de desenhado, porque a altura
  // depende do texto.
  const [posicao, setPosicao] = useState<{ top: number; left: number; lado: 'acima' | 'abaixo' } | null>(null);
  useLayoutEffect(() => {
    const caixa = balao.current;
    if (!caixa || !area || folha) return setPosicao(null);
    const { width: lb, height: hb } = caixa.getBoundingClientRect();
    const abaixo = area.top + area.height + 10;
    const acima = area.top - hb - 10;
    const cabeAbaixo = abaixo + hb + MARGEM < window.innerHeight;
    const preferido = cabeAbaixo ? abaixo
      : acima > MARGEM ? acima
        : window.innerHeight - hb - MARGEM;
    /*
     * O grampo final, e não só a escolha entre acima e abaixo. Um alvo alto
     * demais, ou fora da parte visível porque a rolagem ainda não terminou,
     * dá um "acima" que passa de `MARGEM` e mesmo assim joga o balão para
     * fora da tela por baixo. Grampear sempre custa uma linha e fecha o caso.
     */
    const top = Math.min(Math.max(MARGEM, preferido), Math.max(MARGEM, window.innerHeight - hb - MARGEM));
    const left = Math.min(
      Math.max(MARGEM, area.left + area.width / 2 - lb / 2),
      window.innerWidth - lb - MARGEM,
    );
    /*
     * De que lado o balão ficou, para o bico apontar de volta. Só vale quando
     * ele de fato encostou no alvo: se o grampo o empurrou para outro lugar,
     * um bico apontaria para o nada, o que é pior que bico nenhum.
     */
    const encostou = Math.abs(top - preferido) < 1;
    setPosicao({ top, left, lado: encostou && cabeAbaixo ? 'acima' : 'abaixo' });
  }, [area, indice, folha]);

  const { atual, total } = posicaoNoCapitulo(indice);

  return (
    <div className="tour" role="dialog" aria-modal="false" aria-label={`Tour: ${passo.titulo}`}>
      {area ? (
        <div
          className="tour-holofote"
          style={{ top: area.top, left: area.left, width: area.width, height: area.height }}
        />
      ) : (
        <div className="tour-escuro" />
      )}

      <div
        ref={balao}
        className={`tour-balao${folha ? ' folha' : area ? '' : ' centro'}`}
        style={!folha && area && posicao ? { top: posicao.top, left: posicao.left } : undefined}
        data-tour-balao={passo.id}
      >
        {!folha && area && posicao && (
          <span
            className={`tour-bico ${posicao.lado}`}
            style={{
              // Centrado no alvo, mas nunca escapando das pontas do balão.
              left: Math.min(
                Math.max(14, area.left + area.width / 2 - posicao.left - 7),
                (balao.current?.offsetWidth ?? 300) - 28,
              ),
            }}
            aria-hidden="true"
          />
        )}

        <div className="tour-cabeca">
          <span className="tour-capitulo">
            {passo.capitulo} · {atual}/{total}
          </span>
          <button type="button" className="btn ghost icon" onClick={sair} aria-label="Sair do tour">
            ✕
          </button>
        </div>

        {/* Só o corpo rola. A cabeça e o pé ficam parados: o botão de
            avançar sumindo da tela é o jeito mais rápido de fazer alguém
            desistir de um tour. */}
        <div className="tour-corpo">
          <h3>{passo.titulo}</h3>
          <p>{passo.texto}</p>
        </div>

        <div className="tour-barra" aria-hidden="true">
          <span style={{ width: `${((indice + 1) / TOTAL_DE_PASSOS) * 100}%` }} />
        </div>

        <div className="tour-pe">
          <button type="button" className="btn ghost sm" onClick={sair}>
            Sair
          </button>
          <span className="tour-contagem dim">
            {indice + 1} de {TOTAL_DE_PASSOS}
          </span>
          <span className="tour-navegar">
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => setIndice((i) => Math.max(0, i - 1))}
              disabled={indice === 0}
            >
              Voltar
            </button>
            <button type="button" className="btn primary sm" onClick={avancar} data-tour-proximo>
              {ultimo ? 'Terminar' : 'Próximo'}
            </button>
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * O convite: o que aparece na primeira abertura, antes de qualquer tela.
 *
 * Só aparece para quem **nunca fez o tour e tem a carteira vazia**. As duas
 * condições juntas, e não só a primeira: oferecer "carregar exemplos" a quem
 * já lançou coisas é oferecer um botão que apaga o trabalho dela.
 *
 * Quem já tem dados refaz o tour por Ajustes, sobre os próprios números —
 * que é até melhor, porque aí os exemplos são a vida dela.
 */
export function ConviteDoTour({
  carteiraVazia,
  aoComecar,
  aoCarregarExemplos,
}: {
  carteiraVazia: boolean;
  aoComecar: () => void;
  aoCarregarExemplos: () => void;
}) {
  const [fechado, setFechado] = useState(() => jaFezOTour());
  // Na bancada o convite aparece sempre, com carteira cheia ou vazia: ver
  // `ehBancada`. No app de verdade, só na carteira vazia — oferecer "carregar
  // exemplos" a quem já lançou coisas é oferecer um botão que apaga tudo.
  if (fechado || (!carteiraVazia && !ehBancada())) return null;

  function recusar() {
    marcarFeito();
    setFechado(true);
  }

  /*
   * Fechar o convite ao aceitar é tão óbvio que passou batido — e o estrago
   * só apareceu no celular.
   *
   * No app de verdade o convite sumia sozinho ao carregar os exemplos, porque
   * a condição dele é "carteira vazia" e a carteira deixava de estar vazia.
   * Na bancada, onde ele aparece sempre, nada o fechava: o diálogo ficava
   * atrás do tour do começo ao fim, com o escurecido dele somado ao do tour e
   * o texto "Bem-vindo" vazando por dentro do holofote. A tela ficava uma
   * sopa, e justo nos primeiros passos, que são os que mais importam.
   *
   * Nunca mais depender de um efeito colateral para fechar uma janela: quem
   * abre fecha.
   */
  function aceitar(acao: () => void) {
    setFechado(true);
    acao();
  }

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="Boas-vindas">
      <div className="dialog convite">
        <h2>Bem-vindo</h2>
        <p>
          Este é um controle de <strong>fluxo de caixa</strong>: ele responde quando o dinheiro
          entra e quando sai. Posso te mostrar em dois minutos, apontando cada parte na tela.
        </p>
        {carteiraVazia ? (
          <p className="dim">
            A carteira está vazia, então o tour vai começar carregando alguns lançamentos de
            exemplo — sem eles não haveria gráfico, fatura nem reserva para mostrar. Você apaga
            tudo depois, em Ajustes, com um clique.
          </p>
        ) : (
          <p className="dim">
            Esta carteira já tem lançamentos, então o tour vai correr em cima dos seus próprios
            números.
          </p>
        )}
        {/* A ordem dos botões muda com o estado da carteira, e não por
            capricho: o primeiro botão é o que a maioria vai querer, e
            "carregar exemplos" sobre uma carteira cheia APAGA o que está lá.
            Ele continua ali — a bancada serve para isso —, mas em segundo
            lugar e dizendo o que faz. */}
        <div className="convite-botoes">
          {carteiraVazia ? (
            /*
             * Numa carteira vazia há UM botão, e não dois.
             *
             * Havia aqui um "Fazer o tour na carteira vazia", e era uma
             * armadilha: sem lançamento nenhum o painel mostra só o cartão
             * de "Vamos começar", então os vinte e um passos falavam de
             * saldo, fatura e reserva apontando para o nada. Quem clicasse
             * — e era o botão com a palavra "tour", o mais natural de
             * escolher — via o tour inteiro vazio e concluía, com razão, que
             * estava quebrado.
             *
             * Agora o tour sempre tem o que mostrar: com a carteira vazia
             * ele carrega os exemplos, o que não destrói nada justamente
             * porque não há nada.
             */
            <button type="button" className="btn primary" onClick={() => aceitar(aoCarregarExemplos)}>
              Começar o tour com exemplos
            </button>
          ) : (
            <>
              <button type="button" className="btn primary" onClick={() => aceitar(aoComecar)}>
                Fazer o tour
              </button>
              <button type="button" className="btn" onClick={() => aceitar(aoCarregarExemplos)}>
                Recomeçar com os lançamentos de exemplo
              </button>
            </>
          )}
          <button type="button" className="btn ghost" onClick={recusar}>
            Agora não
          </button>
        </div>
      </div>
    </div>
  );
}
