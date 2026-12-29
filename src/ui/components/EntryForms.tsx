/**
 * Formulários de lançamento.
 *
 * Os três jeitos de registrar dinheiro — avulso, parcelado e recorrente —
 * ficam atrás do mesmo botão "Novo lançamento", porque para quem usa a
 * diferença é só "isso se repete?" e não três funções distintas do app.
 */

import { useMemo, useRef, useState, type FormEvent } from 'react';

import { MAXIMO_DE_MESES } from '../../domain/competencia.ts';
import { addMonths, formatDate, isValidISO, today } from '../../domain/date.ts';
import { aproximarNome } from '../../domain/aproximacao.ts';
import { interpretarFala, type FalaEntendida } from '../../domain/fala.ts';
import { faturaDaCompra } from '../../domain/faturas.ts';
import { indexarNomes, lembrar, type Lembranca } from '../../domain/memoria.ts';
import { formatMoney, splitInstallments } from '../../domain/money.ts';
import { describeFrequency } from '../../domain/recurrence.ts';
import {
  procurarComprasSemelhantes,
  procurarRegrasSemelhantes,
  procurarSemelhantes,
  type Semelhante,
} from '../../domain/similar.ts';
import type {
  Category,
  DisplayEntry,
  EntryKind,
  Frequency,
  InstallmentPurchase,
  RecurringRule,
} from '../../domain/types.ts';
import { useLookups } from '../../state/selectors.ts';
import { useFinance, type EntryDraft, type RecurringDraft } from '../../state/store.tsx';
import { usarDitado } from '../usarDitado.ts';
import { ConfirmDialog, Dialog, Field, MoneyInput, Segmented } from './primitives.tsx';

/** O `<datalist>` dos nomes já usados, compartilhado pelos campos de descrição. */
const LISTA_DE_NOMES = 'nomes-ja-lancados';

const KIND_OPTIONS: { value: EntryKind; label: string }[] = [
  { value: 'expense', label: 'Saída' },
  { value: 'income', label: 'Entrada' },
  { value: 'transfer', label: 'Transferência' },
];

const KIND_TONE: Partial<Record<EntryKind, string>> = { income: 'income', expense: 'expense' };

function CategorySelect({
  id,
  value,
  kind,
  categories,
  onChange,
}: {
  id: string;
  value: string | null;
  kind: EntryKind;
  categories: Category[];
  onChange: (id: string | null) => void;
}) {
  const options = categories.filter((c) => !c.archived && c.kind === (kind === 'income' ? 'income' : 'expense'));
  return (
    <select id={id} className="input select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Sem categoria</option>
      {options.map((category) => (
        <option key={category.id} value={category.id}>
          {category.emoji} {category.name}
        </option>
      ))}
    </select>
  );
}

function AccountSelect({
  id,
  value,
  onChange,
  exclude,
}: {
  id: string;
  value: string;
  onChange: (id: string) => void;
  exclude?: string;
}) {
  const { accounts } = useLookups();
  return (
    <select id={id} className="input select" value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts
        .filter((account) => !account.archived && account.id !== exclude)
        .map((account) => (
          <option key={account.id} value={account.id}>
            {account.name}
          </option>
        ))}
    </select>
  );
}

/**
 * A lista de nomes já usados, para o campo de descrição sugerir.
 *
 * O `<datalist>` é do próprio navegador: no celular ele vira a lista de
 * sugestões do teclado, e no computador abre ao digitar — nada de componente
 * novo para manter.
 *
 * Fica **fora** dos formulários, e não dentro de um deles. Morava dentro do
 * avulso, e por isso as abas de parcelado e recorrente apontavam para uma
 * lista que não existia naquele momento: o campo tinha `list=`, o navegador
 * não achava o elemento, e nenhuma sugestão aparecia. Uma só, no diálogo,
 * serve às três.
 */
function ListaDeNomes() {
  const { data } = useFinance();
  const nomes = useMemo(() => indexarNomes(data.entries).nomes, [data.entries]);
  return (
    <datalist id={LISTA_DE_NOMES}>
      {nomes.map((nome) => (
        <option key={nome.chave} value={nome.nome} />
      ))}
    </datalist>
  );
}

/**
 * A categoria que este nome costuma ter — para parcelado e recorrente.
 *
 * O avulso faz mais que isto (ver `NewEntryDialog`): traz também o tipo e, se
 * o valor nunca mudou, o valor. Aqui fica só a categoria, de propósito. Numa
 * compra parcelada o campo de valor ora é o total ora é a parcela, e um
 * número certo no campo errado é pior que campo nenhum.
 */
function useCategoriaLembrada(): (descricao: string) => string | null {
  const { data } = useFinance();
  const indice = useMemo(() => indexarNomes(data.entries), [data.entries]);
  const permitidas = useMemo(
    () => new Set(data.categories.filter((c) => !c.archived).map((c) => c.id)),
    [data.categories],
  );
  return (descricao: string) => lembrar(indice, descricao, { categorias: permitidas })?.categoryId ?? null;
}

/* ------------------------------------------------------------------ avulso */

interface SingleState {
  kind: EntryKind;
  amount: number | null;
  description: string;
  date: string;
  accountId: string;
  toAccountId: string;
  categoryId: string | null;
  settled: boolean;
  notes: string;
  /** Quantos meses o gasto cobre. 1 é o caso normal; 12, o seguro anual. */
  competenciaMeses: number;
}

function useSingleState(initial: Partial<SingleState>): [SingleState, (patch: Partial<SingleState>) => void] {
  const { accounts } = useLookups();
  const [state, setState] = useState<SingleState>(() => ({
    kind: 'expense',
    amount: null,
    description: '',
    date: today(),
    accountId: accounts[0]?.id ?? '',
    toAccountId: accounts[1]?.id ?? '',
    categoryId: null,
    // Nasce como "a pagar". O app não decide sozinho que algo já foi pago —
    // quem diz é quem pagou, marcando a caixa (aqui, ou no ✓ da lista).
    settled: false,
    notes: '',
    competenciaMeses: 1,
    ...initial,
  }));
  return [state, (patch) => setState((current) => ({ ...current, ...patch }))];
}

function singleErrors(state: SingleState): Partial<Record<keyof SingleState, string>> {
  const errors: Partial<Record<keyof SingleState, string>> = {};
  if (!state.amount || state.amount <= 0) errors.amount = 'Informe um valor maior que zero.';
  if (!state.description.trim()) errors.description = 'Dê um nome ao lançamento.';
  if (!isValidISO(state.date)) errors.date = 'Data inválida.';
  if (!state.accountId) errors.accountId = 'Escolha uma conta.';
  if (state.kind === 'transfer' && !state.toAccountId) errors.toAccountId = 'Escolha a conta de destino.';
  if (state.kind === 'transfer' && state.toAccountId === state.accountId) {
    errors.toAccountId = 'A conta de destino precisa ser diferente.';
  }
  return errors;
}

function toDraft(state: SingleState): EntryDraft {
  return {
    date: state.date,
    description: state.description.trim(),
    amount: state.amount ?? 0,
    kind: state.kind,
    accountId: state.accountId,
    toAccountId: state.kind === 'transfer' ? state.toAccountId : null,
    categoryId: state.kind === 'transfer' ? null : state.categoryId,
    status: state.settled ? 'settled' : 'pending',
    notes: state.notes.trim() || undefined,
    recurringId: null,
    occurrenceDate: null,
    purchaseId: null,
    installmentNumber: null,
    installmentTotal: null,
    // Só grava o campo quando ele diz alguma coisa. Um `1` em todo lançamento
    // engorda o backup e a sincronização para repetir o padrão.
    competenciaMeses: state.competenciaMeses > 1 ? state.competenciaMeses : null,
  };
}

function SingleFields({
  state,
  set,
  errors,
  lockKind,
  aoMudarDescricao,
  lembranca,
  ouvidoAntes,
}: {
  state: SingleState;
  set: (patch: Partial<SingleState>) => void;
  errors: Partial<Record<keyof SingleState, string>>;
  lockKind?: boolean;
  /** Quando dado, é quem trata a descrição — é por ele que entra a memória. */
  aoMudarDescricao?: (valor: string) => void;
  /** O que foi lembrado deste nome, só para dizer de onde veio o preenchido. */
  lembranca?: Lembranca | null;
  /** O que o reconhecedor tinha ouvido, quando o app trocou por um nome já usado. */
  ouvidoAntes?: string;
}) {
  const { categories } = useLookups();

  return (
    <>
      {!lockKind && (
        <Segmented
          options={KIND_OPTIONS}
          value={state.kind}
          tone={KIND_TONE}
          onChange={(kind) => set({ kind, categoryId: null })}
        />
      )}

      <div className="grid cols-2 keep">
        <Field label="Valor" error={errors.amount}>
          {(id) => (
            <MoneyInput
              id={id}
              autoFocus
              value={state.amount}
              invalid={Boolean(errors.amount)}
              onChange={(amount) => set({ amount })}
            />
          )}
        </Field>
        <Field label="Data" error={errors.date}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="input"
              value={state.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          )}
        </Field>
      </div>

      <Field
        label="Descrição"
        error={errors.description}
        hint={dicaDoCampo(lembranca, ouvidoAntes)}
      >
        {(id) => (
          <input
            id={id}
            className="input"
            list={LISTA_DE_NOMES}
            autoComplete="off"
            placeholder="Supermercado, salário, aluguel…"
            value={state.description}
            aria-invalid={Boolean(errors.description) || undefined}
            onChange={(e) => (aoMudarDescricao ?? ((valor: string) => set({ description: valor })))(e.target.value)}
          />
        )}
      </Field>

      <div className="grid cols-2">
        <Field label={state.kind === 'transfer' ? 'De' : 'Conta'} error={errors.accountId}>
          {(id) => <AccountSelect id={id} value={state.accountId} onChange={(accountId) => set({ accountId })} />}
        </Field>
        {state.kind === 'transfer' ? (
          <Field label="Para" error={errors.toAccountId}>
            {(id) => (
              <AccountSelect
                id={id}
                value={state.toAccountId}
                exclude={state.accountId}
                onChange={(toAccountId) => set({ toAccountId })}
              />
            )}
          </Field>
        ) : (
          <Field label="Categoria">
            {(id) => (
              <CategorySelect
                id={id}
                value={state.categoryId}
                kind={state.kind}
                categories={categories}
                onChange={(categoryId) => set({ categoryId })}
              />
            )}
          </Field>
        )}
      </div>

      {state.kind === 'expense' && <AvisoDeFatura contaId={state.accountId} data={state.date} />}

      <Field label="Observação">
        {(id) => (
          <textarea
            id={id}
            className="input"
            rows={2}
            placeholder="Opcional"
            value={state.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        )}
      </Field>

      {/*
        * O rateio. Fica depois da observação e antes do "já paguei" porque é
        * raro — quase todo gasto cobre o mês em que foi feito — e porque não
        * muda NADA no dinheiro: é só a lente de competência que o usa.
        */}
      {state.kind !== 'transfer' && (
        <Field label="Este gasto cobre quantos meses?">
          {(id) => (
            <>
              <div className="row wrap gap-sm">
                <div className="segmented">
                {[1, 3, 6, 12].map((meses) => (
                  <button
                    key={meses}
                    type="button"
                    aria-pressed={state.competenciaMeses === meses}
                    onClick={() => set({ competenciaMeses: meses })}
                  >
                    {meses === 1 ? 'Só este mês' : `${meses} meses`}
                  </button>
                ))}
                </div>
                <input
                  id={id}
                  className="input compacto"
                  type="number"
                  min={1}
                  max={MAXIMO_DE_MESES}
                  inputMode="numeric"
                  aria-label="Outro número de meses"
                  value={state.competenciaMeses}
                  onChange={(e) => set({ competenciaMeses: Math.max(1, Number(e.target.value) || 1) })}
                />
              </div>
              <span className="hint">
                {state.competenciaMeses > 1
                  ? `O dinheiro sai de uma vez, mas o custo se divide por ${state.competenciaMeses} meses na visão "a que mês pertence". Não muda o saldo nem a data do pagamento.`
                  : 'O normal. Mude só em gasto que cobre um período — seguro anual, IPVA, matrícula, anuidade.'}
              </span>
            </>
          )}
        </Field>
      )}

      <label className="switch">
        <input type="checkbox" checked={state.settled} onChange={(e) => set({ settled: e.target.checked })} />
        <span>
          Já paguei
          <span className="hint" style={{ display: 'block' }}>
            Deixe desmarcado se ainda vai pagar — o lançamento fica como previsto e você confirma no ✓ da lista.
          </span>
        </span>
      </label>
    </>
  );
}

/**
 * "De onde veio isto que já está preenchido."
 *
 * Preencher sem dizer por que seria pior que não preencher: a pessoa veria uma
 * categoria que ela não escolheu e não saberia se foi ela que errou. A frase
 * cita o dia do lançamento que serviu de molde, que é o que permite conferir,
 * e **nomeia o que foi preenchido** — senão quem lê fica procurando o que
 * mudou na tela.
 */
function dicaDaMemoria(lembranca: Lembranca): string {
  const quando = `↺ Como em ${formatDate(lembranca.ultima)}`;
  return lembranca.valorEstavel
    ? `${quando} — categoria e valor (${formatMoney(lembranca.amount)}) preenchidos; confira.`
    : `${quando} — categoria preenchida; confira.`;
}

/**
 * A linha abaixo do campo de descrição.
 *
 * Quando o app trocou o que foi ouvido por um nome que já existe, isso vem
 * primeiro e **com o que foi ouvido entre aspas**: trocar em silêncio faria a
 * pessoa achar que o reconhecimento acertou de primeira, e no dia em que ele
 * errar o nome ela não teria como desconfiar.
 */
function dicaDoCampo(lembranca: Lembranca | null | undefined, ouvidoAntes: string | undefined): string | undefined {
  const partes: string[] = [];
  if (ouvidoAntes) partes.push(`🔎 Ouvi "${ouvidoAntes}" e usei o nome que você já tem.`);
  if (lembranca) partes.push(dicaDaMemoria(lembranca));
  return partes.length > 0 ? partes.join(' ') : undefined;
}

/* -------------------------------------------------------------- parcelado */

/**
 * O aviso de "isto parece já estar lançado".
 *
 * Aparece no lugar do formulário, e não como um alerta em cima dele, porque a
 * decisão é uma só: ou já existe e a pessoa volta, ou não existe e ela grava.
 * O botão de gravar é o secundário de propósito — o caminho fácil deve ser o
 * de conferir.
 */
function AvisoDeRepetido({
  linhas,
  oQue,
  onGravar,
  onVoltar,
}: {
  linhas: { chave: string; texto: string; detalhe?: string }[];
  oQue: string;
  onGravar: () => void;
  onVoltar: () => void;
}) {
  return (
    <Dialog
      title="Isto já não está lançado?"
      onClose={onVoltar}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onGravar}>
            Lançar mesmo assim
          </button>
          <span className="spacer" />
          <button type="button" className="btn primary" onClick={onVoltar}>
            Voltar e conferir
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        {linhas.length === 1
          ? `Já existe ${oQue} com o mesmo valor e a mesma descrição:`
          : `Já existem ${linhas.length} ${oQue}s com o mesmo valor e a mesma descrição:`}
      </p>
      <ul className="lista-repetidos">
        {linhas.map((linha) => (
          <li key={linha.chave}>
            {linha.texto}
            {linha.detalhe && (
              <>
                {' '}
                <span className="dim">· {linha.detalhe}</span>
              </>
            )}
          </li>
        ))}
      </ul>
      <p className="hint">
        Se for outra compra que por acaso deu o mesmo valor, pode lançar — mudar a descrição ajuda a diferenciar
        depois.
      </p>
    </Dialog>
  );
}

/** As linhas do aviso, a partir dos lançamentos encontrados. */
function linhasDeSemelhantes(achados: readonly Semelhante[]) {
  return achados.map(({ entry, motivo }) => ({
    chave: entry.id,
    texto: `${formatDate(entry.date)} · ${entry.description} · ${formatMoney(entry.amount)}`,
    detalhe: motivo === 'igual' ? 'mesmo dia' : 'poucos dias de diferença',
  }));
}

function InstallmentForm({ onDone }: { onDone: () => void }) {
  const { data, api } = useFinance();
  const { accounts, categories } = useLookups();
  const [description, setDescription] = useState('');
  const [valor, setValor] = useState<number | null>(null);
  // "O valor que você digitou é o total da compra ou o de UMA parcela?"
  // Quem está pondo em dia uma compra antiga tem na mão o valor da parcela,
  // que é o que aparece na fatura; quem acabou de comprar tem o total.
  const [tipoDoValor, setTipoDoValor] = useState<'total' | 'parcela'>('total');
  const [count, setCount] = useState(2);
  // Lançar só um pedaço: das 12 parcelas, começar na 6 e gravar 7.
  const [primeira, setPrimeira] = useState(1);
  const [firstDate, setFirstDate] = useState(today());
  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.kind === 'credit_card' && !a.archived)?.id ?? accounts[0]?.id ?? '',
  );
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [repetidas, setRepetidas] = useState<InstallmentPurchase[] | null>(null);
  const categoriaLembrada = useCategoriaLembrada();
  // O que a pessoa escolheu com a própria mão não é sobrescrito pelo nome.
  const mexeuNaCategoria = useRef(false);

  // O total da compra INTEIRA, que é o que o domínio recebe. Digitando o valor
  // da parcela, ele é esse valor vezes o TOTAL de parcelas — e não vezes as
  // que serão lançadas: a compra é de 12 mesmo que só 7 entrem agora.
  const total = valor === null ? null : tipoDoValor === 'total' ? valor : valor * count;
  const quantas = Math.max(0, count - primeira + 1);

  const errors = {
    total: !total || total <= 0
      ? tipoDoValor === 'total' ? 'Informe o valor total da compra.' : 'Informe o valor da parcela.'
      : undefined,
    description: description.trim() ? undefined : 'Dê um nome à compra.',
    count: count >= 1 && count <= 120 ? undefined : 'Entre 1 e 120 parcelas.',
    primeira: primeira >= 1 && primeira <= count
      ? undefined
      : `Entre 1 e ${count} — é a partir de qual parcela lançar.`,
    firstDate: isValidISO(firstDate) ? undefined : 'Data inválida.',
  };
  const valid = Object.values(errors).every((error) => !error);

  const preview = useMemo(() => {
    // A data precisa estar completa antes de qualquer conta com ela: apagar o
    // campo deixa a string vazia, e as funções de data recusam isso com uma
    // exceção. Lançada aqui, no meio do desenho da tela, ela derrubava a
    // árvore inteira do React e o app sumia — bastava apagar a data.
    if (!total || total <= 0 || count < 1 || quantas < 1 || !isValidISO(firstDate)) return null;
    // Divide a compra inteira e recorta o pedaço que vai ser lançado — a mesma
    // conta de `buildPurchase`, para o resumo não prometer um valor e o app
    // gravar outro.
    const parts = splitInstallments(total, count).slice(primeira - 1, primeira - 1 + quantas);
    const first = parts[0]!;
    const rest = parts.at(-1)!;
    return {
      first,
      rest,
      uneven: first !== rest,
      lastDate: addMonths(firstDate, quantas - 1),
    };
  }, [total, count, firstDate, quantas, primeira]);

  function gravar() {
    api.addPurchase({
      description: description.trim(),
      totalAmount: total!,
      installments: count,
      primeiraParcela: primeira,
      quantasLancar: quantas,
      firstDate,
      accountId,
      categoryId,
    });
    onDone();
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!valid) return;
    const parecidas = procurarComprasSemelhantes(data.purchases, {
      description: description.trim(),
      totalAmount: total!,
      installments: count,
      firstDate,
    });
    if (parecidas.length > 0) {
      setRepetidas(parecidas);
      return;
    }
    gravar();
  }

  const show = (key: keyof typeof errors) => (submitted ? errors[key] : undefined);

  if (repetidas) {
    return (
      <AvisoDeRepetido
        oQue="compra parcelada"
        linhas={repetidas.map((compra) => ({
          chave: compra.id,
          texto: `${formatDate(compra.firstDate)} · ${compra.description} · ${compra.installments}× ${formatMoney(
            Math.round(compra.totalAmount / compra.installments),
          )}`,
          detalhe: `total ${formatMoney(compra.totalAmount)}`,
        }))}
        onGravar={gravar}
        onVoltar={() => setRepetidas(null)}
      />
    );
  }

  return (
    <form onSubmit={submit} id="entry-form" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <Field label="O que você comprou" error={show('description')}>
          {(id) => (
            <input
              id={id}
              className="input"
              autoFocus
              list={LISTA_DE_NOMES}
              autoComplete="off"
              placeholder="Notebook, geladeira, passagem…"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                // A categoria que este nome costuma ter, sem tocar no valor:
                // aqui ele ora é o total, ora é a parcela.
                if (!mexeuNaCategoria.current) {
                  const lembrada = categoriaLembrada(e.target.value);
                  if (lembrada) setCategoryId(lembrada);
                }
              }}
            />
          )}
        </Field>

        {/* Total ou parcela: quem acabou de comprar tem o total na mão; quem
            está pondo em dia uma compra antiga tem o valor da parcela, que é o
            que a fatura mostra. Antes só dava para digitar o total, e o resto
            era conta de cabeça. */}
        <div className="segmented duas-linhas" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button type="button" aria-pressed={tipoDoValor === 'total'} onClick={() => setTipoDoValor('total')}>
            Sei o valor total
          </button>
          <button type="button" aria-pressed={tipoDoValor === 'parcela'} onClick={() => setTipoDoValor('parcela')}>
            Sei o valor da parcela
          </button>
        </div>

        <div className="grid cols-2 keep">
          <Field
            label={tipoDoValor === 'total' ? 'Valor total' : 'Valor da parcela'}
            error={show('total')}
          >
            {(id) => <MoneyInput id={id} value={valor} onChange={setValor} invalid={Boolean(show('total'))} />}
          </Field>
          <Field label="Parcelas da compra" hint="As 12 de &quot;6/12&quot;" error={show('count')}>
            {(id) => (
              <input
                id={id}
                type="number"
                min={1}
                max={120}
                className="input"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
              />
            )}
          </Field>
        </div>

        {/* Lançar só um pedaço. Fica depois do total de parcelas porque depende
            dele: "a partir da 6" só quer dizer alguma coisa sabendo que são 12. */}
        <Field
          label="Lançar a partir da parcela"
          hint={
            primeira > 1
              ? `Grava ${quantas} ${quantas === 1 ? 'parcela' : 'parcelas'}: da ${primeira}/${count} à ${count}/${count}. As anteriores ficam de fora.`
              : 'Deixe em 1 para lançar a compra inteira. Mude se parte dela já foi paga fora do app.'
          }
          error={show('primeira')}
        >
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={count}
              className="input"
              value={primeira}
              onChange={(e) => setPrimeira(Number(e.target.value))}
            />
          )}
        </Field>

        <div className="grid cols-2">
          <Field
            label={primeira > 1 ? `Data da parcela ${primeira}/${count}` : 'Primeira parcela'}
            error={show('firstDate')}
          >
            {(id) => (
              <input
                id={id}
                type="date"
                className="input"
                value={firstDate}
                onChange={(e) => setFirstDate(e.target.value)}
              />
            )}
          </Field>
          <Field label="Conta / cartão">
            {(id) => <AccountSelect id={id} value={accountId} onChange={setAccountId} />}
          </Field>
        </div>

        <AvisoDeFatura contaId={accountId} data={firstDate} />

        <Field label="Categoria">
          {(id) => (
            <CategorySelect
              id={id}
              value={categoryId}
              kind="expense"
              categories={categories}
              onChange={(escolhida) => {
                mexeuNaCategoria.current = true;
                setCategoryId(escolhida);
              }}
            />
          )}
        </Field>

        {preview && (
          <div className="banner">
            <span className="emoji" aria-hidden="true">
              🧾
            </span>
            <span>
              <strong>
                {primeira > 1
                  ? `${quantas}× de ${formatMoney(preview.rest)}, da ${primeira}/${count} à ${count}/${count}`
                  : `${count}× de ${formatMoney(preview.rest)}`}
              </strong>
              {preview.uneven && <> — a primeira sai {formatMoney(preview.first)} para fechar o total exato</>}
              <br />
              <span className="dim">
                De {formatDate(firstDate)} a {formatDate(preview.lastDate)}.{' '}
                {tipoDoValor === 'parcela' && <>Total da compra: {formatMoney(total!)}. </>}
                {/* Dizia "as já vencidas entram como pagas", e é o contrário:
                    toda parcela nasce prevista, de propósito — o porquê está
                    em `buildPurchase`. O texto mentia desde aquela correção. */}
                Todas entram como previstas; você confirma o que já pagou.
              </span>
            </span>
          </div>
        )}
    </form>
  );
}

/* ------------------------------------------------------------- recorrente */

const FREQUENCY_OPTIONS: { value: Frequency; label: string }[] = [
  { value: 'weekly', label: 'Semanal' },
  { value: 'monthly', label: 'Mensal' },
  { value: 'yearly', label: 'Anual' },
];

type EndMode = 'never' | 'date' | 'count';

interface RecurringFormValue {
  kind: EntryKind;
  amount: number | null;
  description: string;
  accountId: string;
  toAccountId: string;
  categoryId: string | null;
  frequency: Frequency;
  interval: number;
  startDate: string;
  endMode: EndMode;
  endDate: string;
  maxOccurrences: number;
  active: boolean;
}

function ruleToValue(rule: RecurringRule): RecurringFormValue {
  return {
    kind: rule.kind,
    amount: rule.amount,
    description: rule.description,
    accountId: rule.accountId,
    toAccountId: rule.toAccountId ?? '',
    categoryId: rule.categoryId ?? null,
    frequency: rule.frequency,
    interval: rule.interval,
    startDate: rule.startDate,
    endMode: rule.endDate ? 'date' : rule.maxOccurrences ? 'count' : 'never',
    endDate: rule.endDate ?? addMonths(rule.startDate, 12),
    maxOccurrences: rule.maxOccurrences ?? 12,
    active: rule.active,
  };
}

function valueToDraft(value: RecurringFormValue): RecurringDraft {
  return {
    description: value.description.trim(),
    amount: value.amount ?? 0,
    kind: value.kind,
    accountId: value.accountId,
    toAccountId: value.kind === 'transfer' ? value.toAccountId : null,
    categoryId: value.kind === 'transfer' ? null : value.categoryId,
    frequency: value.frequency,
    interval: Math.max(1, value.interval),
    startDate: value.startDate,
    endDate: value.endMode === 'date' ? value.endDate : null,
    maxOccurrences: value.endMode === 'count' ? Math.max(1, value.maxOccurrences) : null,
    active: value.active,
  };
}

function RecurringFields({
  value,
  set,
  errors,
}: {
  value: RecurringFormValue;
  set: (patch: Partial<RecurringFormValue>) => void;
  errors: Record<string, string | undefined>;
}) {
  const { categories } = useLookups();
  const categoriaLembrada = useCategoriaLembrada();
  // O que a pessoa escolheu com a própria mão não é sobrescrito pelo nome.
  const mexeuNaCategoria = useRef(false);

  return (
    <>
      <Segmented
        options={KIND_OPTIONS}
        value={value.kind}
        tone={KIND_TONE}
        onChange={(kind) => set({ kind, categoryId: null })}
      />

      <div className="grid cols-2 keep">
        <Field label="Valor" error={errors.amount}>
          {(id) => (
            <MoneyInput
              id={id}
              autoFocus
              value={value.amount}
              invalid={Boolean(errors.amount)}
              onChange={(amount) => set({ amount })}
            />
          )}
        </Field>
        <Field label="Primeiro vencimento" error={errors.startDate}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="input"
              value={value.startDate}
              onChange={(e) => set({ startDate: e.target.value })}
            />
          )}
        </Field>
      </div>

      <Field label="Descrição" error={errors.description}>
        {(id) => (
          <input
            id={id}
            className="input"
            list={LISTA_DE_NOMES}
            autoComplete="off"
            placeholder="Aluguel, salário, assinatura…"
            value={value.description}
            onChange={(e) => {
              const lembrada = mexeuNaCategoria.current ? null : categoriaLembrada(e.target.value);
              set({ description: e.target.value, ...(lembrada ? { categoryId: lembrada } : {}) });
            }}
          />
        )}
      </Field>

      <div className="grid cols-2">
        <Field label={value.kind === 'transfer' ? 'De' : 'Conta'}>
          {(id) => <AccountSelect id={id} value={value.accountId} onChange={(accountId) => set({ accountId })} />}
        </Field>
        {value.kind === 'transfer' ? (
          <Field label="Para" error={errors.toAccountId}>
            {(id) => (
              <AccountSelect
                id={id}
                value={value.toAccountId}
                exclude={value.accountId}
                onChange={(toAccountId) => set({ toAccountId })}
              />
            )}
          </Field>
        ) : (
          <Field label="Categoria">
            {(id) => (
              <CategorySelect
                id={id}
                value={value.categoryId}
                kind={value.kind}
                categories={categories}
                onChange={(categoryId) => {
                  mexeuNaCategoria.current = true;
                  set({ categoryId });
                }}
              />
            )}
          </Field>
        )}
      </div>

      <div className="grid cols-2">
        <Field label="Repete">
          {(id) => (
            <select
              id={id}
              className="input select"
              value={value.frequency}
              onChange={(e) => set({ frequency: e.target.value as Frequency })}
            >
              {FREQUENCY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="A cada" hint={value.interval > 1 ? 'Ex.: 2 = a cada dois períodos' : undefined}>
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={24}
              className="input"
              value={value.interval}
              onChange={(e) => set({ interval: Number(e.target.value) })}
            />
          )}
        </Field>
      </div>

      <Field label="Até quando">
        {(id) => (
          <select
            id={id}
            className="input select"
            value={value.endMode}
            onChange={(e) => set({ endMode: e.target.value as EndMode })}
          >
            <option value="never">Sem data para acabar</option>
            <option value="date">Até uma data</option>
            <option value="count">Por um número de vezes</option>
          </select>
        )}
      </Field>

      {value.endMode === 'date' && (
        <Field label="Última cobrança" error={errors.endDate}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="input"
              value={value.endDate}
              onChange={(e) => set({ endDate: e.target.value })}
            />
          )}
        </Field>
      )}

      {value.endMode === 'count' && (
        <Field label="Número de cobranças">
          {(id) => (
            <input
              id={id}
              type="number"
              min={1}
              max={600}
              className="input"
              value={value.maxOccurrences}
              onChange={(e) => set({ maxOccurrences: Number(e.target.value) })}
            />
          )}
        </Field>
      )}
    </>
  );
}

function recurringErrors(value: RecurringFormValue): Record<string, string | undefined> {
  return {
    amount: !value.amount || value.amount <= 0 ? 'Informe um valor maior que zero.' : undefined,
    description: value.description.trim() ? undefined : 'Dê um nome à conta recorrente.',
    startDate: isValidISO(value.startDate) ? undefined : 'Data inválida.',
    endDate:
      value.endMode === 'date' && (!isValidISO(value.endDate) || value.endDate < value.startDate)
        ? 'A última cobrança precisa vir depois do primeiro vencimento.'
        : undefined,
    toAccountId:
      value.kind === 'transfer' && value.toAccountId === value.accountId
        ? 'A conta de destino precisa ser diferente.'
        : undefined,
  };
}

/** Formulário de regra recorrente, usado tanto para criar quanto para editar. */
export function RecurringDialog({ rule, onClose }: { rule?: RecurringRule; onClose: () => void }) {
  const { api } = useFinance();
  const { accounts } = useLookups();
  const [value, setValue] = useState<RecurringFormValue>(() =>
    rule
      ? ruleToValue(rule)
      : {
          kind: 'expense',
          amount: null,
          description: '',
          accountId: accounts[0]?.id ?? '',
          toAccountId: accounts[1]?.id ?? '',
          categoryId: null,
          frequency: 'monthly',
          interval: 1,
          startDate: today(),
          endMode: 'never',
          endDate: addMonths(today(), 12),
          maxOccurrences: 12,
          active: true,
        },
  );
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const errors = recurringErrors(value);
  const shown = submitted ? errors : {};

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;
    const draft = valueToDraft(value);
    if (rule) api.updateRecurring(rule.id, draft);
    else api.addRecurring(draft);
    onClose();
  }

  // Apagar mora aqui, e não numa coluna de botões na lista: a aba de Fixas é
  // de consulta, e a linha inteira abre este diálogo.
  if (confirming && rule) {
    return (
      <ConfirmDialog
        title="Apagar conta recorrente"
        message={`"${rule.description}" some dos próximos meses. Os lançamentos que você já confirmou continuam no histórico.`}
        onConfirm={() => {
          api.deleteRecurring(rule.id);
          onClose();
        }}
        onCancel={() => setConfirming(false)}
      />
    );
  }

  return (
    <Dialog
      title={rule ? 'Editar conta recorrente' : 'Nova conta recorrente'}
      onClose={onClose}
      footer={
        <>
          {rule && (
            <button type="button" className="btn danger" onClick={() => setConfirming(true)}>
              Apagar
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="recurring-form" className="btn primary">
            {rule ? 'Salvar' : 'Criar'}
          </button>
        </>
      }
    >
      <form
        id="recurring-form"
        onSubmit={submit}
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <RecurringFields value={value} set={(patch) => setValue((v) => ({ ...v, ...patch }))} errors={shown} />
        {rule && (
          <label className="switch">
            <input
              type="checkbox"
              checked={value.active}
              onChange={(e) => setValue((v) => ({ ...v, active: e.target.checked }))}
            />
            <span>
              Ativa
              <span className="hint" style={{ display: 'block' }}>
                Desmarque para parar de gerar os próximos vencimentos, sem apagar o histórico.
              </span>
            </span>
          </label>
        )}
      </form>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- criação */

type NewMode = 'single' | 'installment' | 'recurring';

/**
 * Em que fatura cai o que se está lançando no cartão.
 *
 * Sem isto a data do lançamento não quer dizer nada no crédito: comprar dia 1º
 * num cartão que fecha dia 1º é comprar para pagar daqui a dois meses, e a tela
 * mostrava só "01/09" como se o dinheiro fosse sair em setembro. A regra do
 * corte está em `domain/faturas.ts`; aqui é só mostrá-la na hora de decidir.
 */
function AvisoDeFatura({ contaId, data }: { contaId: string; data: string }) {
  const { accountById } = useLookups();
  const conta = accountById(contaId);
  const ciclo = useMemo(
    () => (conta && isValidISO(data) ? faturaDaCompra(conta, data) : null),
    [conta, data],
  );
  if (!ciclo || !conta) return null;

  return (
    <p className="hint">
      💳 Vai para a fatura do <strong>{conta.name}</strong> que fecha em{' '}
      <strong>{formatDate(ciclo.fecha)}</strong>
      {conta.dueDay ? (
        <> e vence em <strong>{formatDate(ciclo.vence)}</strong></>
      ) : null}
      . Compra feita no próprio dia do fechamento já entra na fatura seguinte.
    </p>
  );
}

/**
 * Ditar o lançamento em vez de digitá-lo.
 *
 * Quem acabou de pagar algo na rua não vai parar para preencher cinco campos;
 * fala uma frase e confere. O reconhecimento é do navegador (ver
 * `ui/usarDitado.ts`) e a interpretação da frase é função pura testada
 * (`domain/fala.ts`).
 *
 * **O que foi entendido aparece escrito.** Sem isso, ditar seria uma aposta: a
 * fala some e só restam os campos, sem como saber se o 45 virou valor ou dia.
 * A linha "Entendi" existe para a conferência ser de uma olhada — e o texto
 * ouvido fica à vista, porque metade dos erros é o navegador ter escutado
 * outra coisa.
 *
 * **Dois toques**, como no botão de ditar do Claude: um começa a gravar, o
 * outro encerra e preenche. Chegou a ser "segure para falar" e voltou atrás a
 * pedido de quem usa — segurar obriga a manter o dedo parado justamente
 * enquanto se pensa na frase.
 *
 * O botão é um alternador, e por isso carrega `aria-pressed`: para quem usa
 * leitor de tela, é o que distingue "liga o microfone" de "manda alguma coisa
 * acontecer".
 *
 * **O nome ouvido passa pelos nomes que já existem antes de qualquer outra
 * coisa**, aqui dentro e não no formulário: a linha "Entendi" mostra o nome, e
 * se o casamento acontecesse depois ela mostraria "Comprão" com o campo logo
 * abaixo escrito "Komprão" — a tela se contradizendo sozinha.
 */
function DitarLancamento({
  aoEntender,
}: {
  /** `ouvidoAntes` vem preenchido quando o nome ouvido virou outro já usado. */
  aoEntender: (fala: FalaEntendida, ouvidoAntes: string) => void;
}) {
  const { accounts, categories } = useLookups();
  const { data } = useFinance();
  const [ultima, setUltima] = useState<FalaEntendida | null>(null);
  const nomes = useMemo(() => indexarNomes(data.entries).nomes, [data.entries]);

  const ditado = usarDitado((texto) => {
    const crua = interpretarFala(texto, {
      hoje: today(),
      contas: accounts.filter((c) => !c.archived).map((c) => ({ id: c.id, name: c.name })),
      categorias: categories
        .filter((c) => !c.archived)
        .map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
    });
    const achado = crua.description ? aproximarNome(crua.description, nomes) : null;
    const fala = achado ? { ...crua, description: achado.nome } : crua;
    const ouvidoAntes = achado && achado.motivo !== 'exato' ? crua.description : '';
    setUltima(fala);
    aoEntender(fala, ouvidoAntes);
  });

  // Navegador sem reconhecimento de fala (Firefox, por exemplo): o botão
  // simplesmente não existe, em vez de existir e não funcionar.
  if (ditado.estado === 'indisponivel') return null;

  const ouvindo = ditado.estado === 'ouvindo';

  return (
    <div className="ditado">
      <div className="ditado-linha">
        <button
          type="button"
          className={ouvindo ? 'btn danger ditado-botao' : 'btn ditado-botao'}
          aria-pressed={ouvindo}
          onClick={ouvindo ? ditado.parar : ditado.comecar}
        >
          {ouvindo ? '⏹ Parar' : '🎤 Ditar'}
        </button>
        {/* Em pé, a dica é curta: no celular ela fica logo abaixo do botão e
            cada linha a mais empurra o formulário inteiro para fora da tela.
            O aviso de que a fala sai do aparelho vai para a linha de "ouvindo",
            que é o momento em que ele importa — e onde ninguém deixa de ler. */}
        {ouvindo ? (
          <span className="ditado-ouvindo">
            {/* Sem repetir "toque em Parar": o botão ao lado já diz isso, e a
                frase mais longa quebrava em duas linhas a 390px, deixando um
                "·" solto no começo da segunda. */}
            <span className="ditado-pulso" aria-hidden="true" /> Ouvindo…{' '}
            <span className="dim">o navegador transcreve a fala</span>
          </span>
        ) : (
          <span className="hint" style={{ margin: 0 }}>
            Ex.: "paguei o mercado 45 reais ontem"
          </span>
        )}
      </div>

      {(ouvindo || ditada(ultima)) && (
        <p className="ditado-texto">"{ouvindo ? ditado.parcial : ultima!.texto}"</p>
      )}

      {ditado.recado && (
        <p className={ditado.recado.tom === 'erro' ? 'error' : 'hint'} style={{ marginTop: 0 }}>
          {ditado.recado.texto}
        </p>
      )}

      {!ouvindo && ultima && (
        ultima.achados.length > 0 ? (
          <div className="banner ok">
            <span className="emoji" aria-hidden="true">✅</span>
            <span>
              <strong>Entendi</strong> {ultima.achados.join(' · ')}
              {ultima.description ? <> · <strong>{ultima.description}</strong></> : null}
              <span className="dim"> — confira abaixo antes de adicionar.</span>
            </span>
          </div>
        ) : (
          <div className="banner warn">
            <span className="emoji" aria-hidden="true">🤔</span>
            <span>
              Não achei valor nem data nisso. Diga os dois na mesma frase, como em{' '}
              <strong>"mercado quarenta e cinco reais ontem"</strong>.
            </span>
          </div>
        )
      )}
    </div>
  );
}

function ditada(fala: FalaEntendida | null): boolean {
  return fala !== null && fala.texto !== '';
}

export function NewEntryDialog({ defaultDate, onClose }: { defaultDate?: string; onClose: () => void }) {
  const { data, api } = useFinance();
  const [mode, setMode] = useState<NewMode>('single');
  const [state, set] = useSingleState(defaultDate ? { date: defaultDate } : {});
  const [submitted, setSubmitted] = useState(false);

  /*
   * A memória dos nomes.
   *
   * Escrever "Mercado" traz de volta a categoria, o tipo e — quando o valor
   * nunca mudou — o valor. **A conta não**, de propósito: o mesmo mercado é
   * pago ora num cartão, ora noutro, e o porquê está em `domain/memoria.ts`.
   *
   * O que a pessoa já mexeu com a própria mão fica intocado: preencher por
   * cima do que alguém acabou de escolher seria pior que não preencher nada.
   * É por isso que `mexeu` existe, e por isso que o campo de valor só é
   * marcado como mexido quando o número muda de verdade (ver `MoneyInput`) —
   * ele nasce em foco, e um clique fora não é uma escolha.
   */
  const mexeu = useRef({ valor: false, categoria: false, tipo: false });
  const [lembranca, setLembranca] = useState<Lembranca | null>(null);
  /** O que o reconhecedor ouviu, quando o app trocou por um nome já usado. */
  const [ouvidoAntes, setOuvidoAntes] = useState('');
  const permitidos = useMemo(
    () => ({ categorias: new Set(data.categories.filter((c) => !c.archived).map((c) => c.id)) }),
    [data.categories],
  );
  /*
   * A carteira indexada por nome, uma vez só.
   *
   * A busca roda a cada letra digitada na descrição. Percorrer os lançamentos
   * ali dentro custava uns sessenta milissegundos por tecla num celular com
   * mil e quinhentos lançamentos — o campo parecia travado e o teclado perdia
   * letras. O porquê e a medida estão em `domain/memoria.ts`.
   */
  const indice = useMemo(() => indexarNomes(data.entries), [data.entries]);

  function definir(patch: Partial<SingleState>) {
    if ('amount' in patch) mexeu.current.valor = true;
    if ('categoryId' in patch) mexeu.current.categoria = true;
    if ('kind' in patch) mexeu.current.tipo = true;
    aplicar(patch);
  }

  /**
   * Aplica o patch cuidando de uma incoerência que ele pode criar: categoria de
   * entrada num lançamento de saída. O `<select>` não acha a opção, mostra
   * vazio, e o lançamento seria gravado com uma categoria que a tela não
   * mostrou.
   */
  function aplicar(patch: Partial<SingleState>) {
    const kind = patch.kind ?? state.kind;
    const esperado = kind === 'income' ? 'income' : 'expense';
    const categoria = patch.categoryId !== undefined ? patch.categoryId : state.categoryId;
    const serve = categoria !== null
      && data.categories.some((c) => c.id === categoria && c.kind === esperado);
    set(serve || categoria === null ? patch : { ...patch, categoryId: null });
  }

  /** O que a memória preenche: só o que ninguém mexeu ainda. */
  function doLembrado(achada: Lembranca | null): Partial<SingleState> {
    if (!achada) return {};
    const patch: Partial<SingleState> = {};
    // Transferência de propósito fora: ela pede uma conta de destino que a
    // memória não guarda, e o formulário ficaria meio preenchido.
    if (!mexeu.current.tipo && achada.kind !== 'transfer') patch.kind = achada.kind;
    if (!mexeu.current.categoria) patch.categoryId = achada.categoryId;
    if (!mexeu.current.valor && achada.valorEstavel) patch.amount = achada.amount;
    return patch;
  }

  function aoMudarDescricao(description: string) {
    setOuvidoAntes('');
    const achada = lembrar(indice, description, permitidos);
    setLembranca(achada);
    aplicar({ description, ...doLembrado(achada) });
  }

  /**
   * O ditado preenche; o que a frase disse vence o que a memória lembra.
   *
   * A descrição já chega casada com os nomes que existem — isso acontece em
   * `DitarLancamento`, e o porquê está lá e em `domain/aproximacao.ts`.
   */
  function aoDitar(fala: FalaEntendida, ouvido: string) {
    setOuvidoAntes(ouvido);
    const achada = fala.description ? lembrar(indice, fala.description, permitidos) : null;
    setLembranca(achada);
    const patch: Partial<SingleState> = { ...doLembrado(achada) };
    if (fala.description) patch.description = fala.description;
    if (fala.amount !== null) patch.amount = fala.amount;
    if (fala.date !== null) patch.date = fala.date;
    if (fala.kind !== null) patch.kind = fala.kind;
    if (fala.accountId !== null) patch.accountId = fala.accountId;
    if (fala.toAccountId !== null) patch.toAccountId = fala.toAccountId;
    if (fala.categoryId !== null) patch.categoryId = fala.categoryId;
    if (fala.settled !== null) patch.settled = fala.settled;
    setSubmitted(false);
    aplicar(patch);
  }

  // Lançar duas vezes a mesma conta é o erro mais fácil de cometer aqui, e o
  // mais silencioso: o saldo fica errado e nada avisa. Ver `domain/similar.ts`.
  const [repetidos, setRepetidos] = useState<Semelhante[] | null>(null);
  const [regrasRepetidas, setRegrasRepetidas] = useState<RecurringRule[] | null>(null);

  const errors = singleErrors(state);
  const shown = submitted ? errors : {};

  function gravarSingle() {
    api.addEntry(toDraft(state));
    onClose();
  }

  function submitSingle(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    const draft = toDraft(state);
    const achados = procurarSemelhantes(data.entries, {
      date: draft.date,
      description: draft.description,
      amount: draft.amount,
      kind: draft.kind,
      accountId: draft.accountId,
    });
    if (achados.length > 0) {
      setRepetidos(achados);
      return;
    }
    gravarSingle();
  }

  const [recurringValue, setRecurringValue] = useState<RecurringFormValue>(() => ({
    kind: 'expense',
    amount: null,
    description: '',
    accountId: state.accountId,
    toAccountId: state.toAccountId,
    categoryId: null,
    frequency: 'monthly',
    interval: 1,
    startDate: defaultDate ?? today(),
    endMode: 'never',
    endDate: addMonths(defaultDate ?? today(), 12),
    maxOccurrences: 12,
    active: true,
  }));
  const recErrors = recurringErrors(recurringValue);

  function gravarRecurring() {
    api.addRecurring(valueToDraft(recurringValue));
    onClose();
  }

  function submitRecurring(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.values(recErrors).some(Boolean)) return;
    const achadas = procurarRegrasSemelhantes(data.recurring, {
      description: recurringValue.description.trim(),
      amount: recurringValue.amount ?? 0,
      kind: recurringValue.kind,
      frequency: recurringValue.frequency,
      interval: recurringValue.interval,
    });
    if (achadas.length > 0) {
      setRegrasRepetidas(achadas);
      return;
    }
    gravarRecurring();
  }

  if (repetidos) {
    return (
      <AvisoDeRepetido
        oQue="lançamento"
        linhas={linhasDeSemelhantes(repetidos)}
        onGravar={gravarSingle}
        onVoltar={() => setRepetidos(null)}
      />
    );
  }

  if (regrasRepetidas) {
    return (
      <AvisoDeRepetido
        oQue="conta recorrente"
        linhas={regrasRepetidas.map((regra) => ({
          chave: regra.id,
          texto: `${regra.description} · ${formatMoney(regra.amount)}`,
          detalhe: `${describeFrequency(regra)}${regra.active ? '' : ' · pausada'}`,
        }))}
        onGravar={gravarRecurring}
        onVoltar={() => setRegrasRepetidas(null)}
      />
    );
  }

  return (
    <Dialog
      title="Novo lançamento"
      onClose={onClose}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="entry-form" className="btn primary">
            Adicionar
          </button>
        </>
      }
    >
      {/* Uma lista para as três abas: ela morava dentro do avulso, e por isso
          as outras duas apontavam para um elemento que não existia. */}
      <ListaDeNomes />

      <Segmented
        options={[
          { value: 'single', label: 'Avulso' },
          { value: 'installment', label: 'Parcelado' },
          { value: 'recurring', label: 'Recorrente' },
        ]}
        value={mode}
        onChange={(next) => {
          setMode(next);
          setSubmitted(false);
        }}
      />

      {mode === 'single' && (
        <form id="entry-form" onSubmit={submitSingle} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <DitarLancamento aoEntender={aoDitar} />
          <SingleFields
            state={state}
            set={definir}
            errors={shown}
            aoMudarDescricao={aoMudarDescricao}
            lembranca={lembranca}
            ouvidoAntes={ouvidoAntes}
          />
        </form>
      )}

      {mode === 'installment' && <InstallmentForm onDone={onClose} />}

      {mode === 'recurring' && (
        <form id="entry-form" onSubmit={submitRecurring} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <RecurringFields
            value={recurringValue}
            set={(patch) => setRecurringValue((v) => ({ ...v, ...patch }))}
            errors={submitted ? recErrors : {}}
          />
          {/* Só resume depois que a data está completa: com o campo vazio,
              `formatDate` lança e a tela inteira sumia. */}
          <p className="hint">
            {isValidISO(recurringValue.startDate) ? (
              <>
                {describeFrequency(recurringValue)}, a partir de {formatDate(recurringValue.startDate)}.{' '}
              </>
            ) : null}
            Os próximos vencimentos aparecem como previstos e você confirma cada um quando pagar.
          </p>
        </form>
      )}
    </Dialog>
  );
}

/* ---------------------------------------------------------------- edição */

/**
 * "Esta alteração vale para quando?"
 *
 * A pergunta da agenda do Google, pelo mesmo motivo: uma série que muda no
 * meio tem passado e futuro, e só quem está editando sabe de qual dos dois
 * está falando. Uma assinatura que subiu de preço não reescreve os meses já
 * pagos; um valor que estava errado desde sempre, sim — e aí o caminho é
 * editar a conta recorrente, que esta caixa diz onde fica.
 *
 * São dois botões, e não duas marcações com um "OK" no fim: a escolha é a
 * ação, e no celular um toque vale por dois.
 */
function EscolherAlcance({
  descricao,
  onSomenteEste,
  onDaquiEmDiante,
  onCancelar,
}: {
  descricao: string;
  onSomenteEste: () => void;
  onDaquiEmDiante: () => void;
  onCancelar: () => void;
}) {
  return (
    <Dialog
      title="Alterar lançamento recorrente"
      onClose={onCancelar}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onCancelar}>
            Cancelar
          </button>
        </>
      }
    >
      <p style={{ marginTop: 0 }}>
        <strong>{descricao}</strong> se repete. Esta alteração vale para quando?
      </p>
      <div className="alcance">
        <button type="button" className="btn" onClick={onSomenteEste}>
          <strong>Somente este</strong>
          <span className="dim">Os outros meses continuam como estão.</span>
        </button>
        <button type="button" className="btn" onClick={onDaquiEmDiante}>
          <strong>Este e os futuros</strong>
          <span className="dim">
            Os meses que já passaram ficam como estão; daqui em diante vale o novo.
          </span>
        </button>
      </div>
      <p className="hint">
        Para mudar <strong>todos</strong>, inclusive os que já passaram, edite a conta em{' '}
        <strong>Contas recorrentes</strong>.
      </p>
    </Dialog>
  );
}

export function EditEntryDialog({ entry, onClose }: { entry: DisplayEntry; onClose: () => void }) {
  const { api, data } = useFinance();
  const [state, set] = useSingleState({
    kind: entry.kind,
    amount: entry.amount,
    description: entry.description,
    date: entry.date,
    accountId: entry.accountId,
    toAccountId: entry.toAccountId ?? '',
    categoryId: entry.categoryId ?? null,
    settled: entry.status === 'settled',
    notes: entry.notes ?? '',
    competenciaMeses: entry.competenciaMeses ?? 1,
  });
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [escolhendo, setEscolhendo] = useState(false);

  const errors = singleErrors(state);
  const isProjection = 'projected' in entry && entry.projected === true;
  const isInstallment = Boolean(entry.purchaseId);
  // A regra viva por trás desta ocorrência. Pode não existir: lançamento que
  // veio de uma recorrente apagada guarda o vínculo e perde a regra.
  const regra = useMemo(
    () => (entry.recurringId ? data.recurring.find((r) => r.id === entry.recurringId) : undefined),
    [data.recurring, entry.recurringId],
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(errors).length > 0) return;
    // Com regra viva, a pergunta vem antes de gravar: só quem edita sabe se
    // está corrigindo este mês ou mudando o que vem.
    if (regra) {
      setEscolhendo(true);
      return;
    }
    gravar();
  }

  function gravar() {
    const draft = toDraft(state);
    if (isProjection) {
      // Editar uma ocorrência prevista a transforma em lançamento próprio,
      // preso à regra pela data original — as demais seguem intactas.
      api.materialize(entry, {
        ...draft,
        recurringId: entry.recurringId ?? null,
        occurrenceDate: entry.occurrenceDate ?? null,
      });
    } else {
      api.updateEntry(entry.id, {
        ...draft,
        recurringId: entry.recurringId ?? null,
        occurrenceDate: entry.occurrenceDate ?? null,
        purchaseId: entry.purchaseId ?? null,
        installmentNumber: entry.installmentNumber ?? null,
        installmentTotal: entry.installmentTotal ?? null,
      });
    }
    onClose();
  }

  function gravarDaquiEmDiante() {
    if (!regra) return;
    api.mudarDaquiEmDiante(
      regra,
      entry.occurrenceDate ?? entry.date,
      toDraft(state),
      isProjection ? undefined : entry.id,
    );
    onClose();
  }

  function remove() {
    if (isProjection && entry.recurringId && entry.occurrenceDate) {
      api.skipOccurrence(entry.recurringId, entry.occurrenceDate);
    } else {
      api.deleteEntry(entry.id);
    }
    onClose();
  }

  if (escolhendo && regra) {
    return (
      <EscolherAlcance
        descricao={regra.description}
        onSomenteEste={gravar}
        onDaquiEmDiante={gravarDaquiEmDiante}
        onCancelar={() => setEscolhendo(false)}
      />
    );
  }

  if (confirming) {
    return (
      <ConfirmDialog
        title="Apagar lançamento"
        message={
          entry.recurringId
            ? 'Apaga apenas esta ocorrência. A conta recorrente continua ativa nos outros meses.'
            : isInstallment
              ? 'Apaga apenas esta parcela. As demais parcelas da compra continuam.'
              : 'Esta ação não pode ser desfeita.'
        }
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
    );
  }

  return (
    <Dialog
      title="Editar lançamento"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn danger" onClick={() => setConfirming(true)}>
            Apagar
          </button>
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="edit-form" className="btn primary">
            Salvar
          </button>
        </>
      }
    >
      <ListaDeNomes />
      <form id="edit-form" onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {(entry.recurringId || isInstallment) && (
          <div className="banner">
            <span className="emoji" aria-hidden="true">
              {entry.recurringId ? '🔁' : '🧾'}
            </span>
            <span>
              {entry.recurringId
                ? regra
                  ? 'Ocorrência de uma conta recorrente. Ao salvar, você escolhe se a alteração vale só para este mês ou daqui em diante.'
                  : 'Veio de uma conta recorrente que não existe mais. A alteração vale só para este lançamento.'
                : `Parcela ${entry.installmentNumber}/${entry.installmentTotal} de uma compra parcelada.`}
            </span>
          </div>
        )}
        <SingleFields state={state} set={set} errors={submitted ? errors : {}} lockKind={isInstallment} />
      </form>
    </Dialog>
  );
}
