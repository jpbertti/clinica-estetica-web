// Chave do lembrete automático (11.2, PR C3), na lista de orçamentos: 2 dias
// antes de vencer, a cliente recebe um aviso no app e um e-mail. Só o admin
// muda; o padrão é ligado.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import toast from 'react-hot-toast';
import { orcamentosRepo } from '@/repositories/orcamentos';
import { Toggle } from '@/components/ui/Toggle';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';

export function LembreteOrcamentos({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const qc = useQueryClient();
  const chave = ['orcamentos', 'lembrete', clinicaId];
  const { data: ativo, isSuccess } = useQuery({
    ...DE_APOIO,
    queryKey: chave,
    queryFn: () => orcamentosRepo.lembreteAtivo(clinicaId),
  });
  if (!isSuccess) return null;

  const mudar = async (v: boolean) => {
    qc.setQueryData(chave, v);
    try {
      await orcamentosRepo.salvarLembrete(clinicaId, v);
      toast.success(t(v ? 'orcamento.lembreteLigado' : 'orcamento.lembreteDesligado'));
    } catch (e) {
      qc.setQueryData(chave, !v);
      toast.error(humanizeError(e));
    }
  };

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1 md:text-right">
        <p className="text-sm font-semibold text-ink">{t('orcamento.lembreteTitulo')}</p>
        <p className="text-xs text-ink-muted">{t('orcamento.lembreteTexto')}</p>
      </div>
      <Toggle checked={!!ativo} onChange={mudar} label={t('orcamento.lembreteTitulo')} />
    </div>
  );
}
