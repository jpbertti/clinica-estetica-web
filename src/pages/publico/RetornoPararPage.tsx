// Link "não quero mais receber" do e-mail de retorno (12.1 e 12.2). Sem login:
// o token é da cliente naquela clínica. Mostra se ela ainda recebe e deixa
// parar ou voltar a receber.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BellOff, BellRing } from 'lucide-react';
import { retornosRepo } from '@/repositories/retornos';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; msg: string }
  | { fase: 'pronto'; clinica: string; recebe: boolean; mudou: boolean };

export default function RetornoPararPage() {
  const { token } = useParams<{ token: string }>();
  const t = useT();
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    let cancel = false;
    const valido = !!token && /^[0-9a-f-]{36}$/i.test(token);
    if (!valido) {
      setEstado({ fase: 'erro', msg: t('retornos.pararInvalido') });
      return;
    }
    retornosRepo
      .infoPorToken(token)
      .then((r) => {
        if (cancel) return;
        setEstado(r ? { fase: 'pronto', clinica: r.clinica, recebe: r.recebe, mudou: false } : { fase: 'erro', msg: t('retornos.pararInvalido') });
      })
      .catch((e) => {
        if (!cancel) setEstado({ fase: 'erro', msg: humanizeError(e) });
      });
    return () => {
      cancel = true;
    };
  }, [token, t]);

  const definir = async (recebe: boolean) => {
    if (!token || estado.fase !== 'pronto') return;
    setSalvando(true);
    try {
      const agora = await retornosRepo.definirPorToken(token, recebe);
      setEstado({ ...estado, recebe: agora, mudou: true });
    } catch (e) {
      setEstado({ fase: 'erro', msg: humanizeError(e) });
    } finally {
      setSalvando(false);
    }
  };

  const recebe = estado.fase === 'pronto' && estado.recebe;
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-8">
      <main className="w-full max-w-md overflow-hidden rounded-3xl bg-bg-card shadow-elev">
        <div className="surface-dark px-6 py-5 text-center">
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white" aria-hidden>
            {recebe ? <BellRing className="h-6 w-6" /> : <BellOff className="h-6 w-6" />}
          </span>
          <h1 className="font-display text-xl font-bold text-white">
            {estado.fase === 'pronto' ? estado.clinica : t('retornos.pararTitulo')}
          </h1>
        </div>
        <div className="p-6">
          {estado.fase === 'carregando' && (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          )}
          {estado.fase === 'erro' && <p className="text-center text-base text-ink">{estado.msg}</p>}
          {estado.fase === 'pronto' && (
            <div className="flex flex-col gap-4 text-center">
              <p className="font-display text-lg font-bold text-primary" role="status">
                {estado.recebe
                  ? estado.mudou
                    ? t('retornos.pararVoltou')
                    : t('retornos.pararRecebe')
                  : t('retornos.pararParou')}
              </p>
              <p className="text-base text-ink-muted">
                {estado.recebe ? t('retornos.pararExplica') : t('retornos.pararExplicaParou')}
              </p>
              {estado.recebe ? (
                <Button size="lg" onClick={() => definir(false)} loading={salvando}>
                  {t('retornos.pararBotao')}
                </Button>
              ) : (
                <Button size="lg" variant="outline" onClick={() => definir(true)} loading={salvando}>
                  {t('retornos.pararVoltarBotao')}
                </Button>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
