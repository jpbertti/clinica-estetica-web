// Perfil da cliente: topo com folhas, dados lado a lado, "Editar dados" numa janela,
// histórico em cartões, atalho do 2FA e excluir/sair separados em vermelho.
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
vi.mock('@/repositories/clients', () => ({ clientsRepo: { meusPedidosVinculo: vi.fn().mockResolvedValue([]) } }));
vi.mock('@/hooks/usePwaInstall', () => ({ usePwaInstall: () => ({ canInstall: false, promptInstall: vi.fn() }) }));
vi.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => ({ available: false }) }));
vi.mock('@/features/auth/useSairDaConta', () => ({ useSairDaConta: () => vi.fn() }));
vi.mock('@/features/lgpd/consent', () => ({ baixarMeusDados: vi.fn(), excluirMeusDados: vi.fn() }));

import { ConfirmHost } from '@/components/dialogs/ConfirmDialog';
import { useAuth } from '@/stores/auth';
import PerfilPage from './PerfilPage';

const updateProfile = vi.fn();

function abrir() {
  return abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <PerfilPage />
      <ConfirmHost />
    </QueryClientProvider>,
    { caminho: '/perfil' },
  );
}

let cpf: string | null;
let atendimentos: number;

beforeEach(() => {
  vi.clearAllMocks();
  sb.limpar();
  cpf = '12345678909';
  atendimentos = 7;
  sb.responder((c) => {
    if (c.alvo === 'rpc:perfis_dados_internos') return { data: [{ id: 'u1', cpf }] };
    if (c.alvo === 'agendamentos') return { data: null, count: atendimentos };
    return undefined;
  });
  updateProfile.mockResolvedValue(undefined);
  useAuth.setState({
    userId: 'u1',
    userNome: 'Ana Souza',
    userEmail: 'ana@exemplo.com',
    userTelefone: '11987654321',
    userAvatarUrl: null,
    userCriadoEm: '2026-01-10T12:00:00Z',
    userNascimento: null,
    userTipo: 'cliente',
    updateProfile,
  } as never);
});

describe('perfil da cliente', () => {
  it('topo com a imagem de folhas, nome e "Cliente desde" em destaque', () => {
    const { container } = abrir();
    expect(container.querySelector('source[srcset="/clinicas/fundo-computador.webp"]')).not.toBeNull();
    expect(container.querySelector('img[src="/clinicas/fundo-celular.webp"]')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Ana Souza' })).toBeInTheDocument();
    expect(screen.getByText(/Cliente desde/)).toBeInTheDocument();
  });

  it('"Cliente desde" em cima e a data por extenso embaixo, numa linha só (24/12)', () => {
    abrir();
    const rotulo = screen.getByText('Cliente desde');
    const data = rotulo.nextElementSibling as HTMLElement;
    expect(rotulo).toHaveClass('block');
    expect(data).toHaveClass('block', 'whitespace-nowrap');
    expect(data.textContent).toMatch(/^\d{1,2} de [a-zç]+ de \d{4}$/);
  });

  it('"Editar dados" com o lápis ilustrado (24/12)', () => {
    abrir();
    const botao = screen.getByRole('button', { name: /Editar dados/ });
    expect(botao.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema')).toBe('lapis');
  });

  it('informações pessoais: nome, e-mail e telefone, cada um com seu rótulo', () => {
    abrir();
    const dados = screen.getByText('E-mail').closest('dl')!;
    expect(within(dados).getByText('ana@exemplo.com')).toBeInTheDocument();
    expect(within(dados).getByText('(11) 98765-4321')).toBeInTheDocument();
    expect(within(dados).getByText('Ana Souza')).toBeInTheDocument();
  });

  it('"Editar dados" salva só o que mudou', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Editar dados' }));
    const janela = screen.getByRole('dialog', { name: 'Editar dados' });
    const tel = within(janela).getByLabelText('Telefone');
    await t.user.clear(tel);
    await t.user.type(tel, '21912345678');
    await t.user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(updateProfile).toHaveBeenCalledWith({ telefone: '21912345678' });
  });

  it('"Editar dados": a data de nascimento (12.3) aparece e é salva', async () => {
    const t = abrir();
    expect(screen.getByText('Data de nascimento')).toBeInTheDocument();
    await t.user.click(screen.getByRole('button', { name: 'Editar dados' }));
    const janela = screen.getByRole('dialog', { name: 'Editar dados' });
    expect(within(janela).getByText(/Depois de salva, não dá para alterar a data/)).toBeInTheDocument();
    fireEvent.change(within(janela).getByLabelText(/Data de nascimento/), { target: { value: '1990-03-15' } });
    await t.user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    // Antes de salvar, avisa que a data não poderá ser alterada.
    const aviso = await screen.findByRole('dialog', { name: 'Confirmar a data de nascimento?' });
    expect(within(aviso).getByText(/não será possível alterar a data de nascimento/)).toBeInTheDocument();
    expect(updateProfile).not.toHaveBeenCalled();
    await t.user.click(within(aviso).getByRole('button', { name: 'Confirmar data' }));
    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ dataNascimento: '1990-03-15' }));
  });

  it('"Editar dados": voltar no aviso da data de nascimento não salva', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Editar dados' }));
    const janela = screen.getByRole('dialog', { name: 'Editar dados' });
    fireEvent.change(within(janela).getByLabelText(/Data de nascimento/), { target: { value: '1990-03-15' } });
    await t.user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    const aviso = await screen.findByRole('dialog', { name: 'Confirmar a data de nascimento?' });
    await t.user.click(within(aviso).getByRole('button', { name: 'Voltar' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Confirmar a data de nascimento?' })).toBeNull());
    expect(updateProfile).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Editar dados' })).toBeInTheDocument();
  });

  it('"Editar dados": com a data de nascimento já salva, o campo fica travado', async () => {
    useAuth.setState({ userNascimento: '1990-03-15' } as never);
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Editar dados' }));
    const janela = screen.getByRole('dialog', { name: 'Editar dados' });
    expect(within(janela).getByLabelText(/Data de nascimento/)).toBeDisabled();
    expect(within(janela).getByText('A data de nascimento não pode ser alterada.')).toBeInTheDocument();
    const tel = within(janela).getByLabelText('Telefone');
    await t.user.clear(tel);
    await t.user.type(tel, '21912345678');
    await t.user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(updateProfile).toHaveBeenCalledWith({ telefone: '21912345678' });
    expect(screen.queryByRole('dialog', { name: 'Confirmar a data de nascimento?' })).toBeNull();
  });

  it('ícones ilustrados nos dados e nos atalhos (24/12)', () => {
    const { container } = abrir();
    const icone = (texto: string) => screen.getAllByText(texto)[0].closest('div,button,li')!.parentElement!.querySelector('[data-icone-sistema]')?.getAttribute('data-icone-sistema');
    expect(icone('Nome completo')).toBe('user');
    expect(icone('E-mail')).toBe('email');
    expect(icone('Telefone')).toBe('telefone');
    expect(icone('Data de nascimento')).toBe('aniversario');
    expect(icone('CPF')).toBe('documento');
    const nomes = [...container.querySelectorAll('[data-icone-sistema]')].map((i) => i.getAttribute('data-icone-sistema'));
    for (const n of ['calendario-confirmado', 'venda-produtos', 'vazio-pacotes', 'vazio-fidelidade', 'vazio-fichas-cliente', 'termo-consentimento',
      'antes-depois-fotos', 'minha-evolucao', 'orientacao-pos-atendimento', 'orcamentos', 'vazio-avaliacoes', 'suporte', 'clinicas',
      'trocar-senha', 'duas-etapas', 'download', 'excluir', 'sair']) {
      expect(nomes, n).toContain(n);
    }
  });

  it('"Editar dados": e-mail inválido não salva e avisa', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: 'Editar dados' }));
    const janela = screen.getByRole('dialog', { name: 'Editar dados' });
    const email = within(janela).getByLabelText('E-mail');
    await t.user.clear(email);
    await t.user.type(email, 'ana@');
    await t.user.click(within(janela).getByRole('button', { name: 'Salvar' }));
    expect(updateProfile).not.toHaveBeenCalled();
    expect(within(janela).getByRole('alert')).toBeInTheDocument();
  });

  it('atalho para a verificação em duas etapas em Conta e privacidade', async () => {
    const t = abrir();
    await t.user.click(screen.getByRole('button', { name: /Verificação em duas etapas/ }));
    expect(t.onde()).toBe('/verificacao-duas-etapas');
  });

  it('excluir conta e sair ficam num cartão só deles', () => {
    abrir();
    const excluir = screen.getByRole('button', { name: /Excluir minha conta/ }).closest('ul')!;
    expect(within(excluir).getAllByRole('button')).toHaveLength(2);
    expect(within(excluir).getByRole('button', { name: /Sair da conta/ })).toBeInTheDocument();
  });

  it('segunda linha: data de nascimento, CPF parcialmente oculto e atendimentos feitos', async () => {
    useAuth.setState({ userNascimento: '1990-03-15' } as never);
    abrir();
    const linhas = screen.getByText('E-mail').closest('dl')!.parentElement!.querySelectorAll('dl');
    expect(linhas).toHaveLength(2);
    const baixo = linhas[1] as HTMLElement;
    expect(within(baixo).getByText('15/03/1990')).toBeInTheDocument();
    expect(await within(baixo).findByText('***.456.789-**')).toBeInTheDocument();
    expect(await within(baixo).findByText('7 atendimentos')).toBeInTheDocument();
    expect(screen.queryByText('123.456.789-09')).not.toBeInTheDocument();
    const contagem = sb.de('agendamentos')[0];
    expect(contagem.chamadas.some((x) => x.m === 'eq' && x.a[0] === 'status' && x.a[1] === 'concluido')).toBe(true);
    expect(contagem.chamadas.some((x) => x.m === 'eq' && x.a[0] === 'cliente_id' && x.a[1] === 'u1')).toBe(true);
  });

  it('sem CPF e sem atendimentos: "Não informado" e "Nenhum ainda"', async () => {
    cpf = null;
    atendimentos = 0;
    abrir();
    const baixo = screen.getByText('E-mail').closest('dl')!.parentElement!.querySelectorAll('dl')[1] as HTMLElement;
    expect(await within(baixo).findByText('Nenhum ainda')).toBeInTheDocument();
    await waitFor(() => expect(within(baixo).getAllByText('Não informado')).toHaveLength(2));
  });
});
