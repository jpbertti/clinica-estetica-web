import { useNavigate } from 'react-router-dom';
import { Building2, LogOut, ShieldCheck, UserCog } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useSairDaConta } from '@/features/auth/useSairDaConta';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Clinicas = iconeSistema('clinicas');

/**
 * Mostrada quando o profissional/admin tem mais de 1 clínica vinculada e
 * ainda não definiu uma como ativa. Após escolher, vai para a home do papel.
 */
export default function EscolherClinicaPage() {
  const navigate = useNavigate();
  const t = useT();
  const {
    clinicasAcessiveis,
    setClinicaAtiva,
    userNome,
    isAdmin,
  } = useAuth();
  const sairDaConta = useSairDaConta('equipe');
  const admin = isAdmin();

  const handlePick = (clinicaId: string) => {
    setClinicaAtiva(clinicaId);
    // Decide home: se o papel naquela clínica for admin, vai pra /admin; senão /profissional
    const acc = clinicasAcessiveis.find((c) => c.clinicaId === clinicaId);
    if (acc?.papel === 'admin') {
      navigate('/admin', { replace: true });
    } else {
      navigate('/profissional/agenda', { replace: true });
    }
  };

  return (
    <div className="min-h-dvh bg-bg py-10 px-4 md:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <header className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold text-primary">
              {t('escolherClinica.hello')}{userNome ? `, ${userNome.split(' ')[0]}` : ''}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {t('escolherClinica.subtitle')}
              {admin ? t('escolherClinica.adminHint') : ''}
            </p>
          </div>
          <button type="button"
            onClick={() => { void sairDaConta(); }}
            className="inline-flex items-center gap-2 text-sm font-semibold text-status-error hover:underline"
          >
            <LogOut className="h-4 w-4" />
            {t('escolherClinica.logout')}
          </button>
        </header>

        {clinicasAcessiveis.length === 0 && (
          <EmptyState
            icon={<Clinicas />}
            title={t('escolherClinica.emptyTitle')}
            description={t('escolherClinica.emptyDesc')}
            action={
              <Button variant="outline" onClick={() => navigate('/cadastro-clinica')}>
                {t('escolherClinica.emptyAction')}
              </Button>
            }
          />
        )}

        <ul className="space-y-3">
          {clinicasAcessiveis.map((c) => {
            const isAdminPapel = c.papel === 'admin';
            return (
              <li key={c.clinicaId}>
                <button type="button"
                  onClick={() => handlePick(c.clinicaId)}
                  className={cn(
                    'flex w-full items-center gap-4 rounded-2xl bg-bg-card p-4 text-left shadow-card transition hover:shadow-elev',
                  )}
                >
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-divider bg-soft-green">
                    {c.logoUrl ? (
                      <img loading="lazy" decoding="async" src={c.logoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <Building2 className="h-7 w-7 text-primary" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-base font-bold text-primary">
                      {c.nome}
                    </p>
                    <p className="eyebrow-sm mt-0.5 inline-flex items-center gap-1">
                      {isAdminPapel ? (
                        <>
                          <ShieldCheck className="h-3 w-3" />
                          {t('escolherClinica.admin')}
                        </>
                      ) : (
                        <>
                          <UserCog className="h-3 w-3" />
                          {t('comum.profissional')}
                        </>
                      )}
                    </p>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
