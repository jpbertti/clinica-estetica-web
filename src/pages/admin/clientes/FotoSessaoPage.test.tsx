// Auditoria 12/2026, P-16: sessão de fotos de antes e depois.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { abrirTela } from '@/test/tela';
import { sb } from '@/test/supabaseMock';
import type { FotoArquivoModel, FotoSessaoModel } from '@/types/models';

vi.mock('@/lib/supabase', async () => ({ supabase: (await import('@/test/supabaseMock')).sb.cliente }));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

import { appointmentsRepo, fotosAntesDepoisRepo } from '@/repositories';
import { prontuarioRepo } from '@/repositories/prontuario';
import { useAuth } from '@/stores/auth';
import FotoSessaoPage from './FotoSessaoPage';

const foto = (id: string, momento: 'antes' | 'depois'): FotoArquivoModel =>
  ({ id, sessaoId: 'f1', momento, storagePath: `cl1/ana/f1/${id}.webp`, legenda: null, ordem: 0, criadoEm: '', url: `https://x.test/${id}` });
const sessao = (arquivos: FotoArquivoModel[]): FotoSessaoModel =>
  ({ id: 'f1', clinicaId: 'cl1', clienteId: 'ana', titulo: 'Rosto', dataSessao: '2026-12-20', criadoEm: '2026-12-20T12:00:00Z', arquivos }) as FotoSessaoModel;

const abrir = (id = 'f1') =>
  abrirTela(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <FotoSessaoPage />
    </QueryClientProvider>,
    { rota: '/admin/clientes/:id/foto/:sessaoId', caminho: `/admin/clientes/ana/foto/${id}` },
  );
// Fora do FotosPrint, que repete as fotos para a impressão.
const naTela = () => screen.queryAllByRole('button', { name: 'Remover foto?' });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  sb.limpar();
  sb.responder(() => ({ data: [] }));
  useAuth.setState({ clinicaAtivaId: 'cl1', userId: 'u1', userNome: 'Bruna', userTipo: 'admin' });
  vi.spyOn(prontuarioRepo, 'podeVer').mockResolvedValue(true);
  vi.spyOn(appointmentsRepo, 'listAll').mockResolvedValue([]);
  vi.spyOn(fotosAntesDepoisRepo, 'getById').mockResolvedValue(sessao([foto('a', 'antes')]));
});
afterEach(() => vi.useRealTimers());

describe('sessão de fotos', () => {
  it('quem não pode ver o prontuário não vê as fotos', async () => {
    vi.spyOn(prontuarioRepo, 'podeVer').mockResolvedValue(false);
    abrir();
    await waitFor(() => expect(naTela()).toHaveLength(0));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Rosto' })).toBeNull());
    expect(document.querySelector('img[src^="https://x.test"]')).toBeNull();
  });

  it('nova sessão às 22h no Brasil nasce com a data de hoje, não de amanhã', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T01:00:00Z') });
    abrir('nova');
    expect(await screen.findByLabelText('Data da sessão')).toHaveValue('2026-12-20');
  });

  it('criar exige título, avisa a cliente e abre a sessão criada', async () => {
    const criar = vi.spyOn(fotosAntesDepoisRepo, 'createSessao').mockResolvedValue(sessao([]));
    const { user, onde } = abrir('nova');
    const titulo = await screen.findByDisplayValue('Registro fotográfico');
    await user.clear(titulo);
    await user.click(screen.getByRole('button', { name: 'Criar sessão' }));
    expect(toast.error).toHaveBeenCalledWith('Informe um título.');
    expect(criar).not.toHaveBeenCalled();
    await user.type(titulo, 'Rosto');
    await user.click(screen.getByRole('button', { name: 'Criar sessão' }));
    await waitFor(() => expect(criar).toHaveBeenCalledWith(expect.objectContaining({ clinicaId: 'cl1', clienteId: 'ana', profissionalId: 'u1', titulo: 'Rosto', agendamentoId: null })));
    expect(onde()).toBeNull();
  });

  it('envio de duas fotos em que a segunda falha: a primeira aparece, com o aviso do erro', async () => {
    const subir = vi.spyOn(fotosAntesDepoisRepo, 'uploadFoto').mockResolvedValueOnce(foto('b', 'depois')).mockRejectedValueOnce(new Error('rede'));
    const { user, container } = abrir();
    await waitFor(() => expect(naTela()).toHaveLength(1));
    vi.mocked(fotosAntesDepoisRepo.getById).mockResolvedValue(sessao([foto('a', 'antes'), foto('b', 'depois')]));
    const entrada = container.querySelectorAll<HTMLInputElement>('input[type=file]')[1];
    await user.upload(entrada, [new File(['1'], '1.jpg', { type: 'image/jpeg' }), new File(['2'], '2.jpg', { type: 'image/jpeg' })]);
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(subir).toHaveBeenCalledTimes(2);
    expect(subir.mock.calls[0][0]).toMatchObject({ momento: 'depois', ordem: 0 });
    await waitFor(() => expect(naTela()).toHaveLength(2));
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('remover foto só depois de confirmar', async () => {
    const remover = vi.spyOn(fotosAntesDepoisRepo, 'removeFoto').mockResolvedValue(undefined);
    const { user } = abrir();
    await user.click(await screen.findByRole('button', { name: 'Remover foto?' }));
    expect(remover).not.toHaveBeenCalled();
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(remover).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' })));
  });
});

describe('apagar a sessão', () => {
  it('se o banco recusa, os arquivos continuam guardados', async () => {
    sb.responder((c) => (c.alvo === 'fotos_sessoes' ? { error: { code: '42501', message: 'negado' } } : { data: [] }));
    await expect(fotosAntesDepoisRepo.removeSessao(sessao([foto('a', 'antes')]))).rejects.toBeTruthy();
    expect(sb.de('storage:antes-depois')).toHaveLength(0);
  });
});
