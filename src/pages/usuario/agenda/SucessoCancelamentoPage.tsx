import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { ResultScreen } from '@/components/common/ResultScreen';

export default function SucessoCancelamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const goHome = () => navigate('/agenda', { replace: true });

  return (
    <ResultScreen
      tone="neutral"
      onClose={goHome}
      title={<>{t('sucesso.cancel.line1')}<br />{t('sucesso.cancel.line2')}</>}
      description={t('sucesso.cancel.desc')}
      primary={<Button size="lg" className="w-full" onClick={goHome}>{t('sucesso.backHome')}</Button>}
    />
  );
}
