import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { moeda } from '@/utils/format';
import { ResultScreen } from '@/components/common/ResultScreen';

export default function SucessoCancelamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const devolver = (useLocation().state as { devolver?: number } | null)?.devolver ?? 0;
  const goHome = () => navigate('/agenda', { replace: true });

  return (
    <ResultScreen
      tone="neutral"
      onClose={goHome}
      title={<>{t('sucesso.cancel.line1')}<br />{t('sucesso.cancel.line2')}</>}
      description={t('sucesso.cancel.desc')}
      primary={<Button size="lg" className="w-full" onClick={goHome}>{t('sucesso.backHome')}</Button>}
    >
      {devolver > 0 && (
        <div className="mt-6 w-full rounded-2xl bg-soft-green p-4 text-left">
          <p className="font-semibold text-primary">{t('sucesso.cancel.devolver', { valor: moeda(devolver) })}</p>
          <p className="mt-1 text-sm text-ink-muted">{t('sucesso.cancel.devolverApoio')}</p>
        </div>
      )}
    </ResultScreen>
  );
}
