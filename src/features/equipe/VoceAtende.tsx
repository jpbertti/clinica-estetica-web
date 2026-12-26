import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { consultaAdminSemAtender } from '@/features/painel/consultas';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { incluirNaEquipe } from './incluirNaEquipe';

const Equipe = iconeSistema('equipe');

/**
 * "Você também atende?" (T-52): a dona que atende sozinha já tem conta e não
 * passa pelo cadastro de profissional. Some depois que ela aceita.
 */
export function VoceAtende({ onIncluida }: { onIncluida?: () => void }) {
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const [salvando, setSalvando] = useState(false);
  const { data: convidar } = useQuery({
    ...DE_APOIO,
    ...consultaAdminSemAtender(userId ?? '', clinicaId ?? ''),
    enabled: !!userId && !!clinicaId,
  });
  if (!convidar || !userId || !clinicaId) return null;

  const incluir = async () => {
    setSalvando(true);
    if (await incluirNaEquipe(userId, clinicaId)) onIncluida?.();
    setSalvando(false);
  };

  return (
    <section className="mb-8 flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary [&>svg]:h-5 [&>svg]:w-5">
          <Equipe />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-bold text-primary">{t('equipe.voceAtende.titulo')}</h2>
          <p className="text-sm text-ink-muted">{t('equipe.voceAtende.texto')}</p>
        </div>
      </div>
      <Button onClick={incluir} loading={salvando} className="shrink-0">
        {t('equipe.voceAtende.botao')}
      </Button>
    </section>
  );
}
