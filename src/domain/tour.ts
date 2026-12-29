/**
 * O tour assistido: o app se explicando enquanto a pessoa olha para ele.
 *
 * **Por que isto existe ao lado do tutorial escrito.** O tutorial de Ajustes
 * responde "como faço X" para quem já sabe que X existe. Ele não resolve o
 * problema de quem abre o app pela primeira vez e não sabe o que perguntar —
 * e esse é quase todo mundo. Um jogo nunca entrega o manual: ele põe a pessoa
 * dentro da primeira fase e aponta para onde olhar.
 *
 * **Os passos são dados, e não tela.** O mesmo motivo do tutorial escrito,
 * mais um que só vale aqui: cada passo aponta para um elemento real por
 * seletor de CSS, e seletor quebra quando a tela muda. Sendo dado, uma sonda
 * de navegador percorre o tour inteiro e falha se **qualquer** passo não
 * achar seu alvo. Sem isso, um tour apodrece em silêncio: a pessoa que mais
 * precisa dele é a que menos sabe dizer que ele está quebrado.
 *
 * **Nenhum passo exige ação.** A tentação é travar até a pessoa clicar onde
 * se mandou, como num jogo. Mas aqui ela está no próprio dinheiro, não numa
 * fase: travar o app para ensinar é uma troca ruim. O tour aponta, explica e
 * avança no ritmo de quem lê — e sai inteiro a qualquer momento.
 *
 * **A ordem é a de quem está aprendendo.** Começa pelo número que responde
 * "posso gastar?" e termina no que só importa no segundo mês. O cartão vem
 * cedo porque é onde o app faz algo que quase nenhum outro faz, e não
 * entender isso é achar que os números estão errados.
 */

/** As telas que um passo pode pedir. Os mesmos ids da navegação. */
export type PaginaDoTour =
  | 'painel' | 'lancamentos' | 'recorrentes' | 'parceladas' | 'investimentos' | 'ajustes';

export interface PassoDoTour {
  id: string;
  /** Em que tela o passo acontece. */
  pagina: PaginaDoTour;
  /**
   * O que destacar, pelo nome que o elemento carrega em `data-tour`.
   * Ausente quer dizer "sem alvo": o balão fica no centro, para o que é
   * conceito e não botão.
   *
   * **É marca no elemento, e não seletor de CSS, de propósito.** Um seletor
   * como `.card:nth-child(3) .stat` quebra na primeira vez que alguém mexe no
   * layout, e quebra em silêncio. Uma marca `data-tour` é uma declaração de
   * que aquele elemento é apontado pelo tour: quem for movê-lo vê a marca ali
   * e a leva junto. E a sonda cobra as duas pontas.
   *
   * Quando o alvo não existe — uma carteira sem cartão, por exemplo —, o
   * passo **não some**: vira um balão central. Um tour que pula passos
   * conforme os dados é um tour que ensina coisas diferentes para cada pessoa.
   */
  alvo?: string;
  titulo: string;
  texto: string;
  /** O capítulo a que pertence, para a barra de progresso ter sentido. */
  capitulo: string;
}

export const CAPITULOS_DO_TOUR = [
  'O essencial',
  'A lista',
  'O cartão de crédito',
  'O que se repete',
  'Guardar e investir',
  'Seus dados',
] as const;

export const PASSOS: PassoDoTour[] = [
  /* ----------------------------------------------------- O essencial */
  {
    id: 'boas-vindas',
    pagina: 'painel',
    capitulo: 'O essencial',
    titulo: 'Este app é um fluxo de caixa',
    texto:
      'Ele não pergunta quanto você tem. Ele responde quando o dinheiro entra e quando sai — '
      + 'que é o que decide se dá para comprar hoje. Vou te mostrar em dois minutos. '
      + 'Pode sair quando quiser, e voltar depois em Ajustes.',
  },
  {
    id: 'disponivel',
    pagina: 'painel',
    alvo: 'disponivel',
    capitulo: 'O essencial',
    titulo: 'Dinheiro disponível',
    texto:
      'O que existe agora nas suas contas de caixa — já descontadas as faturas de cartão que '
      + 'venceram. Não é patrimônio: o que está investido fica de fora, porque não é dinheiro '
      + 'de gastar hoje.',
  },
  {
    id: 'ainda-vai-sair',
    pagina: 'painel',
    alvo: 'ainda-vai-sair',
    capitulo: 'O essencial',
    titulo: '"Ainda vai sair" é o número que salva o mês',
    texto:
      'Tudo que já está marcado para sair até o fim do período: contas fixas, parcelas, '
      + 'boletos. É a diferença entre "sobrou R$ 800" e "sobrou R$ 800 mas ainda vence R$ 1.200".',
  },
  {
    id: 'orcamento',
    pagina: 'painel',
    alvo: 'orcamento',
    capitulo: 'O essencial',
    titulo: 'Quanto ainda dá para gastar',
    texto:
      'Entrou, menos o que já saiu, menos o que ainda vai sair. O que resta é escolha sua — '
      + 'e dividido pelos dias que faltam vira um limite por dia, que é mais fácil de seguir.',
  },
  {
    id: 'reserva',
    pagina: 'painel',
    alvo: 'reserva',
    capitulo: 'O essencial',
    titulo: 'Quantos meses você sobrevive sem renda',
    texto:
      'A reserva de emergência, que vem antes de investir qualquer coisa. O alvo muda com a '
      + 'sua renda: 3 meses para servidor, 6 para carteira assinada, 12 para autônomo. '
      + 'Em Ajustes você marca em quais contas ela está guardada.',
  },
  {
    id: 'periodo',
    pagina: 'painel',
    alvo: 'periodo',
    capitulo: 'O essencial',
    titulo: 'Todo número obedece ao período',
    texto:
      'Mude aqui e a tela inteira muda junto. Dá para ver um mês, um trimestre, um ano ou '
      + 'tudo — e "Hoje" volta para o mês corrente de qualquer lugar.',
  },
  {
    id: 'grafico',
    pagina: 'painel',
    alvo: 'grafico-saldo',
    capitulo: 'O essencial',
    titulo: 'O saldo dia a dia',
    texto:
      'A linha mostra onde o dinheiro aperta antes de apertar. Se ela cruza o zero no dia 23, '
      + 'você tem até o dia 23 para resolver — e não uma surpresa no dia 23.',
  },

  /* ---------------------------------------------------------- A lista */
  {
    id: 'lista',
    pagina: 'lancamentos',
    alvo: 'lista',
    capitulo: 'A lista',
    titulo: 'Tudo que entrou e saiu',
    texto:
      'Cada linha é um movimento, agrupado pelo dia em que o dinheiro se move. Tocar numa '
      + 'linha abre para editar.',
  },
  {
    id: 'regime',
    pagina: 'lancamentos',
    alvo: 'regime',
    capitulo: 'A lista',
    titulo: 'A mesma lista, contada de dois jeitos',
    texto:
      'O seguro do carro custa R$ 1.420 uma vez por ano. Em "quando o dinheiro sai", '
      + 'dezembro leva o tranco inteiro. Em "a que mês pertence", ele custa R$ 118,33 '
      + 'todo mês — que é o que custa de verdade. As duas leituras são certas, e '
      + 'respondem a perguntas diferentes. Saldo e reserva ficam sempre em caixa.',
  },
  {
    id: 'eixos',
    pagina: 'lancamentos',
    alvo: 'eixos',
    capitulo: 'A lista',
    titulo: 'Três filtros que se combinam',
    texto:
      'Tipo (entrada, saída, transferência), situação (confirmado, em aberto, atrasado) e '
      + 'origem (avulso, parcelado, recorrente). Eles valem ao mesmo tempo: "só as saídas '
      + 'recorrentes que ainda não paguei" é um recorte de três cliques.',
  },
  {
    id: 'confirmar',
    pagina: 'lancamentos',
    alvo: 'confirmar',
    capitulo: 'A lista',
    titulo: 'Nada nasce pago',
    texto:
      'Todo lançamento começa como previsto. O círculo confirma que o dinheiro se moveu de '
      + 'verdade — é isso que separa o que você planejou do que aconteceu.',
  },
  {
    id: 'novo',
    pagina: 'lancamentos',
    alvo: 'novo-lancamento',
    capitulo: 'A lista',
    titulo: 'Um botão para os três tipos',
    texto:
      'Avulso, parcelado e recorrente saem daqui. O app lembra a categoria que você costuma '
      + 'usar para cada nome, e dá para ditar por voz em vez de digitar.',
  },

  /* ----------------------------------------------- O cartão de crédito */
  {
    id: 'cartao-conceito',
    pagina: 'lancamentos',
    capitulo: 'O cartão de crédito',
    titulo: 'A compra no cartão cai no mês em que a FATURA VENCE',
    texto:
      'Esta é a parte que confunde, e é onde o app está certo e a planilha comum está errada. '
      + 'Uma compra de 2 de setembro num cartão que vence dia 10 de outubro aparece em '
      + 'OUTUBRO — porque é em outubro que o dinheiro sai da sua conta.',
  },
  {
    id: 'etiqueta',
    pagina: 'lancamentos',
    alvo: 'etiqueta-de-deslocamento',
    capitulo: 'O cartão de crédito',
    titulo: 'A etiqueta diz por que a linha mudou de dia',
    texto:
      '💳 é a fatura do cartão: ao lado vem a data da compra. 🏦 é o banco fechado — fim de '
      + 'semana ou feriado — e passando o dedo em cima ela diz qual feriado. São os treze '
      + 'feriados bancários nacionais, Carnaval e Corpus Christi incluídos.',
  },
  {
    id: 'cartao-saldo',
    pagina: 'painel',
    alvo: 'saldo-por-conta',
    capitulo: 'O cartão de crédito',
    titulo: 'O saldo do cartão é o que você DEVE',
    texto:
      'Por isso ele aparece negativo e não entra no dinheiro disponível. Cartão não é '
      + 'dinheiro que se tem, é conta que se deve — e ela já está marcada para sair no dia do '
      + 'vencimento.',
  },

  /* --------------------------------------------------- O que se repete */
  {
    id: 'recorrentes',
    pagina: 'recorrentes',
    alvo: 'recorrentes',
    capitulo: 'O que se repete',
    titulo: 'Cadastre uma vez, vale para sempre',
    texto:
      'Aluguel, salário, assinatura, seguro. O app projeta as próximas ocorrências sozinho, e '
      + 'elas já contam no "ainda vai sair" dos meses à frente.',
  },
  {
    id: 'recorrentes-editar',
    pagina: 'recorrentes',
    capitulo: 'O que se repete',
    titulo: 'Mudou o valor? Você escolhe o alcance',
    texto:
      'Ao editar uma ocorrência, o app pergunta se é "somente esta" ou "esta e as futuras" — '
      + 'igual à agenda do Google. O aluguel que subiu em março não reescreve janeiro.',
  },
  {
    id: 'parceladas',
    pagina: 'parceladas',
    alvo: 'parceladas',
    capitulo: 'O que se repete',
    titulo: 'Parcelas que você acompanha até o fim',
    texto:
      'Cadastre o total e o número de parcelas; o app cria todas e mostra quanto ainda falta. '
      + 'Cada parcela entra no mês certo, e as do cartão seguem a regra da fatura.',
  },

  /* ------------------------------------------------ Guardar e investir */
  {
    id: 'investimentos',
    pagina: 'investimentos',
    alvo: 'investimentos',
    capitulo: 'Guardar e investir',
    titulo: 'Aporte, resgate e rendimento',
    texto:
      'Aqui entra o que você guarda. Uma regra importante: **o rendimento não é entrada do '
      + 'mês**. Ele engorda o patrimônio e só vira caixa no dia do resgate — contá-lo como '
      + 'renda faria o app dizer que sobrou dinheiro que ninguém pode gastar.',
  },

  /* --------------------------------------------------------- Seus dados */
  {
    id: 'ajustes-contas',
    pagina: 'ajustes',
    alvo: 'contas',
    capitulo: 'Seus dados',
    titulo: 'As contas e os dias do cartão',
    texto:
      'Cadastre cada conta e cada cartão com o dia do fechamento e do vencimento — é daí que '
      + 'sai a conta da fatura. Aqui também se marca quais contas formam a sua reserva.',
  },
  {
    id: 'ajustes-dados',
    pagina: 'ajustes',
    alvo: 'seus-dados',
    capitulo: 'Seus dados',
    titulo: 'Backup, importação e a nuvem',
    texto:
      'Baixe uma cópia quando quiser, importe o extrato do banco em CSV ou PDF, e ligue a '
      + 'sincronização para usar o mesmo controle em dois aparelhos. O tutorial escrito, com '
      + 'tudo em detalhe, também mora aqui.',
  },
  {
    id: 'fim',
    pagina: 'painel',
    capitulo: 'Seus dados',
    titulo: 'É isso',
    texto:
      'O resto você descobre usando. Se quiser rever, o tour fica em Ajustes — e os exemplos '
      + 'que você viu podem ser apagados de lá a qualquer momento.',
  },
];

/** Todas as marcas que o tour aponta, para a sonda poder cobrar cada uma. */
export function alvosDoTour(): string[] {
  return [...new Set(PASSOS.map((p) => p.alvo).filter((a): a is string => Boolean(a)))];
}

/** Quantos passos existem, para a tela não contar na mão. */
export const TOTAL_DE_PASSOS = PASSOS.length;

/** O passo de um índice, protegido contra índice fora da lista. */
export function passoEm(indice: number): PassoDoTour | null {
  return PASSOS[indice] ?? null;
}

/**
 * O número deste passo dentro do capítulo, e o tamanho do capítulo.
 *
 * "3 de 22" não diz nada a quem está no meio; "capítulo 2 de 6" diz quanto
 * falta de verdade.
 */
export function posicaoNoCapitulo(indice: number): { atual: number; total: number } {
  const passo = PASSOS[indice];
  if (!passo) return { atual: 0, total: 0 };
  const doCapitulo = PASSOS.filter((p) => p.capitulo === passo.capitulo);
  return { atual: doCapitulo.indexOf(passo) + 1, total: doCapitulo.length };
}

/** O índice do primeiro passo de cada capítulo, para pular direto. */
export function iniciosDosCapitulos(): { capitulo: string; indice: number }[] {
  const vistos = new Set<string>();
  const inicios: { capitulo: string; indice: number }[] = [];
  PASSOS.forEach((passo, indice) => {
    if (vistos.has(passo.capitulo)) return;
    vistos.add(passo.capitulo);
    inicios.push({ capitulo: passo.capitulo, indice });
  });
  return inicios;
}
