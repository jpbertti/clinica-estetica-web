/**
 * Guarda de cartões, raios e transições (ver DESIGN.md › Cartões e raios e › Movimento).
 * - Cartão é `bg-bg-card` (branco) em todo o app; `bg-white` sólido só no branco que não é
 *   cartão: sobre foto e a bolinha do interruptor (lista BRANCO_DE_PROPOSITO).
 * - Raio vem da escala (`rounded-xl` botão e campo, `rounded-2xl` cartão, `rounded-full` pílula).
 *   Raio avulso (`rounded-[15px]`) só nas telas que ainda vão ser refeitas (RAIO_AVULSO_PENDENTE).
 *   A lista só encolhe: ao refazer uma tela, tire os raios avulsos e apague a linha dela aqui.
 * - Nada de `transition-all`: diga o que anima (`transition`, `transition-colors`, `transition-[width]`).
 * - Fase 6A (guardas antes do redesenho): `rounded-md`/`rounded-lg`, `shadow-sm` e cartão que
 *   sobe no hover (`hover:-translate-y`) só onde já estão. As listas *_PENDENTE são o checklist
 *   da Fase 6B e só encolhem: ao refazer uma tela, tire o padrão antigo e apague a linha dela.
 * - Erro cru (`{e.message}`, `toast.error(e.message)`) não aparece para quem usa: passe pelo
 *   `humanizeError`, que traduz e esconde o detalhe técnico.
 */
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const SRC = path.resolve(__dirname, '..');

function arquivos(dir: string, ext: RegExp): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const p = path.join(dir, nome);
    if (statSync(p).isDirectory()) return arquivos(p, ext);
    return ext.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

const rel = (p: string) => path.relative(SRC, p).split(path.sep).join('/');

function contar(ext: RegExp, re: RegExp): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of arquivos(SRC, ext)) {
    const n = (readFileSync(f, 'utf-8').match(re) ?? []).length;
    if (n) out[rel(f)] = n;
  }
  return out;
}

/** Branco que não é cartão: fica `bg-white`. */
const BRANCO_DE_PROPOSITO: Record<string, number> = {
  'components/ui/Toggle.tsx': 1, // bolinha do interruptor
  'pages/usuario/agenda/AgendaPage.tsx': 1, // selo da clínica no banner, sobre a foto
  'pages/usuario/agenda/DetalhesAgendamentoPage.tsx': 1, // selo de status sobre a foto
  'pages/usuario/perfil/DuasEtapasPage.tsx': 1, // fundo do QR code: o app autenticador precisa do branco para ler
  'features/pagina/QrDaPagina.tsx': 1, // fundo do QR code da página: a câmera precisa do branco para ler
  'pages/publico/OrcamentoPublicoPage.tsx': 1, // fundo do logo da clínica sobre o topo escuro
  'pages/publico/PagarLinkPage.tsx': 1, // fundo do logo da clínica sobre o topo escuro
};

/** Telas ainda no visual antigo. Só pode encolher. */
const RAIO_AVULSO_PENDENTE: Record<string, number> = {
  'components/common/LanguageSwitcher.tsx': 1,
  'features/servicos/AvaliacoesTab.tsx': 1,
  'features/servicos/BuscaServicos.tsx': 1,
  'features/servicos/CartoesServicos.tsx': 2,
  'features/servicos/DetalhesTab.tsx': 2,
  'features/servicos/ProcedimentosTab.tsx': 3,
  'features/servicos/ProfissionaisTab.tsx': 1,
  'pages/landing/LandingNovaPage.tsx': 6,
  'pages/usuario/servicos/ServicoDetalhesPage.tsx': 3,
  'pages/usuario/servicos/ServicosPage.tsx': 2,
};

/** Tabela de colunas só onde não vaza no celular: impressão A4 e o campo de tabela da ficha. */
const TABELA_PERMITIDA: Record<string, number> = {
  'features/anamnese/components/fields/TableField.tsx': 1, // campo "tabela" da ficha, com rolagem própria
  'features/financeiro/FluxoCaixa.tsx': 1, // tabela com os números do gráfico do fluxo (acessibilidade)
  'features/financeiro/ReciboComissaoPrint.tsx': 1, // impressão A4
  'features/orcamentos/OrcamentoPrint.tsx': 1, // impressão A4
  'features/orientacoes/OrientacaoPrint.tsx': 1, // impressão A4
  'features/recibo/ReciboPrint.tsx': 1, // impressão A4
  'features/relatorios/ComissaoPrint.tsx': 1, // impressão A4
  'features/relatorios/RelatorioPrint.tsx': 1, // impressão A4
};

/** Raio fora da escala (`rounded-md` 6px, `rounded-lg` 8px): checklist da Fase 6B. Só pode encolher. */
const RAIO_PEQUENO_PENDENTE: Record<string, number> = {
  'components/admin/PendingAppointmentsCard.tsx': 2,
  'components/agenda/AgendaViews.tsx': 5,
  'components/charts/Graficos.tsx': 1,
  'components/common/ClinicSwitcher.tsx': 1,
  'components/common/CookieConsentBanner.tsx': 2,
  'components/common/ErrorBoundary.tsx': 3,
  'components/common/LanguageSwitcher.tsx': 1,
  'components/common/Loading.tsx': 19,
  'components/dialogs/PaymentDialog.tsx': 5,
  'components/landing/nova/EncaixeDemo.tsx': 1,
  'components/layouts/nav/SideNav.tsx': 3,
  'features/anamnese/components/ProntuarioList.tsx': 1,
  'features/anamnese/components/fields/ChecklistField.tsx': 1,
  'features/anamnese/components/fields/TableField.tsx': 1,
  'features/anamnese/components/fields/YesNoToggle.tsx': 1,
  'features/atendimentos/AppointmentActionsModal.tsx': 3,
  'features/clientes/ListasCliente.tsx': 1,
  'features/clientes/ModaisCliente.tsx': 3,
  'features/fotos/components/FotosList.tsx': 2,
  'features/servicos/BuscaServicos.tsx': 2,
  'features/servicos/CartoesServicos.tsx': 1,
  'features/termos/components/TermosList.tsx': 1,
  'index.css': 2,
  'pages/admin/financeiro/AdminCaixaHistoryPage.tsx': 1,
  'pages/admin/financeiro/AdminCaixaPage.tsx': 3,
  'pages/admin/produtos/AdminProdutosPage.tsx': 4,
  'pages/usuario/agenda/AgendamentoPage.tsx': 3,
  'pages/usuario/agenda/ConfirmacaoAgendamentoPage.tsx': 1,
  'pages/usuario/perfil/AlterarSenhaPage.tsx': 1,
};

/** `shadow-sm`: cartão usa `shadow-card`. Fica só onde a sombra pequena é de propósito. */
const SOMBRA_PEQUENA: Record<string, number> = {
  'components/ui/Toggle.tsx': 1, // bolinha do interruptor
  'pages/admin/lembretes/AdminLembretesPage.tsx': 1, // balão da prévia, imita o WhatsApp
  'features/servicos/DetalhesTab.tsx': 1, // pendente (6B): selo sobre a foto
};

/** Cartão que sobe no hover: checklist da Fase 6B. Só pode encolher. */
const CARTAO_SOBE_PENDENTE: Record<string, number> = {
  'features/servicos/CartoesServicos.tsx': 1,
};

/** Erro cru na tela: só o ErrorBoundary, e só em desenvolvimento (import.meta.env.DEV). */
const ERRO_CRU_PERMITIDO: Record<string, number> = {
  'components/common/ErrorBoundary.tsx': 1,
};

describe('cartões, raios e transições', () => {
  it('nenhuma tabela de colunas nas telas (vaza no celular): use lista em cartão único', () => {
    const achado = contar(/\.tsx$/, /<table\b/g);
    expect(achado, 'Tabela nova? Troque por lista em cartão único (ul divide-y). Impressão A4? Acrescente em TABELA_PERMITIDA.').toEqual(
      TABELA_PERMITIDA,
    );
  });

  it('cartão usa bg-bg-card; bg-white só no branco de propósito', () => {
    const achado = contar(/\.tsx$/, /\bbg-white\b(?![/\w-])/g);
    expect(achado, 'bg-white novo em cartão? Use bg-bg-card. Branco sobre foto? Acrescente em BRANCO_DE_PROPOSITO.').toEqual(
      BRANCO_DE_PROPOSITO,
    );
  });

  it('raio avulso só nas telas pendentes, e a lista só encolhe', () => {
    const achado = contar(/\.tsx$/, /\brounded(?:-[a-z]{1,2})?-\[[^\]]+\]/g);
    expect(
      achado,
      'Use a escala (rounded-xl, rounded-2xl, rounded-full). Tela refeita? Atualize ou apague a linha dela em RAIO_AVULSO_PENDENTE.',
    ).toEqual(RAIO_AVULSO_PENDENTE);
  });

  it('nenhum transition-all', () => {
    const achado = contar(/\.(tsx|css)$/, /\btransition-all\b/g);
    expect(achado, 'Diga o que anima: transition, transition-colors, transition-[width]...').toEqual({});
  });

  it('rounded-md e rounded-lg só nas telas pendentes, e a lista só encolhe', () => {
    const achado = contar(/\.(tsx|css)$/, /\brounded-(?:md|lg)\b/g);
    expect(
      achado,
      'Use a escala: rounded-xl (botão e campo), rounded-2xl (cartão), rounded-full (pílula). Tela refeita? Atualize ou apague a linha em RAIO_PEQUENO_PENDENTE.',
    ).toEqual(RAIO_PEQUENO_PENDENTE);
  });

  it('shadow-sm só onde é de propósito', () => {
    const achado = contar(/\.tsx$/, /\bshadow-sm\b/g);
    expect(achado, 'Cartão usa shadow-card. Sombra pequena de propósito? Acrescente em SOMBRA_PEQUENA.').toEqual(SOMBRA_PEQUENA);
  });

  it('cartão não sobe no hover (hover:-translate-y), e a lista só encolhe', () => {
    const achado = contar(/\.tsx$/, /hover:-translate-y/g);
    expect(achado, 'Hover de cartão é só a sombra (hover:shadow-elev). Tela refeita? Apague a linha em CARTAO_SOBE_PENDENTE.').toEqual(
      CARTAO_SOBE_PENDENTE,
    );
  });

  it('erro cru (e.message) não aparece na tela', () => {
    const achado = contar(
      /\.tsx$/,
      /\{\s*[\w.?]*\b(?:e|err|error|erro)\??\.message\s*\}|toast\.error\(\s*[\w.?]*\b(?:e|err|error|erro)\??\.message/g,
    );
    expect(achado, 'Use humanizeError(e, t(...)): traduz e esconde o detalhe técnico.').toEqual(ERRO_CRU_PERMITIDO);
  });
});
