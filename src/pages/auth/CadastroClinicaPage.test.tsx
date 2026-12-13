// Fase 3, item 3.4: cadastro da clínica em 4 passos (conta, clínica, plano,
// revisão). Confere a validação de cada passo, o link gerado pelo nome, o
// CEP, o "testar sem escolher" e o que acontece ao criar.
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { arg, sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/lib/turnstile', () => ({ TURNSTILE_SITE_KEY: '' }));
vi.mock('@/components/auth/Turnstile', () => ({ Turnstile: () => null }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { useAuth } from '@/stores/auth';
import CadastroClinicaPage from './CadastroClinicaPage';

const login = vi.fn();
const PLANOS = [
  { id: 'starter', nome: 'Starter', preco_mensal: 99, ordem: 1, ativo: true },
  { id: 'pro', nome: 'Pro', preco_mensal: 199, ordem: 2, ativo: true },
  { id: 'emp', nome: 'Empresarial', preco_mensal: 299, ordem: 3, ativo: true },
];

beforeEach(() => {
  sb.limpar();
  sb.responder({
    planos_assinatura: { data: PLANOS },
    'fn:cadastrar-clinica': { data: { ok: true, userId: 'u1', clinicaId: 'c1', trialAte: '2027-01-03' } },
  });
  login.mockReset().mockResolvedValue(undefined);
  useAuth.setState({ login } as never);
  vi.clearAllMocks();
  window.scrollTo = vi.fn() as never;
  try {
    sessionStorage.clear();
  } catch {
    /* sem armazenamento no ambiente */
  }
});
afterEach(() => vi.unstubAllGlobals());

const continuar = (t: ReturnType<typeof abrirTela>) => t.user.click(screen.getByRole('button', { name: 'Continuar' }));

async function passo1(t: ReturnType<typeof abrirTela>) {
  await t.user.type(screen.getByLabelText('Nome completo'), 'Bruna Lima');
  await t.user.type(screen.getByLabelText('E-mail'), 'bruna@x.com');
  await t.user.type(screen.getByLabelText('Senha'), 'segredo123');
  await t.user.type(screen.getByLabelText('Telefone (WhatsApp)'), '11977776666');
  await continuar(t);
}

async function passo2(t: ReturnType<typeof abrirTela>) {
  await t.user.type(await screen.findByLabelText('Nome comercial'), 'Clínica Bella Pele');
  await t.user.type(screen.getByLabelText('Cidade'), 'São Paulo');
  await t.user.type(screen.getByLabelText('UF'), 'sp');
  await continuar(t);
}

describe('cadastro da clínica: validação', () => {
  it('passo 1 vazio: avisa em cada campo e não avança', async () => {
    const t = abrirTela(<CadastroClinicaPage />);
    await continuar(t);
    expect(await screen.findAllByText('Campo obrigatório')).toHaveLength(4);
    expect(screen.queryByLabelText('Nome comercial')).toBeNull();
  });

  it('passo 1: nome curto, e-mail inválido, senha curta e telefone sem DDD', async () => {
    const t = abrirTela(<CadastroClinicaPage />);
    await t.user.type(screen.getByLabelText('Nome completo'), 'Bi');
    await t.user.type(screen.getByLabelText('E-mail'), 'bruna@');
    await t.user.type(screen.getByLabelText('Senha'), '1234567');
    await t.user.type(screen.getByLabelText('Telefone (WhatsApp)'), '977776666');
    await continuar(t);
    expect(await screen.findByText('Nome muito curto.')).toBeInTheDocument();
    expect(screen.getByText('Senha precisa ter ao menos 8 caracteres.')).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Telefone (WhatsApp)')).toHaveAttribute('aria-invalid', 'true');
  });

  it('passo 2: o link nasce do nome (sem acento) e a UF fica maiúscula', async () => {
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await t.user.type(await screen.findByLabelText('Nome comercial'), 'Clínica Bella Pele');
    expect(screen.getByLabelText('Link da sua página')).toHaveValue('clinica-bella-pele');
    await t.user.type(screen.getByLabelText('UF'), 'sp');
    expect(screen.getByLabelText('UF')).toHaveValue('SP');
  });

  it('passo 2: o link digitado é limpo na hora; curto demais, sem cidade e UF incompleta não passam', async () => {
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await t.user.type(await screen.findByLabelText('Nome comercial'), 'Bella');
    const link = screen.getByLabelText('Link da sua página');
    await t.user.clear(link);
    // Digitando letra a letra: o hífen (ou espaço) do meio não pode sumir.
    await t.user.type(link, 'Bella Pele!');
    expect(link).toHaveValue('bella-pele-');
    // Ao sair do campo, o hífen que sobrou no fim sai.
    await t.user.tab();
    expect(link).toHaveValue('bella-pele');
    await t.user.clear(link);
    await t.user.type(link, 'bella-pele');
    expect(link).toHaveValue('bella-pele');
    await t.user.clear(link);
    await t.user.type(link, 'ab');
    await t.user.type(screen.getByLabelText('UF'), 's');
    await continuar(t);
    expect(await screen.findByText('Use apenas minúsculas, números e hífen.')).toBeInTheDocument();
    expect(screen.getByText('UF com 2 letras.')).toBeInTheDocument();
    expect(screen.getByLabelText('Cidade')).toHaveAttribute('aria-invalid', 'true');
  });

  it('CEP: preenche rua, bairro, cidade e UF', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ json: async () => ({ logradouro: 'Av. Paulista', bairro: 'Bela Vista', localidade: 'São Paulo', uf: 'sp' }) })),
    );
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await t.user.type(await screen.findByLabelText(/CEP/), '01310100');
    await waitFor(() => expect(screen.getByLabelText('Rua')).toHaveValue('Av. Paulista'));
    expect(screen.getByLabelText('Bairro')).toHaveValue('Bela Vista');
    expect(screen.getByLabelText('Cidade')).toHaveValue('São Paulo');
    expect(screen.getByLabelText('UF')).toHaveValue('SP');
  });

  it('CEP que não existe: avisa', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ json: async () => ({ erro: true }) })));
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await t.user.type(await screen.findByLabelText(/CEP/), '00000000');
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('CEP não encontrado.'));
  });
});

describe('cadastro da clínica: criar', () => {
  async function ateRevisao() {
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await passo2(t);
    expect(await screen.findAllByRole('radio')).toHaveLength(3);
    await t.user.click(screen.getByRole('radio', { name: /Pro/ }));
    await continuar(t);
    return t;
  }

  it('a revisão pede o aceite dos termos para clínicas e do DPA', async () => {
    await ateRevisao();
    expect(screen.getByRole('link', { name: 'Termos de Uso para clínicas' })).toHaveAttribute('href', '/termos-clinica');
    expect(screen.getByRole('link', { name: 'Acordo de Tratamento de Dados' })).toHaveAttribute('href', '/dpa');
    expect(screen.getByRole('link', { name: 'Política de Privacidade' })).toHaveAttribute('href', '/privacidade');
  });

  it('sem aceitar os termos o botão fica desligado', async () => {
    await ateRevisao();
    expect(screen.getByRole('button', { name: 'Criar minha conta' })).toBeDisabled();
  });

  // Auditoria 12/12, V6 (D3b): o painel só abre depois de confirmar o e-mail.
  it('cria a conta e pede para confirmar o e-mail, sem entrar', async () => {
    const t = await ateRevisao();
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByRole('heading', { name: 'Confirme seu e-mail' })).toBeInTheDocument();
    expect(screen.getByText('bruna@x.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir para o login' })).toHaveAttribute('href', '/login');
    expect(t.onde()).toBeNull();
    expect((arg(sb.de('fn:cadastrar-clinica')[0], 'invoke') as any).body).toMatchObject({
      ownerNome: 'Bruna Lima',
      ownerEmail: 'bruna@x.com',
      ownerPassword: 'segredo123',
      clinicaNome: 'Clínica Bella Pele',
      clinicaSlug: 'clinica-bella-pele',
      clinicaCidade: 'São Paulo',
      clinicaUf: 'SP',
      planoId: 'pro',
      // Versão dos termos para clínicas aceitos: o servidor grava o aceite.
      aceiteVersao: '2026-12-05',
      // Sem sessão depois do cadastro: o servidor grava o aceite da privacidade e o endereço.
      privacidadeVersao: '2026-12-05',
      clinicaEndereco: 'São Paulo - SP',
    });
    expect(login).not.toHaveBeenCalled();
    expect(sb.de('rpc:registrar_consentimento')).toHaveLength(0);
    expect(sb.de('configuracoes_clinica')).toHaveLength(0);
  });

  it('o e-mail de confirmação não saiu: orienta a pedir o link pelo "Esqueci a senha"', async () => {
    sb.responder({
      planos_assinatura: { data: PLANOS },
      'fn:cadastrar-clinica': { data: { ok: true, userId: 'u1', clinicaId: 'c1', trialAte: '2027-01-03', confirmacaoEnviada: false } },
    });
    const t = await ateRevisao();
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByRole('heading', { name: 'Confirme seu e-mail' })).toBeInTheDocument();
    expect(screen.getByText(/toque em "Esqueci minha senha" e informe este e-mail/)).toBeInTheDocument();
  });

  it('link já usado: volta ao passo da clínica com o erro no campo', async () => {
    sb.responder({
      planos_assinatura: { data: PLANOS },
      'fn:cadastrar-clinica': { data: { ok: false, code: 'invalid_slug', message: 'Slug já está em uso.' } },
    });
    const t = await ateRevisao();
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByLabelText('Link da sua página')).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).toHaveBeenCalledWith('Slug já está em uso.');
    expect(login).not.toHaveBeenCalled();
  });

  it('e-mail já usado: volta ao primeiro passo', async () => {
    sb.responder({
      planos_assinatura: { data: PLANOS },
      'fn:cadastrar-clinica': { data: { ok: false, code: 'invalid_email', message: 'E-mail já cadastrado.' } },
    });
    const t = await ateRevisao();
    await t.user.click(screen.getByRole('checkbox'));
    await t.user.click(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
  });

  it('testar sem escolher: vai para a revisão com o melhor plano', async () => {
    const t = abrirTela(<CadastroClinicaPage />);
    await passo1(t);
    await passo2(t);
    await t.user.click(await screen.findByRole('button', { name: /Testar sem escolher/ }));
    await t.user.click(await screen.findByRole('button', { name: 'Começar com 30 dias grátis' }));
    const revisao = await screen.findByRole('button', { name: 'Criar minha conta' });
    expect(revisao).toBeInTheDocument();
    expect(screen.getByText(/^Empresarial · /)).toBeInTheDocument();
  });
});
