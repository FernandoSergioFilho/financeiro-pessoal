/**
 * O que o painel mostra: tudo, ou só uma parte dele.
 *
 * O painel cresceu até ficar longo demais para a pergunta mais frequente —
 * "filtrei por 'em aberto', o que é que está em aberto?" —, porque entre o
 * filtro e a lista havia os cartões, dois gráficos e mais dois gráficos.
 * Rolar até lá toda vez é o tipo de atrito que faz a pessoa parar de usar.
 *
 * Um segundo controle, logo abaixo do primeiro e com a mesma cara, resolve
 * sem tirar nada de ninguém: quem quer a leitura completa continua com ela em
 * "Tudo", e quem quer a lista escolhe "Lançamentos" uma vez e pronto.
 *
 * A escolha fica guardada neste aparelho, como o tema. Ela é preferência de
 * quem está olhando, não da carteira: entrar no `FinanceData` a faria viajar
 * para o Supabase e para dentro dos backups, e mudaria a tela do outro.
 *
 * **Por que isto saiu de dentro do `Dashboard`.** O tour assistido precisa
 * pôr o painel em "Tudo" antes de apontar para um cartão de número: com a
 * vista em "Gráficos", quatro passos seguidos apontavam para elementos que
 * não existiam na tela, e o tour — que não quebra quando não acha o alvo —
 * mostrava quatro balões soltos no meio do nada. Era invisível para quem
 * programou e desconcertante para quem estava aprendendo.
 *
 * Com a escolha num lugar só, com assinantes, quem está de fora pode mudá-la
 * e a tela acompanha na hora. Sem isso a alternativa seria o tour escrever no
 * `localStorage` e torcer para o painel reler, o que ele não faz.
 */

export type VistaDoPainel = 'tudo' | 'numeros' | 'graficos' | 'lancamentos';

export const VISTAS: { valor: VistaDoPainel; rotulo: string; explicacao: string }[] = [
  { valor: 'tudo', rotulo: 'Tudo', explicacao: 'A leitura completa do período, como sempre foi.' },
  { valor: 'numeros', rotulo: 'Números', explicacao: 'Só os cartões de saldo, entradas, saídas e contas.' },
  { valor: 'graficos', rotulo: 'Gráficos', explicacao: 'Só o percurso do saldo, as categorias e os meses.' },
  { valor: 'lancamentos', rotulo: 'Lançamentos', explicacao: 'A lista do período, logo abaixo do filtro.' },
];

const CHAVE = 'financeiro-pessoal:vista-do-painel';

export function ehVista(valor: unknown): valor is VistaDoPainel {
  return VISTAS.some((v) => v.valor === valor);
}

export function lerVista(): VistaDoPainel {
  try {
    const guardada = window.localStorage.getItem(CHAVE);
    return ehVista(guardada) ? guardada : 'tudo';
  } catch {
    // Janela anônima ou armazenamento bloqueado: a leitura completa, que é o
    // que a pessoa veria se nunca tivesse escolhido nada.
    return 'tudo';
  }
}

const assinantes = new Set<(vista: VistaDoPainel) => void>();

/**
 * A vista que o tour impôs enquanto corre, ou `null` quando ninguém impôs
 * nada.
 *
 * Por que ela mora no módulo e não num aviso disparado na hora: ao ir para
 * Lançamentos e voltar, o painel DESMONTA e MONTA de novo, e ao montar lê a
 * escolha guardada. Um aviso enviado antes dessa montagem não chega a
 * ninguém — foi o que aconteceu: a reserva e o orçamento passaram a aparecer,
 * mas "Saldo por conta", que vem depois de uma ida a Lançamentos, continuava
 * sumido. Guardada aqui, a imposição sobrevive à remontagem.
 */
let imposta: VistaDoPainel | null = null;

/** O que deve estar na tela agora: o que o tour impôs, senão a escolha dela. */
export function vistaNaTela(): VistaDoPainel {
  return imposta ?? lerVista();
}

function avisar(): void {
  const vista = vistaNaTela();
  for (const ouvinte of assinantes) ouvinte(vista);
}

/** Avisa quem está na tela quando a vista muda — inclusive de fora dela. */
export function assinarVista(ouvinte: (vista: VistaDoPainel) => void): () => void {
  assinantes.add(ouvinte);
  return () => { assinantes.delete(ouvinte); };
}

/**
 * A escolha da pessoa: grava e passa a valer.
 *
 * Cancela qualquer imposição. Se ela trocar a vista com o tour aberto, quem
 * manda é ela — o tour está explicando a tela dela, não o contrário.
 */
export function guardarVista(vista: VistaDoPainel): void {
  imposta = null;
  try {
    window.localStorage.setItem(CHAVE, vista);
  } catch {
    // Sem poder lembrar, o painel abre completo da próxima vez. Não é motivo
    // para impedir a troca agora.
  }
  avisar();
}

/**
 * O tour impõe uma vista para ter o que apontar, SEM gravar.
 *
 * A vista que a pessoa escolheu é dela e tem de estar lá quando o tour sair
 * — ver `soltarVista`.
 */
export function imporVista(vista: VistaDoPainel): void {
  if (imposta === vista) return;
  imposta = vista;
  avisar();
}

/** Devolve a tela à escolha dela. Chamado quando o tour fecha. */
export function soltarVista(): void {
  if (imposta === null) return;
  imposta = null;
  avisar();
}
