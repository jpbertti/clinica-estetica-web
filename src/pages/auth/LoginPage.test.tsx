// Fase 3, item 3.4: tela de login. Valida os campos, entra e leva cada papel
// para a sua área (ou de volta para a tela de onde a cliente veio).
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
// Sem CAPTCHA aqui (o .env pode ter a chave); o CAPTCHA tem testes em hooks/useCaptcha.test.tsx.
vi.mock('@/lib/turnstile', () => ({ TURNSTILE_SITE_KEY: '' }));

import { useAuth } from '@/stores/auth';
import { esquecerVolta } from '@/lib/voltaDepois';
import LoginPage from './LoginPage';

type Papel = 'cliente' | 'admin' | 'profissional' | 'super_admin';
const login = vi.fn();

function como(papel: Papel, acessos: Array<{ papel: string }> = [], clinicaAtivaId: string | null = null) {
  login.mockImplementation(async () => {
    useAuth.setState({ clinicasAcessiveis: acessos as never, clinicaAtivaId });
  });
  useAuth.setState({
    login,
    isAdmin: () => papel === 'admin',
    isProfissional: () => papel === 'profissional',
    isSuperAdmin: () => papel === 'super_admin',
    clinicasAcessiveis: [],
    clinicaAtivaId: null,
  } as never);
}

async function entrar(email: string, senha: string, opts?: Parameters<typeof abrirTela>[1]) {
  const t = abrirTela(<LoginPage />, opts);
  if (email) await t.user.type(screen.getByLabelText('E-mail'), email);
  if (senha) await t.user.type(screen.getByLabelText('Senha'), senha);
  await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
  return t;
}

beforeEach(() => {
  esquecerVolta();
  login.mockReset();
  como('cliente');
});

describe('login: campos', () => {
  it('e-mail inválido e senha vazia: avisa nos campos e não tenta entrar', async () => {
    await entrar('ana@', '');
    expect(await screen.findByText('Digite um e-mail válido.')).toBeInTheDocument();
    expect(screen.getByText('Digite sua senha.')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('corrigir o campo tira o aviso', async () => {
    const t = await entrar('', 'segredo');
    expect(await screen.findByText('Digite um e-mail válido.')).toBeInTheDocument();
    await t.user.type(screen.getByLabelText('E-mail'), 'a');
    expect(screen.queryByText('Digite um e-mail válido.')).toBeNull();
  });

  it('e-mail com espaços: entra com ele limpo', async () => {
    await entrar('  ana@x.com ', 'segredo');
    await waitFor(() => expect(login).toHaveBeenCalledWith('ana@x.com', 'segredo', undefined));
  });
});

// Auditoria 12/12, V6: conta criada pela clínica ou dono que ainda não abriu o
// link do e-mail. O Auth recusa com "Email not confirmed".
describe('login: e-mail ainda não confirmado', () => {
  it('explica o link do e-mail e o caminho do "Esqueci a senha"', async () => {
    login.mockRejectedValue(Object.assign(new Error('Email not confirmed'), { code: 'email_not_confirmed' }));
    await entrar('ana@x.com', 'segredo');
    expect(
      await screen.findByText('Confirme seu e-mail pelo link que enviamos antes de entrar. Não achou? Toque em "Esqueci minha senha" para receber um novo link.'),
    ).toBeInTheDocument();
  });
});

describe('login: aviso de quem veio de uma tela que pede login', () => {
  it('mostra o aviso no topo', async () => {
    abrirTela(<LoginPage />, { state: { from: '/clinicas', aviso: 'Para acessar esse conteúdo, faça login.' } });
    expect(screen.getByRole('status')).toHaveTextContent('Para acessar esse conteúdo, faça login.');
  });
});

describe('login: verificação em duas etapas', () => {
  it('conta com 2FA: vai para a tela do código levando para onde voltar', async () => {
    login.mockResolvedValue('codigo');
    const t = await entrar('ana@x.com', 'segredo', { state: { from: '/c/bella/agendar', fromState: { servicoId: 's1' } } });
    await waitFor(() => expect(t.onde()).toBe('/verificar-codigo'));
    expect(t.estado()).toEqual({ from: '/c/bella/agendar', fromState: { servicoId: 's1' } });
  });
});

describe('login: para onde vai', () => {
  it('cliente: lista de clínicas', async () => {
    const t = await entrar('ana@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/clinicas'));
  });

  it('cliente que veio do agendamento: volta para ele com o que tinha escolhido', async () => {
    const t = await entrar('ana@x.com', 'segredo', { state: { from: '/c/bella/agendar', fromState: { servicoId: 's1' } } });
    await waitFor(() => expect(t.onde()).toBe('/c/bella/agendar'));
    expect(t.estado()).toEqual({ servicoId: 's1' });
  });

  it('admin: painel; com várias clínicas e nenhuma escolhida, escolhe antes', async () => {
    como('admin', [{ papel: 'admin' }]);
    let t = await entrar('adm@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/admin'));
    t.unmount();
    como('admin', [{ papel: 'admin' }, { papel: 'admin' }]);
    t = await entrar('adm@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/escolher-clinica'));
  });

  it('perfil ainda "cliente" mas com vínculo de admin: vai para o painel', async () => {
    como('cliente', [{ papel: 'admin' }]);
    const t = await entrar('adm@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/admin'));
  });

  it('profissional: agenda', async () => {
    como('profissional', [{ papel: 'profissional' }], 'c1');
    const t = await entrar('pro@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/profissional/agenda'));
  });

  it('super admin: lista de clínicas do sistema', async () => {
    como('super_admin');
    const t = await entrar('root@x.com', 'segredo');
    await waitFor(() => expect(t.onde()).toBe('/super/clinicas'));
  });
});

describe('login: erros', () => {
  it('senha errada: mensagem clara, campos marcados e fica na tela', async () => {
    login.mockRejectedValue(new Error('Invalid login credentials'));
    const t = await entrar('ana@x.com', 'errada');
    expect(await screen.findByText('E-mail ou senha não conferem. Confira e tente de novo.')).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(t.onde()).toBeNull();
  });

  it('falha de rede: não mostra o erro técnico', async () => {
    login.mockRejectedValue(new TypeError('Failed to fetch'));
    await entrar('ana@x.com', 'segredo');
    await waitFor(() => expect(document.getElementById('login-erro')).not.toBeNull());
    const texto = document.getElementById('login-erro')!.textContent ?? '';
    expect(texto.length).toBeGreaterThan(0);
    expect(texto).not.toContain('Failed to fetch');
    expect(screen.getByRole('button', { name: 'Entrar' })).not.toBeDisabled();
  });
});
