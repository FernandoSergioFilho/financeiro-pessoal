/**
 * Casca da aplicação: navegação, período selecionado e os diálogos globais.
 *
 * A rota vive no hash da URL em vez de num estado interno para que recarregar
 * a página e o botão "voltar" do navegador funcionem — no celular, voltar é o
 * gesto que as pessoas usam sem pensar.
 */

import { useCallback, useEffect, useState } from 'react';

import { periodoAtual, type Periodo } from '../domain/period.ts';
import type { DisplayEntry } from '../domain/types.ts';
import { useFinance } from '../state/store.tsx';
import { EditEntryDialog, NewEntryDialog } from './components/EntryForms.tsx';
import { SyncBadge } from './components/CloudPanel.tsx';
import { PeriodPicker } from './components/PeriodPicker.tsx';
import { Dashboard } from './pages/Dashboard.tsx';
import { EntrarPage, EsperandoPage, NovaSenhaPage } from './pages/EntrarPage.tsx';
import { EntriesPage } from './pages/EntriesPage.tsx';
import { PurchasesPage } from './pages/PurchasesPage.tsx';
import { InvestimentosPage } from './pages/InvestimentosPage.tsx';
import { RecurringPage } from './pages/RecurringPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import type { Destino, DestinoAplicado } from './navegacao.ts';
import { AvisoDeCorrecao } from './AvisoDeCorrecao.tsx';
import { ConviteDoTour, Tour } from './Tour.tsx';
import { AvisoDeNovidades } from './Novidades.tsx';
import { useTheme } from './theme.ts';

interface Page {
  id: string;
  label: string;
  short: string;
  icon: string;
  subtitle: string;
  /** O seletor de período só aparece onde a tela realmente fala de um período. */
  monthly: boolean;
}

const PAGES: Page[] = [
  { id: 'painel', label: 'Painel', short: 'Painel', icon: '◎', subtitle: 'Como está o período', monthly: true },
  { id: 'lancamentos', label: 'Lançamentos', short: 'Lanç.', icon: '≡', subtitle: 'Tudo que entrou e saiu', monthly: true },
  { id: 'recorrentes', label: 'Contas recorrentes', short: 'Fixas', icon: '🔁', subtitle: 'O que se repete todo mês', monthly: false },
  { id: 'parceladas', label: 'Compras parceladas', short: 'Parcelas', icon: '🧾', subtitle: 'O que ainda falta pagar', monthly: false },
  { id: 'investimentos', label: 'Investimentos', short: 'Invest.', icon: '📈', subtitle: 'Aportes, resgates e rendimento', monthly: false },
  { id: 'ajustes', label: 'Ajustes', short: 'Ajustes', icon: '⚙', subtitle: 'Contas, categorias e dados', monthly: false },
];

function pageFromHash(): string {
  const id = window.location.hash.replace(/^#\/?/, '');
  return PAGES.some((page) => page.id === id) ? id : 'painel';
}

export function App() {
  const { data, api, loading, storageBlocked, cloud } = useFinance();
  // "Vazia" é sem lançamento e sem regra: contas e categorias padrão nascem
  // semeadas, então contá-las diria "cheia" para quem acabou de chegar.
  const carteiraVazia = data.entries.length === 0 && data.recurring.length === 0;
  const [theme, setTheme] = useTheme();
  const [pageId, setPageId] = useState(pageFromHash);
  /*
   * O passo do tour, ou `null` quando fechado. Começa no passo guardado para
   * quem saiu no meio e voltou — não há razão para fazer alguém reler sete
   * balões que já leu.
   */
  const [tour, setTour] = useState<number | null>(null);
  const [periodo, setPeriodo] = useState<Periodo>(periodoAtual);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<DisplayEntry | null>(null);
  // Um número clicado em qualquer tela vira um destino: a página, o filtro e,
  // quando faz sentido, o período. Ver `navegacao.ts`.
  const [destino, setDestino] = useState<DestinoAplicado | null>(null);

  useEffect(() => {
    const sync = () => setPageId(pageFromHash());
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  const irPara = useCallback((pedido: Destino) => {
    if (pedido.periodo) setPeriodo(pedido.periodo);
    setDestino({ ...pedido, token: Date.now() });
    window.location.hash = `#/${pedido.pagina}`;
  }, []);

  /*
   * Abrir o tour garantindo que haja o que mostrar.
   *
   * Numa carteira vazia o painel é só o cartão de "Vamos começar": os vinte
   * e um passos falariam de saldo, fatura e reserva apontando para o nada.
   * Carregar os exemplos aí não destrói coisa alguma, justamente porque não
   * há nada — e é a diferença entre um tour que ensina e um que parece
   * quebrado.
   */
  const comecarTour = useCallback(() => {
    if (carteiraVazia) api.loadDemo();
    setTour(0);
  }, [carteiraVazia, api]);

  const navigate = useCallback((id: string) => {
    window.location.hash = `/${id}`;
    setPageId(id);
    window.scrollTo({ top: 0 });
  }, []);

  const page = PAGES.find((candidate) => candidate.id === pageId) ?? PAGES[0]!;

  const carregando = (
    <div className="empty" style={{ minHeight: '100vh', justifyContent: 'center' }}>
      <span className="emoji" aria-hidden="true">
        💰
      </span>
      <p>Carregando…</p>
    </div>
  );

  if (loading) return carregando;

  /*
   * O portão. Três cuidados que precisam continuar valendo:
   *
   * 1. `cloud.enabled` falso não passa por aqui. É o financeiro.html de
   *    arquivo único, que roda offline e não tem login nenhum — barrar ali
   *    deixaria o arquivo inútil.
   * 2. O portão olha a SESSÃO (`cloud.email`), não o status. Com a sessão
   *    salva e sem rede, `meu_acesso()` falha e o status vira 'error'; nesse
   *    caso o app abre normalmente, com o aviso que já existe em Ajustes. Se
   *    exigisse 'ready', o atalho instalado no celular pararia de abrir sem
   *    internet, que é metade da razão de ele existir.
   * 3. 'connecting' mostra o carregando, e não a tela de entrar: senão quem
   *    já está logado vê um piscar de tela de login a cada abertura.
   */
  if (cloud.enabled) {
    // Antes de tudo: quem veio pelo link de recuperação já tem sessão válida,
    // então sem esta linha entraria direto no app sem trocar a senha.
    if (cloud.trocandoSenha) return <NovaSenhaPage />;
    if (cloud.status === 'connecting') return carregando;
    if (!cloud.email) return <EntrarPage />;
    if (cloud.status === 'pending' || cloud.status === 'rejected') {
      return <EsperandoPage recusado={cloud.status === 'rejected'} />;
    }
  }

  const nav = (className: string, labelOf: (p: Page) => string) =>
    PAGES.map((candidate) => (
      <button
        key={candidate.id}
        type="button"
        className={className}
        aria-current={candidate.id === page.id ? 'page' : undefined}
        onClick={() => navigate(candidate.id)}
      >
        <span className="nav-icon" aria-hidden="true">
          {candidate.icon}
        </span>
        <span>{labelOf(candidate)}</span>
      </button>
    ));

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            R$
          </span>
          <span className="brand-text">
            Financeiro
            <small>controle pessoal</small>
          </span>
        </div>
        <nav aria-label="Seções">{nav('nav-link', (p) => p.label)}</nav>
        <span className="nav-spacer" />
        <button type="button" className="btn primary" onClick={() => setCreating(true)}>
          + Novo lançamento
        </button>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-title">
            <h1>{page.label}</h1>
            <p>{page.subtitle}</p>
          </div>

          {page.monthly && (
            <span data-tour="periodo">
              <PeriodPicker periodo={periodo} onChange={setPeriodo} />
            </span>
          )}
          {/* O botão redondo do canto só existe até 720px. Acima disso, sem
              este aqui, a única porta para cadastrar era o botão da tela vazia
              — que some assim que a carteira tem o primeiro lançamento: no
              notebook e no tablet não havia como lançar nada. */}
          <button
            type="button"
            className="btn primary novo-lancamento"
            data-tour="novo-lancamento"
            onClick={() => setCreating(true)}
          >
            + Novo lançamento
          </button>
          <SyncBadge />
        </header>

        <main className="content">
          {storageBlocked && (
            <div className="banner warn">
              <span className="emoji" aria-hidden="true">
                ⚠️
              </span>
              <span>
                <strong>Este navegador está bloqueando o salvamento automático</strong>
                <br />
                <span className="dim">
                  O que você digitar se perde ao fechar a aba. Baixe um backup em Ajustes, ou abra o app em uma janela
                  normal (não anônima).
                </span>
              </span>
            </div>
          )}
          {/* O que o app achou e consertou sozinho na carga. Fica acima de
              tudo porque é resposta a uma pergunta que a pessoa fez. */}
          <AvisoDeCorrecao />

          {page.id === 'painel' && (
            <Dashboard
              periodo={periodo}
              onOpenEntry={setEditing}
              onNew={() => setCreating(true)}
              onNavigate={navigate}
              irPara={irPara}
            />
          )}
          {page.id === 'lancamentos' && (
            <EntriesPage
              periodo={periodo}
              destino={destino}
              onOpenEntry={setEditing}
              onNew={() => setCreating(true)}
            />
          )}
          {page.id === 'recorrentes' && <RecurringPage onNew={() => setCreating(true)} irPara={irPara} />}
          {page.id === 'parceladas' && <PurchasesPage onNew={() => setCreating(true)} irPara={irPara} />}
          {page.id === 'investimentos' && <InvestimentosPage irPara={irPara} />}
          {page.id === 'ajustes' && (
            <SettingsPage
              periodo={periodo}
              theme={theme}
              onThemeChange={setTheme}
              irPara={irPara}
              onRefazerTour={comecarTour}
            />
          )}
        </main>
      </div>

      <button type="button" className="fab" data-tour="novo-lancamento" onClick={() => setCreating(true)} aria-label="Novo lançamento">
        +
      </button>

      <nav className="mobile-nav" aria-label="Seções">
        {nav('', (p) => p.short)}
      </nav>

      {/* O tour fica por cima de tudo, mas não trava nada: ver `Tour.tsx`. */}
      {tour !== null && (
        <Tour
          comecarEm={tour}
          irParaPagina={navigate}
          aoSair={() => setTour(null)}
        />
      )}
      <ConviteDoTour
        carteiraVazia={carteiraVazia}
        aoComecar={comecarTour}
        aoCarregarExemplos={() => {
          api.loadDemo();
          setTour(0);
        }}
      />

      {creating && <NewEntryDialog onClose={() => setCreating(false)} />}
      {editing && <EditEntryDialog entry={editing} onClose={() => setEditing(null)} />}
      {/* Depois do portão: quem ainda não entrou não tem o que ler sobre
          versão nova. */}
      <AvisoDeNovidades />
    </div>
  );
}
