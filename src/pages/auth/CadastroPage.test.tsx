// Fase 3, item 3.4: cadastro da cliente. Confere os campos, o aceite da LGPD
// e o que acontece depois de criar a conta.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
// Sem CAPTCHA aqui (o .env pode ter a chave); o CAPTCHA tem testes em hooks/useCaptcha.test.tsx.
vi.mock('@/lib/turnstile', () => ({ TURNSTILE_SITE_KEY: '' }));

import { useAuth } from '@/stores/auth';
import { CONSENT_VERSION } from '@/features/lgpd/consent';
import CadastroPage from './CadastroPage';

const register = vi.fn();

beforeEach(() => {
  sb.limpar();
  register.mockReset().mockResolvedValue({ entrou: true });
  useAuth.setState({ register } as never);
});

async function preencher(c: { nome?: string; tel?: string; email?: string; senha?: string; aceito?: boolean }) {
  const t = abrirTela(<CadastroPage />);
  if (c.nome) await t.user.type(screen.getByLabelText('Nome completo'), c.nome);
  if (c.tel) await t.user.type(screen.getByLabelText('Telefone'), c.tel);
  if (c.email) await t.user.type(screen.getByLabelText('E-mail'), c.email);
  if (c.senha) await t.user.type(screen.getByLabelText('Senha'), c.senha);
  if (c.aceito) await t.user.click(screen.getByRole('checkbox'));
  await t.user.click(screen.getByRole('button', { name: 'Criar conta' }));
  return t;
}

const OK = { nome: 'Ana Souza', tel: '11988887777', email: 'ana@x.com', senha: 'segredo1', aceito: true };

describe('cadastro da cliente', () => {
  it('tudo vazio: um aviso por campo e nada é enviado', async () => {
    await preencher({});
    for (const msg of [
      'Digite seu nome.',
      'Digite o telefone com DDD.',
      'Digite um e-mail válido.',
      'A senha deve ter pelo menos 8 caracteres.',
      'Para criar a conta, aceite a Política de Privacidade e os Termos de Uso.',
    ])
      expect(await screen.findByText(msg)).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('sem aceitar a política: não cria a conta', async () => {
    await preencher({ ...OK, aceito: false });
    expect(await screen.findByText(/aceite a Política de Privacidade/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toHaveAttribute('aria-invalid', 'true');
    expect(register).not.toHaveBeenCalled();
  });

  it('telefone sem DDD e senha curta', async () => {
    await preencher({ ...OK, tel: '98888777', senha: '1234567' });
    expect(await screen.findByText('Digite o telefone com DDD.')).toBeInTheDocument();
    expect(screen.getByText('A senha deve ter pelo menos 8 caracteres.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('o telefone ganha máscara na tela e vai só com números', async () => {
    await preencher(OK);
    expect(screen.queryByLabelText('Telefone')).toBeNull(); // já mostrou a tela de sucesso
    expect(register).toHaveBeenCalledWith({ nome: 'Ana Souza', email: 'ana@x.com', telefone: '11988887777', password: 'segredo1', aceiteTermos: CONSENT_VERSION, captchaToken: undefined });
  });

  it('data de nascimento é opcional e vai no cadastro quando preenchida (12.3)', async () => {
    const t = abrirTela(<CadastroPage />);
    await t.user.type(screen.getByLabelText('Nome completo'), OK.nome);
    await t.user.type(screen.getByLabelText('Telefone'), OK.tel);
    fireEvent.change(screen.getByLabelText('Data de nascimento (opcional)'), { target: { value: '1990-03-15' } });
    await t.user.type(screen.getByLabelText('E-mail'), OK.email);
    await t.user.type(screen.getByLabelText('Senha'), OK.senha);
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Criar conta' }));
    await waitFor(() => expect(register).toHaveBeenCalledWith(expect.objectContaining({ dataNascimento: '1990-03-15' })));
  });

  it('data de nascimento no futuro não passa', async () => {
    const t = abrirTela(<CadastroPage />);
    fireEvent.change(screen.getByLabelText('Data de nascimento (opcional)'), { target: { value: '2999-01-01' } });
    await t.user.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('Confira a data de nascimento.')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('conta criada: registra o aceite (LGPD) e leva para o login', async () => {
    const t = await preencher(OK);
    expect(await screen.findByText('Conta criada')).toBeInTheDocument();
    expect(screen.getByText('Pronto! Entre com ana@x.com e a senha que você criou.')).toBeInTheDocument();
    expect(sb.de('rpc:registrar_consentimento')[0].chamadas[0].a[0]).toMatchObject({ p_email: 'ana@x.com', p_contexto: 'cadastro_cliente' });
    await t.user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(t.onde()).toBe('/login');
  });

  it('com confirmação de e-mail (sem login), o aceite vai só junto com a conta (T-70)', async () => {
    register.mockResolvedValue({ entrou: false });
    await preencher(OK);
    expect(await screen.findByText('Conta criada')).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ aceiteTermos: CONSENT_VERSION }));
    expect(sb.de('rpc:registrar_consentimento')).toHaveLength(0);
  });

  it('erro ao criar (ex.: e-mail já usado): fica no formulário com o aviso', async () => {
    register.mockRejectedValue(new Error('User already registered'));
    await preencher(OK);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Criar conta' })).not.toBeDisabled());
    expect(screen.getByLabelText('Nome completo')).toHaveValue('Ana Souza');
    expect(sb.de('rpc:registrar_consentimento')).toHaveLength(0);
    expect(screen.queryByText('Conta criada')).toBeNull();
  });
});
