// Ícones ilustrados (DESIGN.md › Ícones ilustrados): todos do mesmo tamanho, sempre pela mesma peça.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PixIcon } from './MarcaIcons';
import { WhatsAppIcon } from './WhatsAppIcon';
import { createHash } from 'node:crypto';
import { ICONES_SISTEMA_USADOS, TAMANHO_ICONE_SISTEMA, caminhoIconeSistema, iconeSistema } from './IconeSistema';
import { VERSAO_ICONE_SISTEMA } from './versoesIconesSistema';
import { IconeItemLink } from '@/features/linksPagamento/ItensLink';
import { IconeItem } from '@/features/orcamentos/ItensOrcamento';

const RAIZ = path.resolve(__dirname, '../../..');

/** Telas já trocadas e os ícones que o usuário escolheu para cada uma (DESIGN.md › Ícones ilustrados). */
const TELAS: Record<string, string[]> = {
  'src/components/layouts/AdminShell.tsx': [
    'dashboard', 'calendario', 'whatsapp', 'vazio-lista-espera', 'vazio-procedimentos', 'clientes2', 'retorno-cliente',
    'aniversario', 'orcamentos', 'vazio-profissionais', 'produtos', 'caixa-registradora', 'link-pagamento',
    'financeiro', 'relatorios', 'planos-cobrancas', 'configuracao2', 'mais', 'sair', 'insumos',
  ],
  'src/pages/admin/assinatura/IconeFormaPagamento.tsx': ['cartao'],
  'src/components/layouts/ProfissionalShell.tsx': ['adicionar'],
  'src/pages/admin/profissionais/AdminProfissionaisPage.tsx': ['adicionar', 'lapis', 'brilho', 'vazio-pacotes', 'horario-trabalho', 'horario-almoco'],
  'src/pages/admin/profissionais/AdminEditProfissionalPage.tsx': ['brilho', 'vazio-pacotes', 'horario-almoco'],
  'src/components/admin/PendingAppointmentsCard.tsx': ['vazio-agenda', 'calendario-horario', 'calendario'],
  'src/components/agenda/NovoAgendamentoForm.tsx': ['vazio-clientes', 'brilho', 'vazio-pacotes', 'user'],
  'src/features/clientes/ListasCliente.tsx': ['vazio-sacola'],
  'src/features/insumos/RelatorioMargemView.tsx': ['vazio-relatorio'],
  'src/features/termos/components/TermosList.tsx': ['vazio-termos'],
  'src/pages/admin/servicos/AdminServicosPage.tsx': ['vazio-categorias', 'brilho', 'vazio-pacotes', 'excluir'],
  'src/pages/cliente/ClinicasListPage.tsx': ['favorito'],
  'src/pages/usuario/agenda/AgendamentoPage.tsx': ['sem-profissional', 'profissional'],
  'src/pages/usuario/perfil/MinhasFichasPage.tsx': ['vazio-fichas-cliente'],
  'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx': [
    'informacoes', 'relogio', 'ficha-anamnese', 'vazio-fichas-admin', 'antes-depois-fotos', 'orientacao-pos-atendimento',
    'planos-cobrancas', 'duas-etapas', 'trocar-senha', 'nfe', 'procedimentos-2', 'clinicas', 'financeiro',
    'promocao', 'cupom',
  ],
  'src/pages/admin/assinatura/AdminAssinaturaPage.tsx': ['cartao'],
  'src/pages/admin/configuracoes/AdminDetalhesPage.tsx': [
    'wifi', 'carro', 'acessibilidade', 'atendimento-crianca', 'pix', 'cartao', 'dinheiro', 'instagram', 'facebook', 'tiktok',
    'youtube', 'linkedin', 'relogio', 'localizacao',
  ],
  // Formas de pagamento e redes sociais em todo o sistema.
  'src/components/icons/WhatsAppIcon.tsx': ['whatsapp'],
  'src/components/icons/MarcaIcons.tsx': ['pix'],
  'src/features/servicos/DetalhesTab.tsx': [
    'cartao', 'dinheiro', 'instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'wifi', 'carro', 'acessibilidade',
    'atendimento-crianca', 'copiar',
  ],
  'src/pages/admin/configuracoes/AdminDadosClinicaPage.tsx': ['clinicas'],
  'src/pages/admin/configuracoes/AdminNfsePage.tsx': ['nfe', 'informacoes'],
  'src/pages/admin/configuracoes/AdminGerenciadorPromocoesPage.tsx': ['brilho', 'vazio-pacotes'],
  'src/pages/admin/configuracoes/AdminFidelidadePage.tsx': [
    'vazio-fidelidade', 'vazio-movimentos', 'calendario-confirmado', 'produtos', 'vazio-pacotes',
  ],
  'src/pages/admin/configuracoes/AdminPagamentosPage.tsx': ['cartao', 'correto', 'informacoes'],
  'src/pages/admin/configuracoes/AdminTaxasFinanceirasPage.tsx': ['cartao', 'calendario-cancelado', 'desconto'],
  'src/features/linksPagamento/ItensLink.tsx': ['calendario', 'produtos', 'valor-livre'],
  'src/features/orcamentos/ItensOrcamento.tsx': ['produtos', 'brilho', 'vazio-pacotes'],
  'src/features/clientes/iconesAbasFicha.tsx': [
    'informacoes', 'calendario', 'produtos', 'vazio-pacotes', 'orcamentos', 'link-pagamento', 'vazio-avaliacoes', 'historico',
    'minha-evolucao', 'prontuario', 'orientacao-pos-atendimento', 'termo-consentimento', 'vazio-fotos', 'vazio-fidelidade', 'acessos',
  ],
  'src/features/clientes/ObservacoesCliente.tsx': ['lapis'],
  'src/features/financeiro/ComissoesFechamento.tsx': ['correto', 'recibo'],
  'src/features/financeiro/PagarDespesaModal.tsx': ['correto'],
  'src/features/satisfacao/ParaRetornar.tsx': ['correto'],
  'src/components/common/OnboardingChecklist.tsx': ['vazio-procedimentos', 'adicionar-profissional', 'relogio', 'clinicas', 'planos-cobrancas', 'bussula', 'correto'],
  'src/components/admin/CategoriaFormModal.tsx': ['vazio-categorias'],
  'src/pages/admin/BoasVindasPage.tsx': ['brilho', 'bussula'],
  'src/pages/admin/clientes/AdminAddClientePage.tsx': ['email', 'user'],
  'src/features/clientes/ModaisCliente.tsx': ['vazio-pacotes', 'venda-produtos'],
  'src/features/aniversarios/ParabensModal.tsx': ['aniversario'],
  'src/features/agenda/DialogosAgenda.tsx': ['caixa-fechado'],
  'src/components/dialogs/SwitchProfessionalDialog.tsx': ['equipe'],
  'src/components/dialogs/PaymentDialog.tsx': ['venda'],
  'src/pages/admin/agendamentos/AdminListaEsperaPage.tsx': ['calendario-agendar'],
  'src/features/aniversarios/AbaAniversariantes.tsx': ['calendario-agendar', 'presente', 'aniversario'],
  'src/pages/admin/linksPagamento/AdminLinkPagamentoFormPage.tsx': ['valor-livre', 'calendario-agendar', 'link-pagamento'],
  'src/pages/admin/financeiro/AdminCaixaPage.tsx': ['dinheiro', 'cartao', 'entrada', 'saida', 'sangria', 'caixa-fechado', 'caixa-aberto', 'historico', 'caixa-registradora'],
  'src/components/common/ActivityTypeIcon.tsx': [
    'calendario', 'calendario-confirmado', 'calendario-cancelado', 'calendario-reagendamento', 'calendario-horario',
    'lapis', 'venda', 'configuracao2', 'brilho', 'caixa-registradora', 'vazio-profissionais', 'user',
  ],
  'src/features/notificacoes/IconeNotificacao.tsx': [
    'calendario', 'calendario-cancelado', 'calendario-reagendamento', 'calendario-confirmado', 'calendario-horario',
    'brilho', 'vazio-avaliacoes', 'cartao', 'vazio-fidelidade', 'user', 'adicionar-profissional', 'orcamentos',
    'link-pagamento', 'aniversario', 'presente', 'orientacao-pos-atendimento', 'insumos', 'vazio-notificacoes',
  ],
  'src/components/common/NotificationCenter.tsx': ['vazio-notificacoes'],
  'src/pages/admin/financeiro/AdminCaixaHistoryPage.tsx': ['caixa-fechado', 'caixa-aberto', 'historico'],
  'src/pages/admin/dashboard/AdminDashboardPage.tsx': [
    'calendario-agendar', 'brilho', 'adicionar-profissional', 'caixa-registradora', 'relatorios', 'configuracoes',
  ],
  'src/pages/admin/assinatura/AdminEscolherPlanoPage.tsx': ['cartao'],
  'src/pages/usuario/agenda/CheckoutPage.tsx': ['cartao', 'copiar'],
  'src/pages/publico/PagarLinkPage.tsx': ['cartao', 'copiar'],
  // Modelos de ficha, termo e orientação (lista e editor).
  'src/pages/admin/modelos/ModelosTermoPage.tsx': ['termo-consentimento', 'brilho'],
  'src/pages/admin/modelos/ModelosOrientacaoPage.tsx': ['orientacao-pos-atendimento'],
  'src/pages/admin/modelos/ModeloFichaEditorPage.tsx': ['equipe'],
  'src/pages/admin/modelos/ModeloTermoEditorPage.tsx': ['equipe'],
  'src/pages/admin/modelos/ModeloOrientacaoEditorPage.tsx': ['equipe', 'lapis', 'excluir'],
  // Copiar: o mesmo ícone em todas as telas de todos os usuários.
  'src/pages/admin/cupons/AdminCupomPage.tsx': ['copiar', 'copiar-link', 'lapis'],
  'src/pages/admin/linksPagamento/AdminLinkPagamentoPage.tsx': ['copiar-link', 'user'],
  'src/pages/admin/cupons/AdminCuponsPage.tsx': ['copiar'],
  'src/features/clientes/InfoCliente.tsx': ['copiar', 'whatsapp', 'email', 'calendario'],
  'src/features/aniversarios/NascimentoCliente.tsx': ['aniversario'],
  'src/pages/admin/produtos/AdminProdutosPage.tsx': ['adicionar', 'vazio-movimentos', 'vazio-produtos', 'caixa-fechado', 'venda-produtos', 'produtos', 'historico'],
  'src/pages/usuario/perfil/MeusProdutosPage.tsx': ['vazio-produtos'],
  'src/features/modelos/ListaModelosUI.tsx': ['copiar'],
  'src/pages/admin/assinatura/PagamentoCampos.tsx': ['copiar'],
  'src/pages/admin/modelos/ModelosFichaPage.tsx': ['ficha-anamnese', 'copiar'],
  'src/pages/admin/orcamentos/AdminOrcamentoPage.tsx': ['copiar', 'copiar-link', 'vazio-pacotes'],
  'src/pages/admin/relatorios/AdminRelatoriosPage.tsx': [
    'relatorio-financeiro', 'comissao-atendimentos', 'comissao-produtos', 'cupom', 'relogio', 'venda-produtos',
    'venda-servico', 'orcamentos', 'desempenho-operacional', 'clientes2', 'faturamento', 'calendario', 'produtos',
    'calendario-confirmado', 'ticket-medio',
  ],
  // Confirmação inteligente (13.6).
  'src/features/confirmacao/ContatoCliente.tsx': ['telefone', 'whatsapp'],
  'src/features/confirmacao/ResumoSemConfirmacao.tsx': ['calendario-horario', 'calendario-confirmado', 'calendario-cancelado'],
  'src/features/confirmacao/EsperaParaHorarioModal.tsx': ['calendario-cancelado', 'lista-espera', 'calendario-agendar'],
  'src/components/common/UserNotificationsModal.tsx': ['calendario-confirmado'],
  'src/pages/usuario/agenda/AgendaPage.tsx': ['calendario-confirmado', 'clinicas', 'profissional'],
  'src/pages/admin/lembretes/AdminLembretesPage.tsx': ['calendario-confirmado', 'informacoes'],
  // Cliente › menu de baixo e lateral (24/12).
  'src/components/layouts/UsuarioShell.tsx': ['clinicas', 'calendario-agendar', 'user'],
  // Cliente › Perfil (24/12).
  // Cliente (24/12, segunda lista)
  'src/pages/usuario/servicos/ServicoDetalhesPage.tsx': ['dinheiro', 'relogio'],
  'src/pages/usuario/servicos/PacoteDetalhesPage.tsx': ['brilho', 'dinheiro', 'sessoes', 'correto'],
  'src/pages/usuario/agenda/ConfirmacaoAgendamentoPage.tsx': ['brilho', 'calendario', 'relogio'],
  'src/pages/usuario/servicos/PacoteConfirmacaoPage.tsx': ['sem-profissional', 'brilho'],
  'src/pages/usuario/servicos/PacoteSessaoSelecaoPage.tsx': ['brilho'],
  'src/features/cuponsClinica/CampoCupom.tsx': ['cupom'],
  'src/pages/usuario/agenda/DetalhesAgendamentoPage.tsx': ['calendario', 'localizacao', 'telefone', 'cartao'],
  'src/pages/usuario/perfil/MeusPacotesPage.tsx': ['vazio-pacotes', 'cartao', 'cancelar'],
  'src/pages/usuario/perfil/AjudaSuportePage.tsx': ['bussula', 'informacoes', 'calendario', 'planos-cobrancas', 'venda-servico', 'email'],
  'src/pages/usuario/perfil/PerfilPage.tsx': ['lapis', 'sair', 'excluir', 'download', 'duas-etapas', 'trocar-senha', 'clinicas', 'suporte', 'vazio-avaliacoes', 'orcamentos', 'orientacao-pos-atendimento', 'minha-evolucao', 'antes-depois-fotos', 'termo-consentimento', 'vazio-fichas-cliente', 'vazio-fidelidade', 'vazio-pacotes', 'venda-produtos', 'user', 'email', 'telefone', 'aniversario', 'documento', 'calendario-confirmado'],
  // Prints de 24/12: ícones de tela que já tinham desenho.
  'src/features/biblioteca/EscolherFotoBiblioteca.tsx': ['antes-depois-fotos', 'vazio-fotos'],
  'src/pages/admin/servicos/AdminAddEditPacotePage.tsx': ['vazio-pacotes'],
  'src/components/common/RemoverFoto.tsx': ['excluir'],
  'src/pages/admin/clientes/AdminImportarClientesPage.tsx': ['informacoes'],
  'src/features/evolucao/EvolucoesLista.tsx': ['minha-evolucao'],
  'src/features/linhaTempo/LinhaDoTempo.tsx': ['minha-evolucao', 'vazio-fotos'],
  'src/features/orientacoes/OrientacoesCliente.tsx': ['orientacao-pos-atendimento'],
  'src/pages/admin/clientes/EvolucaoPage.tsx': ['vazio-fotos'],
  'src/features/agenda/AgendaControles.tsx': ['equipe'],
  'src/components/agenda/AgendaViews.tsx': ['calendario-reagendamento', 'profissional-troca', 'dinheiro', 'copiar-link', 'ficha-anamnese', 'termo-consentimento', 'antes-depois-fotos', 'minha-evolucao', 'nfe', 'user'],
  'src/pages/admin/retornos/AdminRetornosPage.tsx': ['vazio-notificacoes', 'calendario-agendar'],
  'src/features/orcamentos/EscolherCliente.tsx': ['user'],
  'src/pages/admin/cupons/AdminCupomFormPage.tsx': ['cupom'],
  'src/features/cuponsClinica/CupomNoCaixa.tsx': ['cupom'],
  'src/features/financeiro/ResultadoMes.tsx': ['download'],
  'src/pages/admin/clientes/FotoSessaoPage.tsx': ['lapis'],
  'src/pages/admin/dashboard/AdminAtividadeDetalhesPage.tsx': ['calendario-horario', 'user'],
  'src/pages/admin/profissionais/AdminVincularServicosPage.tsx': ['brilho'],
};
const PASTA = path.join(RAIZ, 'public/icons/icones-sistema');

/** Largura e altura de um AVIF (caixa `ispe` da imagem principal). */
function tamanhoAvif(arquivo: string): { w: number; h: number } {
  const b = readFileSync(arquivo);
  if (b.toString('ascii', 4, 8) !== 'ftyp' || b.toString('ascii', 8, 12) !== 'avif') throw new Error('não é AVIF');
  const i = b.indexOf('ispe');
  if (i < 0) throw new Error('AVIF sem ispe');
  return { w: b.readUInt32BE(i + 8), h: b.readUInt32BE(i + 12) };
}

/** O AVIF guarda a transparência num segundo quadro (alfa, `auxl`): sem ele o fundo sai preto. */
const temAlfa = (arquivo: string) => readFileSync(arquivo).toString('latin1').includes('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha');

function arquivosDo(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? arquivosDo(p) : [p];
  });
}

describe('ícones ilustrados: mesmo tamanho', () => {
  it('todo arquivo da biblioteca do sistema é AVIF de 256×256 com transparência (saiu do padronizar-icone.sh)', () => {
    const arquivos = readdirSync(PASTA);
    expect(arquivos.filter((n) => !n.endsWith('.avif'))).toEqual([]);
    for (const nome of arquivos) {
      expect(tamanhoAvif(path.join(PASTA, nome)), nome).toEqual({ w: 256, h: 256 });
      expect(temAlfa(path.join(PASTA, nome)), nome).toBe(true);
      // Formato mais leve: nenhum passa de 30 KB.
      expect(statSync(path.join(PASTA, nome)).size, nome).toBeLessThan(30_000);
    }
  });

  it('a peça trava um tamanho só, mesmo que a tela peça outro', () => {
    const Icone = iconeSistema('clientes2');
    for (const pedido of ['h-4 w-4', 'h-5 w-5', 'h-10 w-10', 'relative h-5 w-5 shrink-0']) {
      const { container, unmount } = render(<Icone className={pedido} />);
      const classes = container.querySelector('img')!.className.split(' ');
      for (const c of TAMANHO_ICONE_SISTEMA.split(' ')) expect(classes, pedido).toContain(c);
      expect(classes.filter((c) => /^(h|w|size)-/.test(c)), pedido).toEqual(['h-7', 'w-7']);
      unmount();
    }
  });

  it('o copiar é o único um pouco menor (24px), a pedido, e também trava o tamanho', () => {
    const Copiar = iconeSistema('copiar');
    for (const pedido of ['h-4 w-4', 'h-10 w-10']) {
      const { container, unmount } = render(<Copiar className={pedido} />);
      const classes = container.querySelector('img')!.className.split(' ');
      expect(classes.filter((c) => /^(h|w|size)-/.test(c)), pedido).toEqual(['h-6', 'w-6']);
      unmount();
    }
    for (const nome of ICONES_SISTEMA_USADOS.filter((n) => n !== 'copiar')) {
      const Icone = iconeSistema(nome);
      const { container, unmount } = render(<Icone />);
      expect(container.querySelector('img')!.className, nome).toContain('h-7 w-7');
      unmount();
    }
  });

  it('o link de pagamento copia o link com o copiar-link (não com o Link2)', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/linksPagamento/AdminLinkPagamentoPage.tsx'), 'utf8');
    expect(fonte).not.toMatch(/import \{[^}]*\bLink2\b[^}]*\} from 'lucide-react'/);
  });

  it('ninguém usa a biblioteca do sistema sem a peça (nem <img> direto, nem tamanho próprio)', () => {
    const fora = arquivosDo(path.join(RAIZ, 'src'))
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.endsWith(path.join('icons', 'IconeSistema.tsx')))
      .filter((f) => readFileSync(f, 'utf8').includes('icones-sistema/'))
      .map((f) => path.relative(RAIZ, f));
    expect(fora, 'use iconeSistema(...) de components/icons/IconeSistema').toEqual([]);
  });
});

describe('IconeSistema', () => {
  it('todo ícone usado existe em public/icons/icones-sistema', () => {
    for (const nome of ICONES_SISTEMA_USADOS) {
      expect(existsSync(path.join(RAIZ, 'public', caminhoIconeSistema(nome).split('?')[0])), nome).toBe(true);
    }
  });

  it('desenha a imagem sem texto para leitor de tela', () => {
    const Icone = iconeSistema('clientes2');
    const { container } = render(<Icone className="h-5 w-5" />);
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe(`/icons/icones-sistema/clientes2.avif?v=${VERSAO_ICONE_SISTEMA['clientes2']}`);
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('aria-hidden')).toBe('true');
  });

  it('menu lateral, "Mais" e barra de baixo do admin usam os ícones combinados', () => {
    const shell = readFileSync(path.join(RAIZ, 'src/components/layouts/AdminShell.tsx'), 'utf8');
    for (const nome of TELAS['src/components/layouts/AdminShell.tsx']) expect(shell, nome).toContain(`iconeSistema('${nome}')`);
    expect(shell).toContain('abas={[PAINEL, AGENDA, CLIENTES, CAIXA]}');
    expect(shell).not.toMatch(/LayoutDashboard|CalendarDays|DollarSign/);
  });

  it('cada tela trocada usa os ícones combinados com o usuário, e todo ícone usado está numa tela', () => {
    for (const [arquivo, nomes] of Object.entries(TELAS)) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      for (const nome of nomes) expect(fonte, `${arquivo}: ${nome}`).toContain(`iconeSistema('${nome}'`);
    }
    const emAlgumaTela = new Set(Object.values(TELAS).flat());
    for (const nome of ICONES_SISTEMA_USADOS) expect(emAlgumaTela.has(nome), nome).toBe(true);
  });

  it('Cupons sai das sub-abas do Caixa e vai para as Configurações, junto de Promoções e Fidelidade', () => {
    const shell = readFileSync(path.join(RAIZ, 'src/components/layouts/AdminShell.tsx'), 'utf8');
    expect(shell).not.toContain("'/admin/cupons'");
    const config = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx'), 'utf8');
    const grupo = config.slice(config.indexOf("grupo={t('configuracoes.grpClients')}"));
    const fimGrupo = grupo.slice(0, grupo.indexOf('</MenuList>'));
    for (const rota of ['/admin/promocoes', '/admin/fidelidade', '/admin/cupons']) expect(fimGrupo, rota).toContain(`navigate('${rota}')`);
  });

  it('Configurações do admin: os 16 atalhos ilustrados, nenhum de traço', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx'), 'utf8');
    for (const tracoQueSai of ['Info', 'Clock', 'FileText', 'FileSignature', 'Images', 'HeartPulse', 'CreditCard', 'ShieldCheck', 'KeyRound', 'FileCheck2', 'Gift', 'Building2', 'DollarSign', 'Receipt', 'Tag']) {
      expect(fonte, tracoQueSai).not.toMatch(new RegExp(`<${tracoQueSai} />`));
    }
    expect(fonte).not.toMatch(/from 'lucide-react'/);
  });

  it('Assinatura do admin: a forma de pagamento atual no resumo e em cada cobrança', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/assinatura/AdminAssinaturaPage.tsx'), 'utf8');
    expect(fonte).toContain('<IconeFormaPagamento forma={assinatura?.formaPagamento} />');
    expect(fonte).toContain('<IconeFormaPagamento forma={f.formaPagamento} />');
    expect(fonte).not.toMatch(/<CreditCard \/>/);
  });

  it('Relatórios do admin: os 10 relatórios e os 6 cartões de resumo ilustrados', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/relatorios/AdminRelatoriosPage.tsx'), 'utf8');
    const lista = fonte.slice(fonte.indexOf('const REPORTS'), fonte.indexOf('];', fonte.indexOf('const REPORTS')));
    for (const tracoQueSai of ['Wallet', 'PiggyBank', 'ShoppingBag', 'Ticket', 'Clock', 'Users', 'BarChart3', 'FileText', 'Activity']) {
      expect(lista, tracoQueSai).not.toMatch(new RegExp(`icon: ${tracoQueSai} }`));
    }
    expect(lista).toMatch(/icon: Desempenho }/);
    // O relatório de clientes usa o clientes2.
    expect(lista).toMatch(/adminRelatorios\.cli\.title'.*icon: Clientes2 }/);
    // Cartões de resumo: cada título com o seu ícone.
    const resumo: [string, string][] = [
      ["adminRelatorios.sum.totalRevenue", 'Faturamento'],
      ["painel.revenueProc", 'Calendario'],
      ["painel.revenueProd", 'Produtos'],
      ["profissional.rel.appointments", 'CalendarioConfirmado'],
      ["adminRelatorios.sum.avgTicket", 'TicketMedio'],
      ["adminRelatorios.sum.newClients", 'Clientes2'],
    ];
    for (const [titulo, icone] of resumo) {
      expect(fonte, titulo).toMatch(new RegExp(`title=\\{t\\('${titulo.replace(/\./g, '\\.')}'\\)\\}\\s*value=\\{[^}]*\\}\\s*icon=\\{<${icone} />\\}`));
    }
    expect(fonte).not.toMatch(/import \{[^}]*\b(DollarSign|CalendarDays|ShoppingBag|Wallet|Users)\b[^}]*\} from 'lucide-react'/);
  });

  it('Detalhes da clínica: comodidades, formas de pagamento, redes e atalhos ilustrados', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminDetalhesPage.tsx'), 'utf8');
    // Do lucide ficam só o @ (rede sem ícone) e a lixeira; o + é o adicionar e o Pix de traço sai.
    expect(fonte).toMatch(/import \{ AtSign, Trash2 \} from 'lucide-react';/);
    expect(fonte).not.toMatch(/PixIcon|MarcaIcons/);
  });

  it('WhatsApp e Pix são o ícone ilustrado em todo lugar que usa a peça', () => {
    const { container } = render(<><WhatsAppIcon className="h-4 w-4" /><PixIcon className="h-5 w-5" /></>);
    const imgs = container.querySelectorAll('img[data-icone-sistema]');
    expect([...imgs].map((i) => i.getAttribute('data-icone-sistema'))).toEqual(['whatsapp', 'pix']);
    expect(container.querySelector('svg')).toBeNull();
  });

  it('cartão e dinheiro de traço saem de onde representam a forma de pagamento', () => {
    const semTraco: Record<string, string[]> = {
      'src/features/servicos/DetalhesTab.tsx': ['CreditCard', 'Instagram', 'Facebook', 'Music2', 'Youtube', 'Linkedin'],
      'src/pages/admin/configuracoes/AdminPagamentosPage.tsx': ['CreditCard'],
      'src/pages/admin/configuracoes/AdminTaxasFinanceirasPage.tsx': ['CreditCard'],
      'src/pages/admin/financeiro/AdminCaixaPage.tsx': ['CreditCard', 'Banknote'],
      'src/pages/admin/assinatura/AdminAssinaturaPage.tsx': ['CreditCard'],
      'src/pages/usuario/agenda/CheckoutPage.tsx': ['CreditCard'],
      'src/pages/publico/PagarLinkPage.tsx': ['CreditCard'],
    };
    for (const [arquivo, nomes] of Object.entries(semTraco)) {
      const lucide = readFileSync(path.join(RAIZ, arquivo), 'utf8').match(/import \{([^}]*)\} from 'lucide-react'/)?.[1] ?? '';
      for (const nome of nomes) expect(lucide, `${arquivo}: ${nome}`).not.toMatch(new RegExp(`\\b${nome}\\b`));
    }
  });

  it('Configurações (Dados, Pagamento online, Taxas, NFS-e, Promoções, Fidelidade) e comodidades do cliente', () => {
    const ler = (a: string) => readFileSync(path.join(RAIZ, a), 'utf8');
    const C = 'src/pages/admin/configuracoes/';
    // Trechos de traço que saem, um por item combinado.
    const saem: Record<string, RegExp[]> = {
      'src/features/servicos/DetalhesTab.tsx': [/icon: Wifi \}/, /icon: Car \}/, /icon: Accessibility \}/, /icon: Baby \}/],
      [`${C}AdminDadosClinicaPage.tsx`]: [/<Building2 className="h-8 w-8" \/>/],
      [`${C}AdminPagamentosPage.tsx`]: [/icone=\{<Wallet \/>\}/],
      [`${C}AdminTaxasFinanceirasPage.tsx`]: [/icone=\{<Layers \/>\}/, /icone=\{<CalendarX \/>\}/],
      [`${C}AdminNfsePage.tsx`]: [/icone=\{<FileCheck2 \/>\}\s*titulo=\{t\('nfse.active'\)\}/],
      [`${C}AdminGerenciadorPromocoesPage.tsx`]: [/<Sparkles /, /<Layers /],
      [`${C}AdminFidelidadePage.tsx`]: [/<Coins \/>/, /<Wallet \/>/, /<CalendarCheck \/>/, /<ShoppingBag \/>/, /<Package \/>/],
    };
    for (const [arquivo, trechos] of Object.entries(saem)) {
      const fonte = ler(arquivo);
      for (const r of trechos) expect(fonte, `${arquivo}: ${r}`).not.toMatch(r);
    }
    // Pagamento online ativo usa o cartão; o desconto máximo usa o desconto.
    expect(ler(`${C}AdminPagamentosPage.tsx`)).toMatch(/icone=\{<Cartao \/>\}\s*titulo=\{t\('gatewayPagamento.active'\)\}/);
    expect(ler(`${C}AdminTaxasFinanceirasPage.tsx`)).toMatch(/icone=\{<Desconto \/>\}/);
    expect(ler(`${C}AdminTaxasFinanceirasPage.tsx`)).not.toMatch(/BadgePercent/);
  });

  it('clientes2 em todo o sistema: o clientes antigo não é usado em nenhuma tela', () => {
    expect(ICONES_SISTEMA_USADOS).not.toContain('clientes' as never);
    const usam = arquivosDo(path.join(RAIZ, 'src'))
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f))
      .filter((f) => /iconeSistema\(['"]clientes['"]\)/.test(readFileSync(f, 'utf8')));
    expect(usam).toEqual([]);
  });

  it('Lista de espera (Encaixar) e Aniversários (Agendar, Presente de aniversário) ilustrados', () => {
    const lista = readFileSync(path.join(RAIZ, 'src/pages/admin/agendamentos/AdminListaEsperaPage.tsx'), 'utf8');
    expect(lista).toMatch(/leftIcon=\{<CalendarioAgendar \/>\}[^>]*onClick=\{\(\) => encaixar\(i\)\}/);
    expect(lista).not.toMatch(/CalendarPlus/);
    const aniv = readFileSync(path.join(RAIZ, 'src/features/aniversarios/AbaAniversariantes.tsx'), 'utf8');
    expect(aniv).toMatch(/leftIcon=\{<CalendarioAgendar \/>\} onClick=\{\(\) => agendar\(a\)\}/);
    expect(aniv).toMatch(/leftIcon=\{<Presente \/>\} onClick=\{\(\) => setPresenteAberto\(true\)\}/);
    expect(aniv).not.toMatch(/CalendarPlus/);
  });

  it('Ficha do cliente: cada aba com o seu ícone ilustrado, nenhum de traço', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/clientes/AdminDetalhesClientePage.tsx'), 'utf8');
    const abas: [string, string][] = [
      ['info', 'Informacoes'], ['agendamentos', 'Calendario'], ['produtos', 'Produtos'], ['pacotes', 'Pacotes'],
      ['orcamentos', 'Orcamentos'], ['links', 'LinkPagamento'], ['avaliacoes', 'Avaliacoes'], ['linha', 'LinhaTempo'],
      ['prontuario', 'Prontuario'], ['evolucoes', 'Evolucao'], ['orientacoes', 'Orientacoes'], ['termos', 'Termos'],
      ['fotos', 'Fotos'], ['fidelidade', 'Fidelidade'], ['acessos', 'Acessos'],
    ];
    for (const [id, icone] of abas) {
      expect(fonte, id).toMatch(new RegExp(`id: '${id}'( as const)?, label: [^,]+, icon: <${icone} /> }`));
    }
    expect(fonte).not.toMatch(/from 'lucide-react'/);
  });

  it('Ficha › Informações: editar as observações da clínica com o lapis; aba Linha do tempo com historico', () => {
    const obs = readFileSync(path.join(RAIZ, 'src/features/clientes/ObservacoesCliente.tsx'), 'utf8');
    expect(obs).toMatch(/leftIcon=\{<Lapis \/>\} onClick=\{abrir\}/);
    expect(obs).not.toMatch(/Pencil/);
    const abas = readFileSync(path.join(RAIZ, 'src/features/clientes/iconesAbasFicha.tsx'), 'utf8');
    expect(abas).toContain("export const LinhaTempo = iconeSistema('historico');");
  });

  it('Janelas: o ícone do título ilustrado (aprovados em 24/12)', () => {
    const casos: [string, string, string][] = [
      ["src/components/dialogs/PaymentDialog.tsx", "icon={<Venda />}", "icon={<Receipt className=\"h-6 w-6\" />}"],
      ["src/components/dialogs/SwitchProfessionalDialog.tsx", "icon={<Equipe />}", "icon={<Users className=\"h-6 w-6\" />}"],
      ["src/features/agenda/DialogosAgenda.tsx", "icon={<CaixaFechado />}", "icon={<Lock className=\"h-5 w-5\" />}"],
      ["src/features/aniversarios/ParabensModal.tsx", "icon={<Aniversario />}", "icon={<PartyPopper className=\"h-5 w-5\" />}"],
      ["src/pages/admin/financeiro/AdminCaixaHistoryPage.tsx", "icon={<Historico />}", "icon={<History className=\"h-5 w-5\" />}"],
      ["src/pages/admin/financeiro/AdminCaixaPage.tsx", "icon={icon ?? <CaixaRegistradora />}", "icon={icon ?? <Wallet className=\"h-5 w-5\" />}"],
      ["src/features/clientes/ModaisCliente.tsx", "icon={<Pacotes />}", "icon={<Layers className=\"h-5 w-5\" />}"],
      ["src/features/clientes/ModaisCliente.tsx", "icon={<VendaProdutos />}", "icon={<ShoppingBag className=\"h-5 w-5\" />}"],
      ["src/pages/admin/clientes/AdminAddClientePage.tsx", "icon={<Email />}", "icon={<MailCheck className=\"h-6 w-6\" />}"],
      ["src/components/admin/PendingAppointmentsCard.tsx", "icon={<CalendarioHorario />}", "icon={<CalendarClock className=\"h-5 w-5\" />}"],
      ["src/pages/admin/BoasVindasPage.tsx", "icon={<Brilho />}", "icon={<Sparkles />}"],
      ["src/pages/admin/produtos/AdminProdutosPage.tsx", "icon={<CaixaFechado />}", "icon={<Lock className=\"h-5 w-5\" />}"],
      ["src/pages/admin/produtos/AdminProdutosPage.tsx", "icon={<VendaProdutos />}", "icon={<ShoppingBag className=\"h-5 w-5\" />}"],
      ["src/components/admin/CategoriaFormModal.tsx", "icon={<VazioCategorias />}", "icon={<Folder className=\"h-5 w-5\" />}"],
    ];
    for (const [arquivo, novo, antigo] of casos) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      expect(fonte, arquivo).toContain(novo);
      expect(fonte, arquivo).not.toContain(antigo);
    }
  });

  it('Primeiros passos: cada passo com o ícone ilustrado e o feito com correto', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/components/common/OnboardingChecklist.tsx'), 'utf8');
    const passos: [string, string][] = [
      ['service', 'Servicos'], ['prof', 'Equipe'], ['hours', 'Horarios'], ['identity', 'Clinica'], ['pay', 'Pagamento'], ['guide', 'Guia'],
    ];
    for (const [id, icone] of passos) expect(fonte, id).toMatch(new RegExp(`id: '${id}',[^}]*Icon: ${icone} }`));
    expect(fonte).toContain('icone={p.feito ? <Correto /> : <p.Icon />}');
    expect(fonte).toMatch(/import \{ X \} from 'lucide-react';/);
  });

  it('Concluído com correto: fechar comissão, pagar despesa, resolver retorno e chave do pagamento online', () => {
    const casos: [string, string[]][] = [
      ['src/features/financeiro/ComissoesFechamento.tsx', ['leftIcon={<Correto />} onClick={() => setFechando(true)}', 'icon={<Correto />}']],
      ['src/features/financeiro/PagarDespesaModal.tsx', ['icon={<Correto />}']],
      ['src/features/satisfacao/ParaRetornar.tsx', ['leftIcon={<Correto />} onClick={() => setResolvendo(l)}', 'icon={<Correto />}']],
      ['src/pages/admin/configuracoes/AdminPagamentosPage.tsx', ['<Correto />']],
    ];
    for (const [arquivo, trechos] of casos) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      for (const trecho of trechos) expect(fonte, arquivo).toContain(trecho);
      expect(fonte, arquivo).not.toMatch(/CheckCircle2/);
    }
  });

  it('Prints de 24/12: as escolhas do usuário (fotos, menu da agenda, links, fichas, produtos e recibo)', () => {
    const casos: [string, string[]][] = [
      ['src/features/biblioteca/EscolherFotoBiblioteca.tsx', ["iconeSistema('vazio-fotos')", 'icon={<VazioFotos']],
      ['src/features/linhaTempo/LinhaDoTempo.tsx', ['foto: <VazioFotos']],
      ['src/pages/admin/clientes/EvolucaoPage.tsx', ["iconeSistema('vazio-fotos')"]],
      ['src/components/agenda/AgendaViews.tsx', [
        "iconeSistema('calendario-reagendamento', { tamanho: 'menu' })",
        "iconeSistema('profissional-troca', { tamanho: 'menu' })",
        "iconeSistema('copiar-link', { tamanho: 'menu' })",
        "iconeSistema('ficha-anamnese', { tamanho: 'menu' })",
      ]],
      ['src/pages/admin/orcamentos/AdminOrcamentoPage.tsx', ['leftIcon={<CopiarLink']],
      ['src/pages/admin/linksPagamento/AdminLinkPagamentoFormPage.tsx', ['leftIcon={<LinkPagamento']],
      ['src/pages/admin/modelos/ModelosFichaPage.tsx', ["iconeSistema('ficha-anamnese')"]],
      ['src/pages/admin/produtos/AdminProdutosPage.tsx', ['icone={<Produtos />}', 'leftIcon={<VendaProdutos']],
      ['src/features/financeiro/ComissoesFechamento.tsx', ["iconeSistema('recibo')", 'leftIcon={<Recibo']],
    ];
    for (const [arquivo, trechos] of casos) {
      const fonte = readFileSync(path.join(RAIZ, arquivo), 'utf8');
      for (const trecho of trechos) expect(fonte, arquivo).toContain(trecho);
    }
  });

  it('Caixa fechado (tela e histórico) com caixa-fechado', () => {
    const caixa = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
    const fechado = caixa.slice(caixa.indexOf('function ClosedState'), caixa.indexOf('type DetailKind'));
    expect(fechado).toMatch(/icon=\{<CaixaFechado \/>\}/);
    const hist = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaHistoryPage.tsx'), 'utf8');
    expect(hist).toMatch(/\{isFechado \? <CaixaFechado \/> :/);
  });

  it('Caixa aberto: Abrir caixa (botão e modal), Reabrir (botão e confirmação) e caixa aberto no histórico com caixa-aberto', () => {
    const caixa = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
    expect(caixa).not.toMatch(/LockOpen/);
    expect(caixa).toMatch(/leftIcon=\{<CaixaAberto \/>\} onClick=\{onOpen\}/);
    expect(caixa).toMatch(/ icon=\{<CaixaAberto \/>\}/);
    const hist = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaHistoryPage.tsx'), 'utf8');
    expect(hist).not.toMatch(/LockOpen/);
    expect(hist).toMatch(/\{isFechado \? <CaixaFechado \/> : <CaixaAberto \/>\}/);
    expect(hist).toMatch(/leftIcon=\{<CaixaAberto \/>\} onClick=\{\(\) => setReopenTarget\(c\)\}/);
    const confirmar = hist.slice(hist.indexOf('open={!!reopenTarget}'));
    expect(confirmar).toMatch(/icon=\{<CaixaAberto \/>\}/);
  });

  it('sino do topo é o vazio-notificacoes e segue com a bolinha de quantidade', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/components/common/NotificationCenter.tsx'), 'utf8');
    expect(fonte).not.toMatch(/\bBell\b/);
    expect(fonte).toMatch(/<Sino \/>/);
    expect(fonte).toMatch(/\{total > 0 && \(/);
    expect(fonte).toMatch(/total > 99 \? '99\+' : total/);
  });

  it('o endereço de cada ícone leva a versão do arquivo: trocou o desenho, o navegador busca o novo na hora', () => {
    const pasta = path.join(RAIZ, 'public/icons/icones-sistema');
    for (const arquivo of readdirSync(pasta)) {
      const nome = arquivo.replace(/\.avif$/, '');
      const hash = createHash('md5').update(readFileSync(path.join(pasta, arquivo))).digest('hex').slice(0, 8);
      expect(VERSAO_ICONE_SISTEMA[nome], `${nome}: rode node scripts/icones/versoes.mjs`).toBe(hash);
    }
    expect(Object.keys(VERSAO_ICONE_SISTEMA).length).toBe(readdirSync(pasta).length);
    expect(caminhoIconeSistema('relatorios')).toBe(`/icons/icones-sistema/relatorios.avif?v=${VERSAO_ICONE_SISTEMA['relatorios']}`);
    const script = readFileSync(path.join(RAIZ, 'scripts/icones/padronizar-icone.sh'), 'utf8');
    expect(script).toMatch(/versoes\.mjs/);
  });

  it('Meu plano do Painel com a forma de pagamento atual; Configurações do menu lateral com configuracao2', () => {
    const atalho = readFileSync(path.join(RAIZ, 'src/components/common/AtalhoMeuPlano.tsx'), 'utf8');
    expect(atalho).toContain('icone={<IconeFormaPagamento forma={assinatura?.formaPagamento} />}');
    expect(atalho).not.toMatch(/lucide-react/);
    const shell = readFileSync(path.join(RAIZ, 'src/components/layouts/AdminShell.tsx'), 'utf8');
    expect(shell).toMatch(/config: iconeSistema\('configuracao2'\)/);
  });

  it('Caixa: os botões do histórico usam historico', () => {
    const caixa = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
    expect(caixa).not.toMatch(/\bHistory\b/);
    expect(caixa.match(/<Historico \/>/g)?.length).toBe(3);
  });

  it('todo botão de adicionar (+) usa o adicionar, em todos os perfis; só os controles de quantidade (– e +) seguem de traço', () => {
    const QUANTIDADE = [
      'src/pages/admin/linksPagamento/AdminLinkPagamentoFormPage.tsx',
      'src/pages/admin/orcamentos/AdminOrcamentoFormPage.tsx',
      'src/pages/admin/produtos/AdminProdutosPage.tsx',
    ];
    const arquivos = arquivosDo(path.join(RAIZ, 'src')).filter((f) => f.endsWith('.tsx') && !/\.test\./.test(f));
    let comAdicionar = 0;
    for (const f of arquivos) {
      const rel = path.relative(RAIZ, f).split(path.sep).join('/');
      const fonte = readFileSync(f, 'utf8');
      const mais = fonte.match(/<Plus\b/g)?.length ?? 0;
      if (QUANTIDADE.includes(rel)) {
        expect(mais, rel).toBe(1);
        expect(fonte, rel).toMatch(/<Minus\b/);
      } else {
        expect(mais, rel).toBe(0);
      }
      if (fonte.includes("iconeSistema('adicionar')")) comAdicionar += 1;
    }
    expect(comAdicionar).toBeGreaterThanOrEqual(30);
    const fab = readFileSync(path.join(RAIZ, 'src/components/layouts/ProfissionalShell.tsx'), 'utf8');
    expect(fab).toMatch(/<Adicionar \/>/);
  });

  it('o + fica sempre sobre fundo verde: botões de adicionar no estilo principal e o botão redondo verde', () => {
    const arquivos = arquivosDo(path.join(RAIZ, 'src')).filter((f) => f.endsWith('.tsx') && !/\.test\./.test(f));
    for (const f of arquivos) {
      const rel = path.relative(RAIZ, f).split(path.sep).join('/');
      const fonte = readFileSync(f, 'utf8');
      if (!fonte.includes('<Adicionar />')) continue;
      // cada <Button ...> que leva o adicionar não pode ter variante clara
      for (const m of fonte.matchAll(/<Button\b([^>]|=>)*?leftIcon=\{<Adicionar \/>\}([^>]|=>)*?>/g)) {
        expect(m[0], rel).not.toMatch(/variant="(outline|text|ghost|cancel|danger)"/);
      }
      // nada de + solto em link de texto
      expect(fonte.match(/<Adicionar \/>/g)?.length, rel).toBe(
        (fonte.match(/leftIcon=\{<Adicionar \/>\}/g)?.length ?? 0) + (rel.endsWith('ProfissionalShell.tsx') ? 1 : 0),
      );
    }
    const fab = readFileSync(path.join(RAIZ, 'src/components/layouts/ProfissionalShell.tsx'), 'utf8');
    expect(fab).toMatch(/rounded-full bg-primary/);
  });

  it('Detalhes da clínica: Endereço e contato abre os Dados já no endereço, e o voltar retorna aos Detalhes', () => {
    const detalhes = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminDetalhesPage.tsx'), 'utf8');
    expect(detalhes).toMatch(/navigate\('\/admin\/configuracoes\/dados', \{ state: \{ voltar: '\/admin\/configuracoes\/detalhes', foco: 'endereco' \} \}\)/);
    const dados = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminDadosClinicaPage.tsx'), 'utf8');
    expect(dados).toMatch(/<section id="endereco" ref=\{enderecoRef\}/);
    expect(dados).toMatch(/foco === 'endereco'/);
    expect(dados).toMatch(/scrollIntoView/);
  });

  it('Painel: ações rápidas ilustradas e, no celular, indicadores > primeiros passos com as ações rápidas', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/dashboard/AdminDashboardPage.tsx'), 'utf8');
    const acoes: [string, string][] = [
      ['painel.newAppointment', 'CalendarioAgendar'], ['painel.newProcedure', 'Brilho'], ['painel.newProfessional', 'AdicionarProfissional'],
      ['painel.viewCash', 'CaixaRegistradora'], ['painel.viewReports', 'Relatorios'], ['navegacao.configuracoes', 'Configuracoes'],
    ];
    for (const [titulo, icone] of acoes) {
      expect(fonte, titulo).toMatch(new RegExp(`<ActionTile icon=\\{<${icone} />\\} title=\\{t\\('${titulo.replace('.', '\\.')}'\\)\\}`));
    }
    expect(fonte).not.toMatch(/\b(CalendarPlus|UserPlus|BarChart3)\b/);
    const ordem = (trecho: string) => {
      const i = fonte.indexOf(trecho);
      const m = fonte.slice(Math.max(0, i - 200), i).match(/order-(\d)(?![\s\S]*order-\d)/);
      return Number(m?.[1]);
    };
    // Celular: faturamento, indicadores e, logo depois, primeiros passos com as ações rápidas
    // (a ordem entre os dois fica com o OnboardingChecklist: lista e ações, ou ações e Meu plano).
    const indicadores = ordem("t('painel.indicators')");
    const passos = ordem('<OnboardingChecklist');
    expect(indicadores).toBeLessThan(passos);
    expect(fonte).toMatch(/<OnboardingChecklist clinicaId=\{clinicaAtivaId\} acoes=\{acoesRapidas\} \/>/);
    // No computador, no alto da coluna da direita.
    expect(fonte).toMatch(/<aside className="contents lg:flex lg:flex-col lg:gap-8">\s*\{\/\*[^*]*\*\/\}\s*<div className="order-3 lg:order-none flex flex-col gap-8">/);
  });

  it('Caixa: Fechar caixa (botão e modal) com caixa-fechado', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
    expect(fonte).toMatch(/variant="danger" leftIcon=\{<CaixaFechado \/>\} onClick=\{onClose\}/);
    expect(fonte).toMatch(/title=\{t\('caixa\.closeTitle'\)\}\s*icon=\{<CaixaFechado \/>\}/);
  });

  it('Caixa: o ícone de traço da sangria (TrendingDown) saiu de vez', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/financeiro/AdminCaixaPage.tsx'), 'utf8');
    expect(fonte).not.toMatch(/TrendingDown/);
  });

  it('Link de pagamento: item de agendamento com calendario, produto com produtos e valor livre com valor-livre', () => {
    for (const [tipo, nome] of [['agendamento', 'calendario'], ['produto', 'produtos'], ['livre', 'valor-livre']] as const) {
      const { container, unmount } = render(<IconeItemLink tipo={tipo} />);
      expect(container.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema'), tipo).toBe(nome);
      unmount();
    }
    // No catálogo (modal "Adicionar produtos", do link e do orçamento) o produto também é o produtos.
    const { container } = render(<IconeItem tipo="produto" />);
    expect(container.querySelector('[data-icone-sistema="produtos"]')).not.toBeNull();
    const form = readFileSync(path.join(RAIZ, 'src/pages/admin/linksPagamento/AdminLinkPagamentoFormPage.tsx'), 'utf8');
    expect(form).not.toMatch(/import \{[^}]*\bTag\b[^}]*\} from 'lucide-react'/);
  });

  it('Modelos: cada modelo da lista com o ícone do tipo; "compartilhar com a equipe" com equipe', () => {
    const ler = (a: string) => readFileSync(path.join(RAIZ, 'src/pages/admin/modelos', a), 'utf8');
    expect(ler('ModelosFichaPage.tsx')).not.toMatch(/icone=\{<FileText \/>\}/);
    expect(ler('ModelosTermoPage.tsx')).not.toMatch(/icone=\{<FileSignature \/>\}/);
    expect(ler('ModelosOrientacaoPage.tsx')).not.toMatch(/\[&>svg\]:w-5">\s*<HeartPulse \/>/);
    for (const editor of ['ModeloFichaEditorPage.tsx', 'ModeloTermoEditorPage.tsx', 'ModeloOrientacaoEditorPage.tsx']) {
      expect(ler(editor), editor).toMatch(/icone=\{<Equipe \/>\}\s*titulo=\{t\('modelos.share.title'\)\}/);
    }
  });

  it('Configurações: Fotos antes/depois abre a tela de fotos, não a lista de clientes', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/configuracoes/AdminConfiguracoesPage.tsx'), 'utf8');
    expect(fonte).toMatch(/icone=\{<Fotos \/>\}[^\n]*onClick=\{\(\) => navigate\('\/admin\/fotos'\)\}/);
  });

  it('nenhuma tela usa mais o ícone de copiar de traço (lucide Copy)', () => {
    const achados: string[] = [];
    const varrer = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const p = path.join(dir, nome);
        if (statSync(p).isDirectory()) varrer(p);
        else if (/\.tsx?$/.test(nome) && !/\.test\./.test(nome)) {
          const lucide = readFileSync(p, 'utf8').match(/import \{([^}]*)\} from 'lucide-react'/)?.[1] ?? '';
          if (/\bCopy\b/.test(lucide)) achados.push(path.relative(RAIZ, p));
        }
      }
    };
    varrer(path.join(RAIZ, 'src'));
    expect(achados).toEqual([]);
  });

  it('Cupom: editar com lápis, copiar link com copiar-link', () => {
    const fonte = readFileSync(path.join(RAIZ, 'src/pages/admin/cupons/AdminCupomPage.tsx'), 'utf8');
    expect(fonte).not.toMatch(/<Pencil |<Link2 /);
  });

  it('na lista de atalhos o ícone ilustrado não estica: só a logo enche o círculo', () => {
    const lista = readFileSync(path.join(RAIZ, 'src/components/ui/MenuList.tsx'), 'utf8');
    expect(lista).not.toMatch(/\[&>img\]:h-full/);
    expect(lista).toContain('[&>img:not(.icone-sistema)]:h-full');
  });
});
