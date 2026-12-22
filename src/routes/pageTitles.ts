/**
 * Título da aba por rota: "Lembrê - <nome da página>".
 * Regras ordenadas (mais específicas primeiro); a primeira que casar vence.
 * Centralizado aqui para não precisar tocar em cada página.
 */
const APP = 'Lembrê';

const RULES: { match: RegExp; name: string }[] = [
  // ----- Auth / público -----
  { match: /^\/login$/, name: 'Entrar' },
  { match: /^\/cadastro-clinica$/, name: 'Cadastrar Clínica' },
  { match: /^\/cadastro$/, name: 'Criar Conta' },
  { match: /^\/esqueci-senha$/, name: 'Recuperar Senha' },
  { match: /^\/redefinir-senha$/, name: 'Redefinir Senha' },
  { match: /^\/privacidade$/, name: 'Política de Privacidade' },
  { match: /^\/termos$/, name: 'Termos de Uso' },
  { match: /^\/termos-clinica$/, name: 'Termos de Uso para clínicas' },
  { match: /^\/dpa$/, name: 'Acordo de Tratamento de Dados' },
  { match: /^\/escolher-clinica$/, name: 'Escolher Clínica' },
  { match: /^\/lembrete\//, name: 'Lembrete' },
  { match: /^\/retorno\/parar\//, name: 'Avisos de retorno' },

  // ----- Admin -----
  { match: /^\/admin\/dashboard\/detalhes/, name: 'Dashboard' },
  { match: /^\/admin\/atividades/, name: 'Atividades' },
  { match: /^\/admin\/agendamentos\/novo/, name: 'Novo Agendamento' },
  { match: /^\/admin\/agendamentos/, name: 'Agendamentos' },
  { match: /^\/admin\/lista-espera/, name: 'Lista de Espera' },
  { match: /^\/admin\/lembretes/, name: 'Lembretes' },
  { match: /^\/admin\/servicos\/pacotes/, name: 'Pacotes' },
  { match: /^\/admin\/servicos/, name: 'Serviços' },
  { match: /^\/admin\/clientes/, name: 'Clientes' },
  { match: /^\/admin\/modelos-ficha/, name: 'Modelos de Ficha' },
  { match: /^\/admin\/modelos-termo/, name: 'Modelos de Termo' },
  { match: /^\/admin\/modelos-orientacao/, name: 'Modelos de Orientação' },
  { match: /^\/admin\/profissionais/, name: 'Profissionais' },
  { match: /^\/admin\/produtos/, name: 'Produtos' },
  { match: /^\/admin\/caixa/, name: 'Caixa' },
  { match: /^\/admin\/configuracoes\/pagamentos/, name: 'Pagamentos' },
  { match: /^\/admin\/configuracoes\/taxas/, name: 'Taxas Financeiras' },
  { match: /^\/admin\/configuracoes\/nfse/, name: 'NFS-e' },
  { match: /^\/admin\/configuracoes/, name: 'Configurações' },
  { match: /^\/admin\/horarios/, name: 'Horários' },
  { match: /^\/admin\/promocoes/, name: 'Promoções' },
  { match: /^\/admin\/reports-admin/, name: 'Relatórios' },
  { match: /^\/admin\/fotos/, name: 'Fotos antes/depois' },
  { match: /^\/admin\/confirmacao-logout/, name: 'Sair' },
  { match: /^\/admin$/, name: 'Dashboard' },

  // ----- Profissional -----
  { match: /^\/profissional\/inicio/, name: 'Início' },
  { match: /^\/profissional\/agenda/, name: 'Agenda' },
  { match: /^\/profissional\/novo-agendamento/, name: 'Novo Agendamento' },
  { match: /^\/profissional\/caixa/, name: 'Caixa' },
  { match: /^\/profissional\/clientes/, name: 'Clientes' },
  { match: /^\/profissional\/lista-espera/, name: 'Lista de Espera' },
  { match: /^\/profissional\/produtos/, name: 'Produtos' },
  { match: /^\/profissional\/relatorios/, name: 'Relatórios' },
  { match: /^\/profissional\/perfil/, name: 'Perfil' },
  { match: /^\/profissional\/notificacoes/, name: 'Notificações' },
  { match: /^\/profissional\/gerenciar-agenda/, name: 'Gerenciar Agenda' },
  { match: /^\/profissional\/alterar-senha/, name: 'Alterar Senha' },
  { match: /^\/profissional\/verificacao-duas-etapas/, name: 'Verificação em duas etapas' },
  { match: /^\/profissional\/modelos-ficha/, name: 'Modelos de Ficha' },
  { match: /^\/profissional\/modelos-termo/, name: 'Modelos de Termo' },
  { match: /^\/profissional\/modelos-orientacao/, name: 'Modelos de Orientação' },
  { match: /^\/profissional\/confirmacao-logout/, name: 'Sair' },
  { match: /^\/profissional/, name: 'Profissional' },

  // ----- Super-admin -----
  { match: /^\/super\/clinicas\/novo/, name: 'Nova Clínica' },
  { match: /^\/super\/clinicas\/[^/]+/, name: 'Clínica' },
  { match: /^\/super\/clinicas/, name: 'Clínicas' },
  { match: /^\/super\/mensalidades/, name: 'Mensalidades' },
  { match: /^\/super/, name: 'Super Admin' },

  // ----- Cliente (sob /c/:slug) -----
  { match: /^\/c\/[^/]+\/servico-detalhes/, name: 'Serviço' },
  { match: /^\/c\/[^/]+\/pacote-detalhes/, name: 'Pacote' },
  { match: /^\/c\/[^/]+\/pacote-confirmacao/, name: 'Confirmação de Pacote' },
  { match: /^\/c\/[^/]+\/pacote-sessao-selecao/, name: 'Sessões do Pacote' },
  { match: /^\/c\/[^/]+\/agendamento/, name: 'Agendamento' },
  { match: /^\/c\/[^/]+\/confirmacao-agendamento/, name: 'Confirmação' },
  { match: /^\/c\/[^/]+\/opcoes-pagamento/, name: 'Pagamento' },
  { match: /^\/c\/[^/]+\/checkout/, name: 'Checkout' },
  { match: /^\/c\/[^/]+\/sucesso-agendamento/, name: 'Agendamento Confirmado' },
  { match: /^\/c\/[^/]+\/servicos/, name: 'Serviços' },
  { match: /^\/c\/[^/]+/, name: 'Serviços' },

  // ----- Cliente (cross-clínica, sem slug) -----
  { match: /^\/agenda/, name: 'Meus Agendamentos' },
  { match: /^\/meus-pacotes/, name: 'Meus Pacotes' },
  { match: /^\/meus-produtos/, name: 'Meus Produtos' },
  { match: /^\/perfil/, name: 'Perfil' },
  { match: /^\/notificacoes/, name: 'Notificações' },
  { match: /^\/historico-avaliacoes/, name: 'Avaliações' },
  { match: /^\/ajuda-suporte/, name: 'Ajuda e Suporte' },
  { match: /^\/alterar-senha/, name: 'Alterar Senha' },
  { match: /^\/verificacao-duas-etapas/, name: 'Verificação em duas etapas' },
  { match: /^\/verificar-codigo/, name: 'Código de verificação' },
  { match: /^\/detalhes-agendamento/, name: 'Detalhes do Agendamento' },
  { match: /^\/checkout/, name: 'Checkout' },
  { match: /^\/minha-ficha\//, name: 'Ficha' },
  { match: /^\/minhas-fichas/, name: 'Minhas Fichas' },
  { match: /^\/meu-termo\//, name: 'Termo' },
  { match: /^\/meus-termos/, name: 'Meus Termos' },
  { match: /^\/minha-foto\//, name: 'Foto' },
  { match: /^\/minhas-fotos/, name: 'Minhas Fotos' },
  { match: /^\/minhas-orientacoes\/[^/]+/, name: 'Orientação' },
  { match: /^\/minhas-orientacoes/, name: 'Minhas Orientações' },
  { match: /^\/cancelar-agendamento/, name: 'Cancelar Agendamento' },
  { match: /^\/sucesso-cancelamento/, name: 'Cancelado' },
  { match: /^\/sucesso-manter-agendamento/, name: 'Agendamento Mantido' },
  { match: /^\/reagendamento-sucesso/, name: 'Reagendado' },
  { match: /^\/avaliar-atendimento/, name: 'Avaliar Atendimento' },
  { match: /^\/avaliar-sucesso/, name: 'Avaliação Enviada' },
  { match: /^\/confirmacao-logout/, name: 'Sair' },

  // ----- Início do cliente -----
  { match: /^\/$/, name: 'Início' },
];

/** Resolve o título da aba para um pathname. */
export function resolvePageTitle(pathname: string): string {
  for (const r of RULES) {
    if (r.match.test(pathname)) return `${APP} - ${r.name}`;
  }
  return `${APP} - Agendamentos Estéticos`;
}
