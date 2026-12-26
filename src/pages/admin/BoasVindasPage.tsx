import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ResultScreen } from '@/components/common/ResultScreen';
import { Button } from '@/components/ui/Button';
import { guiaKey } from '@/lib/guia';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { useT } from '@/i18n';
import { gravarLocal } from '@/lib/armazenamento';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Brilho = iconeSistema('brilho');
const Bussula = iconeSistema('bussula');

/**
 * Primeira tela depois do cadastro da clínica: dá as boas-vindas, mostra até quando
 * vai o teste grátis e pergunta se a dona quer o guia do painel (pode pular).
 */
export default function BoasVindasPage() {
  const t = useT();
  const navigate = useNavigate();
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const nomeComercial = useAppConfig((s) => s.nomeComercial);

  const { data: assinatura } = useQuery({
    ...DE_APOIO,
    queryKey: ['assinatura', clinicaId],
    enabled: !!clinicaId,
    queryFn: () => subscriptionsRepo.getByClinica(clinicaId as string),
  });

  const primeiroNome = (userNome ?? '').trim().split(/\s+/)[0];
  const trialAte = assinatura?.trialAte
    ? new Date(assinatura.trialAte)
        .toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })
        .replace(/\./g, '')
        .replace(/ de /g, ' ')
    : null;

  const pular = () => {
    if (userId) gravarLocal(guiaKey(userId), 'pulado'); // sem armazenamento: só não lembra
    navigate('/admin', { replace: true });
  };

  return (
    <ResultScreen
      icon={<Brilho />}
      title={primeiroNome ? t('boasVindas.titulo', { nome: primeiroNome }) : t('boasVindas.tituloSemNome')}
      badge={
        trialAte ? (
          <span className="inline-flex h-8 items-center rounded-full bg-soft-gold/60 px-4 text-xs font-semibold text-primary">
            {t('boasVindas.trialAte', { data: trialAte })}
          </span>
        ) : undefined
      }
      description={t('boasVindas.descricao', { clinica: nomeComercial || t('boasVindas.suaClinica') })}
      onClose={pular}
      primary={
        <Button size="lg" className="w-full" leftIcon={<Bussula className="h-5 w-5" />} onClick={() => navigate('/admin?guia=1', { replace: true })}>
          {t('boasVindas.fazerGuia')}
        </Button>
      }
      secondary={
        <Button variant="cancel" size="lg" className="w-full" onClick={pular}>
          {t('boasVindas.pularGuia')}
        </Button>
      }
    >
      <div className="rounded-2xl bg-bg-card p-5 shadow-card">
        <p className="eyebrow">{t('boasVindas.guiaEyebrow')}</p>
        <h2 className="font-display text-xl font-bold text-primary">{t('boasVindas.guiaPergunta')}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t('boasVindas.guiaTexto')}</p>
      </div>
    </ResultScreen>
  );
}
