/** Peças reaproveitadas pelas telas: campos, diálogo, etiquetas, vazios. */

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';

import { formatAmount, parseMoney } from '../../domain/money.ts';
import type { SeriesColor } from '../../domain/types.ts';

export function colorVar(color: SeriesColor | undefined): string {
  return `var(--series-${color ?? 'blue'})`;
}

export function Card({
  title,
  action,
  children,
  tight,
  dataTour,
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  tight?: boolean;
  /**
   * O nome pelo qual o tour assistido aponta para este cartão. Ver
   * `domain/tour.ts`: é marca no elemento, e não seletor de CSS, para que
   * quem mover o cartão leve a marca junto.
   */
  dataTour?: string;
}) {
  return (
    <section className="card" data-tour={dataTour}>
      {title && (
        <header className="card-head">
          <h2>{title}</h2>
          {action}
        </header>
      )}
      <div className={tight ? 'card-body tight' : 'card-body'}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: (id: string) => ReactNode;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? <span className="error">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/**
 * Campo de dinheiro. Guarda o texto enquanto o usuário digita — travar o
 * valor formatado a cada tecla atrapalha quem escreve "12,5" da esquerda
 * para a direita — e só normaliza ao sair do campo.
 */
export function MoneyInput({
  id,
  value,
  onChange,
  autoFocus,
  invalid,
}: {
  id?: string;
  value: number | null;
  onChange: (cents: number | null) => void;
  autoFocus?: boolean;
  invalid?: boolean;
}) {
  const [text, setText] = useState(() => (value === null ? '' : formatAmount(value)));
  const editing = useRef(false);

  useEffect(() => {
    if (!editing.current) setText(value === null ? '' : formatAmount(value));
  }, [value]);

  return (
    <input
      id={id}
      className="input money"
      inputMode="decimal"
      autoFocus={autoFocus}
      aria-invalid={invalid || undefined}
      placeholder="0,00"
      value={text}
      onFocus={(event) => {
        editing.current = true;
        /*
         * Tocar no campo seleciona o que já está lá.
         *
         * Sem isto, o cursor cai onde o dedo encostou e o que se digita entra
         * NO MEIO do número — tocar num campo que a memória preencheu com
         * "1.800,00" e digitar 2000 produzia R$ 20.001.800,00. No computador
         * dá para ver e corrigir; no celular, com o teclado numérico por cima
         * do campo, parece que o app está digitando números sozinho.
         *
         * Só vale para dinheiro, onde o número é sempre trocado inteiro, e
         * nunca editado no meio como um texto.
         */
        event.currentTarget.select();
      }}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        setText(event.target.value);
        onChange(parseMoney(event.target.value));
      }}
      onBlur={() => {
        editing.current = false;
        const parsed = parseMoney(text);
        setText(parsed === null ? '' : formatAmount(parsed));
        // Só avisa quando o número mudou de verdade. Avisar sempre fazia o
        // campo parecer editado só por ter recebido e perdido o foco — e o
        // formulário de novo lançamento usa exatamente isso para saber o que
        // pode preencher da memória e o que a pessoa já escolheu.
        if (parsed !== value) onChange(parsed);
      }}
    />
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  tone,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  tone?: Partial<Record<T, string>>;
}) {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          data-tone={tone?.[option.value]}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Dialog({
  title,
  onClose,
  children,
  footer,
  wide,
  larga,
}: {
  title: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Para o diálogo que mostra uma tabela: `wide` (640px) deixa a descrição
      do extrato com 128px e ela sai cortada logo no primeiro nome de loja. */
  larga?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  /*
   * O `onClose` guardado numa gaveta, e não lido direto pelo efeito.
   *
   * Quem abre o diálogo passa uma função nova a cada desenho — é o normal de
   * `onClose={() => setCreating(false)}`. Com `onClose` na lista de
   * dependências, o efeito abaixo tornava a rodar a cada desenho do `App`, e
   * rodar de novo significa FOCAR DE NOVO: o cursor saía do campo e ia para o
   * primeiro botão de dentro do diálogo, que é o ✕ do cabeçalho.
   *
   * Quem fazia o `App` desenhar era a sincronização, de sessenta em sessenta
   * segundos. Daí o relato: "enquanto registrando algum campo a tela reseta e
   * volta para o X do início da janela... depois de um tempo".
   *
   * A gaveta deixa o Escape sempre chamar a versão mais nova, sem obrigar o
   * efeito a renascer por causa dela.
   *
   * Manter a gaveta em dia não é falsificável hoje: todo `onClose` deste app
   * acaba num `setState`, cuja identidade não muda, então uma gaveta
   * congelada se comportaria igual. A linha fica porque `Dialog` é peça de
   * uso geral — o próximo `onClose` pode fechar sobre um valor que muda, e aí
   * uma gaveta velha chamaria a função de um desenho antigo.
   */
  const aoFechar = useRef(onClose);
  useEffect(() => {
    aoFechar.current = onClose;
  }, [onClose]);

  // Sem dependências: isto é o que acontece ao ABRIR, uma vez só.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') aoFechar.current();
    };
    document.addEventListener('keydown', onKey);
    // Trava a rolagem do fundo enquanto o diálogo está aberto.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, []);

  return (
    <div
      className="overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={larga ? 'dialog larga' : wide ? 'dialog wide' : 'dialog'} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} ref={ref}>
        <header className="dialog-head">
          <h2>{title}</h2>
          <button type="button" className="btn ghost icon" onClick={onClose} aria-label="Fechar">
            ✕
          </button>
        </header>
        <div className="dialog-body">{children}</div>
        {footer && <footer className="dialog-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  title,
  message,
  confirmLabel = 'Apagar',
  onConfirm,
  onCancel,
}: {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      title={title}
      onClose={onCancel}
      footer={
        <>
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" className="btn danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p className="muted">{message}</p>
    </Dialog>
  );
}

export function EmptyState({
  emoji,
  title,
  children,
  action,
}: {
  emoji: string;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <span className="emoji" aria-hidden="true">
        {emoji}
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function Dot({ color }: { color: SeriesColor | undefined }) {
  return <span className="dot" style={{ background: colorVar(color) }} aria-hidden="true" />;
}
