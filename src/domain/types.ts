/**
 * Modelo de dados do controle financeiro.
 *
 * Todo valor monetário é armazenado em centavos (inteiro) para evitar os
 * erros de arredondamento de ponto flutuante. Toda data é uma string
 * `YYYY-MM-DD` no fuso local do usuário — nunca um `Date`, que carrega
 * fuso horário e quebra a comparação entre dias.
 */

export type AccountKind = 'checking' | 'savings' | 'cash' | 'credit_card' | 'investment';

/**
 * Cor guardada como nome de posição na paleta, não como hex: o tema escuro
 * usa outro passo da mesma família, e o dado não precisa saber disso.
 */
export type SeriesColor =
  | 'blue' | 'orange' | 'aqua' | 'yellow'
  | 'magenta' | 'green' | 'violet' | 'red';

export const SERIES_COLORS: SeriesColor[] = [
  'blue', 'orange', 'aqua', 'yellow', 'magenta', 'green', 'violet', 'red',
];

export interface Account {
  id: string;
  name: string;
  kind: AccountKind;
  /** Saldo do dia em que a conta passou a ser controlada aqui. */
  openingBalance: number;
  /**
   * O banco a que ela pertence, quando faz sentido agrupar: "Nubank" reúne a
   * conta corrente e o cartão numa linha só, sem misturar os dois saldos —
   * o dinheiro que está na conta e a fatura que se deve são coisas
   * diferentes, e somá-las daria um número que não existe.
   */
  institution?: string | null;
  color: SeriesColor;
  /** Cartão de crédito: dia do fechamento da fatura. */
  closingDay?: number | null;
  /** Cartão de crédito: dia do vencimento da fatura. */
  dueDay?: number | null;
  /**
   * Esta conta faz parte da reserva de emergência?
   *
   * Ausente quer dizer "o padrão da natureza da conta": corrente, poupança e
   * dinheiro entram; investimento e cartão, não. A marcação existe porque o
   * padrão erra no caso mais comum de quem já se organizou — a reserva
   * guardada num Tesouro Selic ou num CDB de liquidez diária, que é conta de
   * investimento e deveria contar. Ver `reserva.ts`.
   */
  reserva?: boolean;
  archived?: boolean;
  /** Quando mudou pela última vez — é o que decide quem vence ao sincronizar. */
  updatedAt: string;
}

export type CategoryKind = 'income' | 'expense';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: SeriesColor;
  emoji: string;
  archived?: boolean;
  updatedAt: string;
}

/** Entrada, saída ou movimentação entre contas próprias. */
export type EntryKind = 'income' | 'expense' | 'transfer';

/** `pending` = previsto/a pagar; `settled` = já saiu ou entrou de fato. */
export type EntryStatus = 'pending' | 'settled';

export interface Entry {
  id: string;
  date: string;
  description: string;
  /** Sempre positivo; o sinal vem de `kind`. */
  amount: number;
  kind: EntryKind;
  accountId: string;
  /** Conta de destino, apenas quando `kind === 'transfer'`. */
  toAccountId?: string | null;
  categoryId?: string | null;
  status: EntryStatus;
  notes?: string;

  /** Regra recorrente que originou este lançamento, se houver. */
  recurringId?: string | null;
  /** Data da ocorrência projetada que este lançamento materializa. */
  occurrenceDate?: string | null;

  /** Compra parcelada que originou este lançamento, se houver. */
  purchaseId?: string | null;
  installmentNumber?: number | null;
  installmentTotal?: number | null;

  /**
   * Quantos meses este gasto cobre, no regime de competência. Ausente ou 1
   * quer dizer "o mês da compra", que é o caso de quase tudo.
   *
   * É o que faz o seguro anual de R$ 1.420 valer R$ 118,33 por mês na visão
   * de competência, em vez de um desastre em dezembro e onze meses de
   * santidade — ver `domain/competencia.ts`.
   *
   * **Opcional de propósito, e para sempre.** Carteira que já existe não tem
   * o campo e continua lida como sempre foi; o aparelho que ainda não
   * atualizou ignora um campo que não conhece, em vez de recusar o
   * lançamento. Nenhuma migração.
   *
   * Não muda NADA no regime de caixa: o dinheiro sai quando sai.
   */
  competenciaMeses?: number | null;

  createdAt: string;
  updatedAt: string;
}

export type Frequency = 'weekly' | 'monthly' | 'yearly';

/**
 * Conta recorrente: salário, aluguel, assinatura, mensalidade.
 *
 * A regra é a fonte da verdade — as ocorrências futuras são projetadas a
 * partir dela, não gravadas. Uma ocorrência só vira `Entry` quando o
 * usuário a edita ou confirma, e some da projeção via `skippedDates`.
 */
export interface RecurringRule {
  id: string;
  description: string;
  amount: number;
  kind: EntryKind;
  accountId: string;
  toAccountId?: string | null;
  categoryId?: string | null;
  frequency: Frequency;
  /** A cada N períodos: 1 = todo mês, 2 = a cada dois meses. */
  interval: number;
  startDate: string;
  endDate?: string | null;
  maxOccurrences?: number | null;
  active: boolean;
  /** Datas de ocorrências que o usuário apagou individualmente. */
  skippedDates: string[];
  /**
   * Quantos meses cada ocorrência cobre, no regime de competência. Ausente
   * ou 1 é o caso normal.
   *
   * Vive aqui além de em `Entry` porque o caso que mais importa É uma regra:
   * o seguro anual, o IPVA, a anuidade do cartão. As ocorrências projetadas
   * herdam o valor da regra, e uma ocorrência materializada e editada pode
   * ter o seu próprio.
   */
  competenciaMeses?: number | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Compra parcelada.
 *
 * Ao contrário da recorrente, o total é finito e conhecido, então as
 * parcelas são gravadas como `Entry` reais no momento do cadastro — o que
 * permite editar uma parcela isolada sem inventar um modelo de exceções.
 */
export interface InstallmentPurchase {
  id: string;
  description: string;
  totalAmount: number;
  installments: number;
  firstDate: string;
  accountId: string;
  categoryId?: string | null;
  createdAt: string;
  updatedAt: string;
}

/** As coleções que sincronizam, cada uma com registros de mesmo formato. */
export type TableName = 'accounts' | 'categories' | 'entries' | 'recurring' | 'purchases';

export const TABLE_NAMES: TableName[] = ['accounts', 'categories', 'entries', 'recurring', 'purchases'];

/**
 * Marca de exclusão.
 *
 * Sem ela, apagar no celular não teria como ser comunicado: o outro aparelho
 * veria apenas um registro "que existe aqui e não lá" e o ressuscitaria na
 * próxima sincronização.
 *
 * Ficam numa lista à parte, e não como um `deletedAt` dentro de cada registro,
 * porque o app lê essas coleções em dezenas de lugares — bastaria um esquecer
 * de filtrar para um lançamento apagado voltar a somar num total.
 */
export interface Tombstone {
  table: TableName;
  id: string;
  deletedAt: string;
}

export interface FinanceData {
  version: number;
  accounts: Account[];
  categories: Category[];
  entries: Entry[];
  recurring: RecurringRule[];
  purchases: InstallmentPurchase[];
  tombstones: Tombstone[];
}

/** Qualquer registro sincronizável: identidade e data da última mudança. */
export interface SyncableRecord {
  id: string;
  updatedAt: string;
}

/** Ocorrência ainda não materializada, exibida junto dos lançamentos reais. */
export interface ProjectedEntry extends Omit<Entry, 'createdAt' | 'updatedAt'> {
  /** Distingue a projeção de um lançamento gravado. */
  projected: true;
}

/**
 * O que a tela mostra: o lançamento gravado ou a ocorrência prevista, mais a
 * data em que o dinheiro sai de fato.
 */
export type DisplayEntry = ((Entry & { projected?: false }) | ProjectedEntry) & {
  /**
   * Quando o dinheiro sai, quando isso difere da data da compra — só no
   * crédito, onde a compra entra numa fatura que vence depois. Ausente
   * significa "sai no próprio dia"; use `quandoSai` de `domain/faturas.ts`
   * em vez de ler este campo direto.
   */
  caixa?: string;
  /**
   * Fica de fora das contas de fluxo de caixa — o rendimento que ficou dentro
   * do investimento, a taxa que saiu de lá. O porquê está em
   * `domain/investimentos.ts`; use `contaNoFluxo` em vez de ler direto.
   */
  foraDoCaixa?: boolean;
  /**
   * Qual fatia do rateio esta linha é, na visão de competência: a 1ª de 12
   * do seguro anual. Ausente na visão de caixa e em tudo que não é rateado.
   *
   * O `amount` da linha já vem repartido quando isto está presente — a tela
   * não divide nada, só mostra de qual fatia se trata, do mesmo jeito que
   * mostra "2/10" numa parcelada.
   */
  competenciaParte?: { parte: number; de: number };
};
