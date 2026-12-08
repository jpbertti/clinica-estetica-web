import { useNavigate } from 'react-router-dom';
import { useT } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { ResultScreen } from '@/components/common/ResultScreen';

export default function SucessoManterAgendamentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const goHome = () => navigate('/agenda', { replace: true });

  return (
    <ResultScreen
      onClose={goHome}
      title={<>{t('sucesso.keep.line1')}<br />{t('sucesso.keep.line2')}</>}
      description={t('sucesso.keep.desc')}
      primary={<Button size="lg" className="w-full" onClick={goHome}>{t('sucesso.backHome')}</Button>}
    />
  );
}
