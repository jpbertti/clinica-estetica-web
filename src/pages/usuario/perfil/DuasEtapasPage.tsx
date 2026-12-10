import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { ShieldCheck, ShieldOff } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import {
  codigoValido,
  confirmarCadastro,
  desativar,
  fatorAtivo,
  iniciarCadastro,
  type Cadastro2fa,
} from '@/lib/mfa';

type Estado =
  | { fase: 'carregando' }
  | { fase: 'desligado' }
  | { fase: 'cadastro'; cadastro: Cadastro2fa }
  | { fase: 'ligado'; factorId: string };

/**
 * Verificação em duas etapas (opcional): liga com o Google Authenticator (ou
 * outro app autenticador) lendo o QR code, ou desliga.
 */
export default function DuasEtapasPage() {
  const t = useT();
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [confirmarDesligar, setConfirmarDesligar] = useState(false);

  useEffect(() => {
    let vivo = true;
    fatorAtivo()
      .then((id) => vivo && setEstado(id ? { fase: 'ligado', factorId: id } : { fase: 'desligado' }))
      .catch((e) => {
        if (!vivo) return;
        toast.error(humanizeError(e, t('senha.doisFatores.erroCarregar')));
        setEstado({ fase: 'desligado' });
      });
    return () => {
      vivo = false;
    };
  }, [t]);

  const comecar = async () => {
    setErro(null);
    setOcupado(true);
    try {
      setEstado({ fase: 'cadastro', cadastro: await iniciarCadastro() });
      setCodigo('');
    } catch (e) {
      toast.error(humanizeError(e, t('senha.doisFatores.erroAtivar')));
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (estado.fase !== 'cadastro') return;
    setErro(null);
    if (!codigoValido(codigo)) {
      setErro(t('autenticacao.codigo.invalido'));
      return;
    }
    setOcupado(true);
    try {
      await confirmarCadastro(estado.cadastro.factorId, codigo.replace(/\s/g, ''));
      setEstado({ fase: 'ligado', factorId: estado.cadastro.factorId });
      toast.success(t('senha.doisFatores.ativado'));
    } catch (err) {
      setErro(humanizeError(err, t('autenticacao.codigo.errado')));
    } finally {
      setOcupado(false);
    }
  };

  const desligar = async () => {
    if (estado.fase !== 'ligado') return;
    setOcupado(true);
    try {
      await desativar(estado.factorId);
      setEstado({ fase: 'desligado' });
      toast.success(t('senha.doisFatores.desativado'));
    } catch (e) {
      toast.error(humanizeError(e, t('senha.doisFatores.erroDesativar')));
    } finally {
      setOcupado(false);
      setConfirmarDesligar(false);
    }
  };

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-3xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('senha.doisFatores.title')} className="mb-0" />
        </div>

        <div className="space-y-6 px-4 py-6 md:px-6 lg:px-8">
          <p className="text-sm text-ink-light">{t('senha.doisFatores.intro')}</p>

          {estado.fase === 'carregando' && <Loading />}

          {estado.fase === 'desligado' && (
            <section className="space-y-4 rounded-2xl bg-bg-card p-5 shadow-card">
              <p className="flex items-center gap-2 font-semibold text-ink">
                <ShieldOff className="h-5 w-5 text-ink-muted" aria-hidden />
                {t('senha.doisFatores.statusOff')}
              </p>
              <p className="text-sm text-ink-muted">{t('senha.doisFatores.opcional')}</p>
              <Button onClick={comecar} loading={ocupado}>
                {t('senha.doisFatores.ativar')}
              </Button>
            </section>
          )}

          {estado.fase === 'cadastro' && (
            <form onSubmit={confirmar} noValidate className="space-y-5 rounded-2xl bg-bg-card p-5 shadow-card">
              <ol className="list-decimal space-y-1 pl-5 text-sm text-ink">
                <li>{t('senha.doisFatores.passo1')}</li>
                <li>{t('senha.doisFatores.passo2')}</li>
                <li>{t('senha.doisFatores.passo3')}</li>
              </ol>
              <img
                src={estado.cadastro.qrCode}
                alt={t('senha.doisFatores.qrAlt')}
                loading="lazy"
                decoding="async"
                width={192}
                height={192}
                className="mx-auto h-48 w-48 rounded-xl bg-white p-2"
              />
              <div className="text-center text-sm text-ink-muted">
                <p>{t('senha.doisFatores.semCamera')}</p>
                <code className="mt-1 inline-block break-all rounded-xl bg-bg px-3 py-1 font-mono text-sm text-ink select-all">
                  {estado.cadastro.segredo}
                </code>
              </div>
              <Input
                label={t('autenticacao.codigo.label')}
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9 ]*"
                maxLength={7}
                value={codigo}
                onChange={(e) => {
                  setCodigo(e.target.value.replace(/[^\d ]/g, ''));
                  setErro(null);
                }}
                placeholder="000 000"
                error={erro ?? undefined}
              />
              <div className="flex flex-wrap gap-3">
                <Button type="submit" loading={ocupado}>
                  {t('senha.doisFatores.confirmar')}
                </Button>
                <Button type="button" variant="cancel" onClick={() => setEstado({ fase: 'desligado' })} disabled={ocupado}>
                  {t('comum.cancelar')}
                </Button>
              </div>
            </form>
          )}

          {estado.fase === 'ligado' && (
            <section className="space-y-4 rounded-2xl bg-bg-card p-5 shadow-card">
              <p className="flex items-center gap-2 font-semibold text-primary">
                <ShieldCheck className="h-5 w-5" aria-hidden />
                {t('senha.doisFatores.statusOn')}
              </p>
              <p className="text-sm text-ink-muted">{t('senha.doisFatores.onDesc')}</p>
              <Button variant="danger" onClick={() => setConfirmarDesligar(true)}>
                {t('senha.doisFatores.desativar')}
              </Button>
            </section>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmarDesligar}
        title={t('senha.doisFatores.desativarTitle')}
        message={t('senha.doisFatores.desativarMsg')}
        confirmLabel={t('senha.doisFatores.desativar')}
        variant="danger"
        loading={ocupado}
        onConfirm={desligar}
        onCancel={() => setConfirmarDesligar(false)}
      />
    </div>
  );
}
