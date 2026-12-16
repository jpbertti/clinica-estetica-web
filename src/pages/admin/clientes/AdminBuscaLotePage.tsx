// Busca por lote (item 11.3): quem recebeu um lote, quando, quem aplicou e
// quanto. Serve para recall e para notificar a Anvisa. Só o admin; cada
// evolução encontrada entra no log de acesso (feito pelo banco).
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, ChevronRight } from 'lucide-react';
import { evolucoesRepo } from '@/repositories';
import type { ResultadoLote } from '@/repositories/evolucoes';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR } from '@/utils/format';
import { quantidadeTexto } from '@/features/evolucao/evolucao';
import { useT } from '@/i18n';

export default function AdminBuscaLotePage() {
  const t = useT();
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const [lote, setLote] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState<{ lote: string; linhas: ResultadoLote[] } | null>(null);

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    const termo = lote.trim();
    if (termo.length < 3) {
      setErro(t('lote.curto'));
      return;
    }
    if (!clinicaId) return;
    setErro(null);
    setBuscando(true);
    try {
      setResultado({ lote: termo, linhas: await evolucoesRepo.buscarLote(clinicaId, termo) });
    } catch (err) {
      setErro(humanizeError(err, t('lote.erro')));
    } finally {
      setBuscando(false);
    }
  };

  const clientes = resultado ? new Set(resultado.linhas.map((l) => l.clienteId)).size : 0;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate('/admin/clientes')} title={t('lote.title')} subtitle={t('lote.subtitle')} />

      <form onSubmit={buscar} className="mb-6 flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Input
            aria-label={t('lote.label')}
            placeholder={t('lote.placeholder')}
            value={lote}
            maxLength={60}
            onChange={(e) => setLote(e.target.value)}
            error={erro ?? undefined}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <Button type="submit" loading={buscando}>{t('lote.buscar')}</Button>
      </form>

      {resultado &&
        (resultado.linhas.length === 0 ? (
          <EmptyState icon={<Search />} title={t('lote.vazio', { lote: resultado.lote })} />
        ) : (
          <>
            <p className="mb-3 text-sm text-ink-muted">
              {resultado.linhas.length === 1 ? t('lote.aplicacaoUm') : t('lote.aplicacoes', { n: resultado.linhas.length })},{' '}
              {clientes === 1 ? t('lote.clienteUm') : t('lote.clientes', { n: clientes })}.
            </p>
            <ul className="space-y-2">
              {resultado.linhas.map((l, i) => (
                <li key={`${l.evolucaoId}-${i}`}>
                  <button type="button" className="w-full text-left" onClick={() => navigate(`/admin/clientes/${l.clienteId}?tab=evolucoes`)}>
                    <Card className="flex items-center gap-3 transition-colors hover:bg-bg">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink">{l.clienteNome ?? t('comum.cliente')}</p>
                        <p className="truncate text-sm text-ink-muted">
                          {[dataHoraBR(l.dataAtendimento), l.profissionalNome].filter(Boolean).join(' · ')}
                        </p>
                        <p className="mt-1 text-sm text-ink">
                          {[
                            l.produto,
                            `${t('evolucao.lote')} ${l.lote}`,
                            l.validade && `${t('evolucao.validade')} ${dataBR(`${l.validade}T12:00:00`)}`,
                            [quantidadeTexto(l.quantidade), l.unidade].filter(Boolean).join(' '),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted" />
                    </Card>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ))}
    </div>
  );
}
