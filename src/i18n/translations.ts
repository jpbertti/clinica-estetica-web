/**
 * Dicionários de tradução (i18n). Fundação leve, sem dependência externa.
 *
 * Convenção de chaves: `area.item` (ex.: `nav.dashboard`, `common.salvar`).
 * pt-BR é o idioma base/fallback. A tradução do conteúdo das telas é feita de
 * forma incremental — comece pela navegação e pelos rótulos comuns.
 */
export type Lang = 'pt-BR' | 'en-US';

export const LANGS: { value: Lang; label: string }[] = [
  { value: 'pt-BR', label: 'Português' },
  { value: 'en-US', label: 'English' },
];

type Dict = Record<string, string>;

const ptBR: Dict = {
  // Navegação — Admin
  'nav.dashboard': 'Dashboard',
  'nav.agendamentos': 'Agendamentos',
  'nav.lembretes': 'Lembretes',
  'nav.lista_espera': 'Lista de espera',
  'nav.servicos': 'Serviços',
  'nav.clientes': 'Clientes',
  'nav.profissionais': 'Profissionais',
  'nav.produtos': 'Produtos',
  'nav.caixa': 'Caixa',
  'nav.relatorios': 'Relatórios',
  'nav.configuracoes': 'Configurações',
  // Navegação — Profissional
  'nav.inicio': 'Início',
  'nav.agenda': 'Agenda',
  'nav.perfil': 'Perfil',
  // Ações comuns
  'common.salvar': 'Salvar',
  'common.cancelar': 'Cancelar',
  'common.voltar': 'Voltar',
  'common.sair': 'Sair',
  'common.confirmar': 'Confirmar',
  'common.excluir': 'Excluir',
  'common.editar': 'Editar',
  'common.adicionar': 'Adicionar',
  'common.buscar': 'Buscar',
  'common.fechar': 'Fechar',
  'common.notificacoes': 'Notificações',
  'common.idioma': 'Idioma',
};

const enUS: Dict = {
  'nav.dashboard': 'Dashboard',
  'nav.agendamentos': 'Appointments',
  'nav.lembretes': 'Reminders',
  'nav.lista_espera': 'Waitlist',
  'nav.servicos': 'Services',
  'nav.clientes': 'Clients',
  'nav.profissionais': 'Professionals',
  'nav.produtos': 'Products',
  'nav.caixa': 'Cash register',
  'nav.relatorios': 'Reports',
  'nav.configuracoes': 'Settings',
  'nav.inicio': 'Home',
  'nav.agenda': 'Schedule',
  'nav.perfil': 'Profile',
  'common.salvar': 'Save',
  'common.cancelar': 'Cancel',
  'common.voltar': 'Back',
  'common.sair': 'Sign out',
  'common.confirmar': 'Confirm',
  'common.excluir': 'Delete',
  'common.editar': 'Edit',
  'common.adicionar': 'Add',
  'common.buscar': 'Search',
  'common.fechar': 'Close',
  'common.notificacoes': 'Notifications',
  'common.idioma': 'Language',
};

export const translations: Record<Lang, Dict> = {
  'pt-BR': ptBR,
  'en-US': enUS,
};
