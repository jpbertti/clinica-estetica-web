import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Prontuario } from '@/features/clientes/iconesAbasFicha';
import { useT } from '@/i18n';

/** Aviso para quem não atende a cliente (P-07), no lugar de uma lista vazia ou de um erro. */
export function ProntuarioRestrito({ onVoltar }: { onVoltar?: () => void }) {
  const t = useT();
  return (
    <EmptyState
      icon={<Prontuario />}
      title={t('prontuario.restrito')}
      description={t('prontuario.restritoDesc')}
      action={onVoltar && <Button variant="text" onClick={onVoltar}>{t('comum.voltar')}</Button>}
    />
  );
}
