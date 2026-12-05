/**
 * Como ESTE documento trata crédito e débito.
 *
 * Todo banco escreve de um jeito. O extrato da conta costuma trazer sinal:
 * negativo sai, positivo entra. A fatura do cartão costuma vir sem sinal
 * nenhum, com tudo positivo, porque ali tudo é compra — menos as duas ou três
 * linhas que não são: o pagamento da fatura anterior, um estorno, um cashback.
 *
 * O app pedia isso numa caixinha de marcar, "Tudo é gasto", e quem marcava
 * transformava **toda** linha em despesa. Numa fatura do Nubank, que sempre
 * traz "Pagamento recebido" como primeira linha, isso lançava o pagamento da
 * fatura como se fosse mais uma compra — um erro do tamanho da fatura inteira,
 * e silencioso.
 *
 * Então em vez de uma caixinha, uma leitura: o documento é olhado por inteiro,
 * o app diz o que entendeu e por quê, e **pergunta quando não tem certeza**,
 * antes de qualquer gravação.
 *
 * **O palpite nunca é escondido.** Cada conclusão vem com a evidência que a
 * sustenta, em português, para quem conhece o próprio extrato poder discordar.
 */

import { chaveDeNome } from './text.ts';
import type { LinhaDeExtrato } from './conciliacao.ts';

export type TipoDeDocumento = 'extrato' | 'fatura';

/**
 * Palavras que, numa fatura, marcam uma linha que **abate** em vez de somar.
 *
 * São conservadoras de propósito: só termos que não aparecem no nome de uma
 * compra comum. "Desconto" ficou de fora — "DESCONTO PARCELA" aparece em
 * compra —, assim como "ajuste", que é vago demais.
 */
const TERMOS_DE_CREDITO = [
  'pagamento recebido', 'pagamento efetuado', 'pgto recebido', 'pagto recebido',
  'pagamento de fatura', 'pagamento fatura', 'pagto efetuado', 'pgto efetuado',
  'estorno', 'estornado', 'devolucao', 'devolvido', 'reembolso', 'cashback',
  'credito de', 'credito recebido', 'saldo em favor', 'anuidade estornada',
];

/** A linha é, pelo texto, um crédito? */
export function pareceCredito(descricao: string): boolean {
  const texto = chaveDeNome(descricao);
  return TERMOS_DE_CREDITO.some((termo) => texto.includes(termo));
}

export interface OpcaoDaPergunta {
  rotulo: string;
  detalhe: string;
  tipo: TipoDeDocumento;
  /** Numa fatura, os negativos são crédito ou são compra escrita com menos? */
  negativoEhCredito: boolean;
}

export interface PerguntaDaConvencao {
  texto: string;
  opcoes: OpcaoDaPergunta[];
}

export interface Convencao {
  tipo: TipoDeDocumento;
  /** Numa fatura, quais linhas abatem em vez de somar. */
  ehCredito: (linha: LinhaDeExtrato) => boolean;
  /** Quantas linhas caem de cada lado, para a tela resumir. */
  creditos: LinhaDeExtrato[];
  debitos: LinhaDeExtrato[];
  /** O que sustenta a conclusão, em português. */
  evidencias: string[];
  /** `duvidosa` significa: não grave nada antes de perguntar. */
  confianca: 'certa' | 'provavel' | 'duvidosa';
  pergunta: PerguntaDaConvencao | null;
}

export interface ComoLer {
  tipo: TipoDeDocumento;
  negativoEhCredito: boolean;
}

/**
 * Lê a convenção do documento inteiro.
 *
 * `respondido` é a escolha de quem já respondeu a pergunta: quando vem, ela
 * manda, e a leitura só descreve o que foi escolhido.
 */
export function lerConvencao(
  linhas: readonly LinhaDeExtrato[],
  contaEhCartao: boolean,
  respondido?: ComoLer,
): Convencao {
  const negativos = linhas.filter((l) => l.valor < 0);
  const positivos = linhas.filter((l) => l.valor > 0);
  const pelaPalavra = linhas.filter((l) => pareceCredito(l.descricao));

  if (respondido) return montar(linhas, respondido, pelaPalavra, ['Você escolheu como ler este documento.']);

  // 1. Nenhum sinal: ou é fatura, ou é um extrato que não escreve o menos.
  if (negativos.length === 0) {
    if (contaEhCartao) {
      return montar(linhas, { tipo: 'fatura', negativoEhCredito: true }, pelaPalavra, [
        `Todos os ${linhas.length} valores vêm positivos, e a conta escolhida é um cartão: li como fatura, onde tudo é compra.`,
        ...(pelaPalavra.length > 0
          ? [`${contar(pelaPalavra.length, 'linha', 'linhas')} abatem a fatura pelo que está escrito nelas.`]
          : []),
      ]);
    }
    return comDuvida(linhas, pelaPalavra, [
      `Todos os ${linhas.length} valores vêm positivos, e a conta escolhida não é cartão.`,
      'Sem sinal, não dá para saber pelo arquivo o que entrou e o que saiu.',
    ]);
  }

  // 2. Só negativos: tudo saiu, dê o nome que der.
  if (positivos.length === 0) {
    return montar(linhas, { tipo: 'extrato', negativoEhCredito: true }, pelaPalavra, [
      `Todos os ${linhas.length} valores vêm negativos: li todos como saída.`,
    ]);
  }

  // 3. Sinais misturados.
  if (!contaEhCartao) {
    return montar(linhas, { tipo: 'extrato', negativoEhCredito: true }, pelaPalavra, [
      `${contar(negativos.length, 'valor negativo', 'valores negativos')} e `
      + `${contar(positivos.length, 'positivo', 'positivos')}: li como extrato, `
      + 'negativo saindo e positivo entrando.',
    ]);
  }

  // Fatura com sinais misturados. O normal é o negativo ser crédito; mas há
  // banco que escreve a compra com menos, e aí seria o contrário. O que
  // desempata é o texto das linhas negativas.
  const negativosComPalavra = negativos.filter((l) => pareceCredito(l.descricao));
  if (negativosComPalavra.length === negativos.length) {
    return montar(linhas, { tipo: 'fatura', negativoEhCredito: true }, pelaPalavra, [
      'A conta escolhida é um cartão, e li o arquivo como fatura.',
      `${contar(negativos.length, 'linha vem', 'linhas vêm')} com valor negativo, e `
      + `${negativos.length === 1 ? 'ela é' : 'todas são'} de pagamento ou estorno: `
      + `${negativos.length === 1 ? 'ela abate' : 'elas abatem'} a fatura.`,
    ]);
  }

  if (negativos.length > positivos.length) {
    return comDuvida(linhas, pelaPalavra, [
      'A conta escolhida é um cartão, mas o arquivo tem mais valores negativos que positivos.',
      'Isso acontece quando o documento escreve as compras com o sinal de menos — e aí ler os negativos como crédito inverteria a fatura inteira.',
    ]);
  }

  return montar(linhas, { tipo: 'fatura', negativoEhCredito: true }, pelaPalavra, [
    'A conta escolhida é um cartão, e li o arquivo como fatura.',
    `${contar(negativos.length, 'linha negativa abate', 'linhas negativas abatem')} a fatura.`,
    ...(negativosComPalavra.length < negativos.length
      ? [`Nem ${negativos.length === 1 ? 'ela traz' : 'todas trazem'} palavra de crédito; confira as marcadas.`]
      : []),
  ]);
}

const PERGUNTA: PerguntaDaConvencao = {
  texto: 'Como este documento trata o que entra e o que sai?',
  opcoes: [
    {
      rotulo: 'É fatura de cartão',
      detalhe: 'Tudo é compra, menos pagamentos e estornos, que abatem.',
      tipo: 'fatura',
      negativoEhCredito: true,
    },
    {
      rotulo: 'É extrato de conta',
      detalhe: 'Negativo saiu, positivo entrou.',
      tipo: 'extrato',
      negativoEhCredito: true,
    },
    {
      rotulo: 'É fatura, e o menos é compra',
      detalhe: 'Documento que escreve as compras com sinal negativo.',
      tipo: 'fatura',
      negativoEhCredito: false,
    },
  ],
};

function comDuvida(
  linhas: readonly LinhaDeExtrato[],
  pelaPalavra: readonly LinhaDeExtrato[],
  evidencias: string[],
): Convencao {
  // Na dúvida, descreve pelo palpite mais provável — mas marcado como dúvida,
  // que é o que impede a tela de deixar gravar antes da resposta.
  const base = montar(linhas, { tipo: 'extrato', negativoEhCredito: true }, pelaPalavra, evidencias);
  return { ...base, confianca: 'duvidosa', pergunta: PERGUNTA };
}

function montar(
  linhas: readonly LinhaDeExtrato[],
  como: ComoLer,
  pelaPalavra: readonly LinhaDeExtrato[],
  evidencias: string[],
): Convencao {
  const chaves = new Set(pelaPalavra.map(identificar));

  const ehCredito = (linha: LinhaDeExtrato): boolean => {
    if (como.tipo === 'extrato') return linha.valor > 0;
    if (chaves.has(identificar(linha))) return true;
    return como.negativoEhCredito ? linha.valor < 0 : false;
  };

  const creditos = linhas.filter(ehCredito);
  return {
    tipo: como.tipo,
    ehCredito,
    creditos,
    debitos: linhas.filter((linha) => !ehCredito(linha)),
    evidencias,
    confianca: 'certa',
    pergunta: null,
  };
}

/** Uma linha é ela mesma pela posição no arquivo, que não se repete. */
function identificar(linha: LinhaDeExtrato): string {
  return `${linha.linha}:${linha.data}:${linha.valor}`;
}

function contar(quantas: number, singular: string, plural: string): string {
  return `${quantas} ${quantas === 1 ? singular : plural}`;
}
