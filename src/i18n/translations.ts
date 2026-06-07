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
  // Navegação do cliente (bottom nav)
  'nav.clinicas': 'Clínicas',
  // Páginas legais
  'legal.privacy': 'Política de Privacidade',
  'legal.terms': 'Termos de Uso',
  // Campos de autenticação
  'auth.email': 'E-MAIL',
  'auth.password': 'SENHA',
  'auth.fullName': 'NOME COMPLETO',
  'auth.phone': 'TELEFONE',
  // Login
  'auth.login.title': 'Seja Bem-Vinda(o)',
  'auth.login.subtitle': 'Entre em sua conta para gerenciar seus agendamentos.',
  'auth.login.submit': 'Entrar',
  'auth.login.noAccount': 'Não possui uma conta?',
  'auth.login.register': 'Registre-se',
  'auth.login.ownerQuestion': 'É dono de uma clínica?',
  'auth.login.registerClinic': 'Cadastre sua clínica',
  'auth.login.emailPlaceholder': 'exemplo@email.com',
  'auth.error.invalidCredentials': 'Senha ou e-mail inválido. Tente novamente.',
  'auth.error.generic': 'Falha ao entrar. Tente novamente.',
  // Cadastro
  'auth.register.title': 'Registrar-se',
  'auth.register.subtitle': 'Crie sua conta para uma experiência exclusiva e personalizada em nossa clínica.',
  'auth.register.namePlaceholder': 'Como gostaria de ser chamada(o)?',
  'auth.register.passwordPlaceholder': 'Crie a sua senha',
  'auth.register.accept1': 'Li e aceito a',
  'auth.register.accept2': 'e os',
  'auth.register.submit': 'Criar Conta',
  'auth.register.haveAccount': 'Já possui uma conta?',
  'auth.register.login': 'Faça Login',
  'auth.register.success': 'Conta criada com sucesso! Faça login.',
  'auth.register.fillRequired': 'Por favor, preencha todos os campos obrigatórios.',
  'auth.register.invalidPhone': 'Por favor, insira um telefone válido com DDD.',
  'auth.register.mustAccept': 'Você precisa aceitar a Política de Privacidade e os Termos de Uso.',
  'auth.register.fail': 'Falha ao cadastrar.',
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
  'nav.clinicas': 'Clinics',
  'legal.privacy': 'Privacy Policy',
  'legal.terms': 'Terms of Use',
  'auth.email': 'EMAIL',
  'auth.password': 'PASSWORD',
  'auth.fullName': 'FULL NAME',
  'auth.phone': 'PHONE',
  'auth.login.title': 'Welcome',
  'auth.login.subtitle': 'Sign in to manage your appointments.',
  'auth.login.submit': 'Sign in',
  'auth.login.noAccount': "Don't have an account?",
  'auth.login.register': 'Sign up',
  'auth.login.ownerQuestion': 'Own a clinic?',
  'auth.login.registerClinic': 'Register your clinic',
  'auth.login.emailPlaceholder': 'example@email.com',
  'auth.error.invalidCredentials': 'Invalid email or password. Please try again.',
  'auth.error.generic': 'Sign-in failed. Please try again.',
  'auth.register.title': 'Sign up',
  'auth.register.subtitle': 'Create your account for an exclusive, personalized experience at our clinic.',
  'auth.register.namePlaceholder': 'How should we call you?',
  'auth.register.passwordPlaceholder': 'Create your password',
  'auth.register.accept1': 'I have read and accept the',
  'auth.register.accept2': 'and the',
  'auth.register.submit': 'Create Account',
  'auth.register.haveAccount': 'Already have an account?',
  'auth.register.login': 'Log in',
  'auth.register.success': 'Account created! Please log in.',
  'auth.register.fillRequired': 'Please fill in all required fields.',
  'auth.register.invalidPhone': 'Please enter a valid phone number with area code.',
  'auth.register.mustAccept': 'You must accept the Privacy Policy and the Terms of Use.',
  'auth.register.fail': 'Sign-up failed.',
};

export const translations: Record<Lang, Dict> = {
  'pt-BR': ptBR,
  'en-US': enUS,
};
