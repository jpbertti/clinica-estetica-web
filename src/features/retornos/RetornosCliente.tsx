// Ficha da cliente, aba Informações: o próximo retorno de cada serviço feito e
// a chave "Avisos de retorno" (desligada, ela não recebe o aviso automático nem
// os envios pelo app). Só com a permissão 'clientes'.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import toast from 'react-hot-toast';
import { useAuth } from '@/stores/auth';
import { retornosRepo } from '@/repositories/retornos';
import { Badge } from '@/components/ui/Badge';
import { ToggleTrack } from '@/components/ui/Toggle';
import { dataBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import type { SituacaoRetorno } from './retornos';

const TOM: Partial<Record<SituacaoRetorno, 'warning' | 'info' | 'neutral' | 'success'>> = {
  atrasado: 'warning',
  vence_logo: 'info',
  a_vencer: 'neutral',
  agendado: 'success',
};

export function RetornosCliente({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const pode = useAuth((s) => s.hasPermissao)('clientes');
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState(false);

  const { data: lista = [], isError } = useQuery({
    ...DE_APOIO,
    queryKey: ['retornos', 'cliente', clinicaId, clienteId],
    enabled: pode,
    queryFn: () => retornosRepo.daCliente(clinicaId, clienteId),
  });
  const { data: recebe = true } = useQuery({
    queryKey: ['retornos', 'recebe', clinicaId, clienteId],
    enabled: pode,
    queryFn: () => retornosRepo.recebe(clinicaId, clienteId),
  });

  if (!pode || isError) return null;

  const alternar = async () => {
    setSalvando(true);
    try {
      await retornosRepo.definirRecebe(clinicaId, clienteId, !recebe);
      toast.success(recebe ? t('retornos.clienteDesligado') : t('retornos.clienteLigado'));
      await qc.invalidateQueries({ queryKey: ['retornos'] });
    } catch (e) {
      toast.error(humanizeError(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section>
      <p className="eyebrow">{t('retornos.clienteEyebrow')}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('retornos.clienteTitulo')}</h2>
      <div className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
        {lista.length === 0 ? (
          <p className="py-3 text-base text-ink-muted">{t('retornos.clienteSem')}</p>
        ) : (
          lista.map((r) => (
            <div key={r.agendamentoId} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-semibold text-ink">{r.servicoNome}</p>
                <p className="num text-sm text-ink-muted">
                  {r.situacao === 'agendado' && r.agendadoEm
                    ? t('retornos.agendadoParaData', { data: dataBR(r.agendadoEm.slice(0, 10), lang) })
                    : t('retornos.retornoEmData', { data: dataBR(r.dataRetorno, lang) })}
                </p>
              </div>
              <Badge tone={TOM[r.situacao] ?? 'neutral'}>{t(`retornos.situacao.${r.situacao}`)}</Badge>
            </div>
          ))
        )}
        <button
          type="button"
          role="switch"
          aria-checked={recebe}
          disabled={salvando}
          onClick={alternar}
          className="flex w-full items-center gap-3 py-3 text-left disabled:opacity-60"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-primary">{t('retornos.clienteAvisos')}</span>
            <span className="block text-sm text-ink-muted">{t('retornos.clienteAvisosSub')}</span>
          </span>
          <ToggleTrack checked={recebe} />
        </button>
      </div>
    </section>
  );
}
