import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { onboardingRepo, type OnboardingStatus } from '@/repositories/onboarding';
import { guiaKey } from '@/lib/guia';
import { MenuItem, MenuList } from '@/components/ui/MenuList';
import { useAuth } from '@/stores/auth';
import { track } from '@/lib/analytics';
import { useT } from '@/i18n';
import { gravarLocal, lerLocal } from '@/lib/armazenamento';
import { AtalhoMeuPlano } from './AtalhoMeuPlano';

const Servicos = iconeSistema('vazio-procedimentos');
const Equipe = iconeSistema('adicionar-profissional');
const Horarios = iconeSistema('relogio');
const Clinica = iconeSistema('clinicas');
const Pagamento = iconeSistema('planos-cobrancas');
const Guia = iconeSistema('bussula');
const Correto = iconeSistema('correto');

/** Marca de "fechado" por clínica: a lista some até tudo ficar pronto. */
const dismissKey = (clinicaId: string) => `onboarding_dismissed_${clinicaId}`;

type Passo = {
  id: string;
  feito: boolean;
  to: string;
  Icon: ReturnType<typeof iconeSistema>;
};

function lerGuiaFeito(userId: string | null): boolean {
  if (!userId) return false;
  try {
    return window.localStorage.getItem(guiaKey(userId)) === 'feito';
  } catch {
    return false;
  }
}

/**
 * Primeiros passos no Painel: o que vale configurar logo no começo. Tudo é opcional;
 * a lista mostra o que já foi feito (consulta o banco) e pode ser fechada no X.
 * Some sozinha quando todos os passos estão prontos; no lugar dela fica o atalho Meu plano.
 *
 * `acoes` (as Ações rápidas do Painel) entram na ordem combinada com o usuário: com a lista
 * aberta, logo abaixo dela; com a lista fechada ou pronta, em primeiro e o Meu plano depois.
 */
export function OnboardingChecklist({ clinicaId, acoes }: { clinicaId: string; acoes?: ReactNode }) {
  const navigate = useNavigate();
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const [status, setStatus] = useState<OnboardingStatus | null>(null);
  const [fechado, setFechado] = useState(false);

  useEffect(() => {
    let cancel = false;
    setFechado(lerLocal(dismissKey(clinicaId)) === '1'); // sem armazenamento: mostra a lista
    onboardingRepo
      .getStatus(clinicaId)
      .then((s) => {
        if (!cancel) setStatus(s);
      })
      .catch(() => {
        if (!cancel) setStatus(null);
      });
    return () => {
      cancel = true;
    };
  }, [clinicaId]);

  const comPlano = (
    <>
      {acoes}
      <AtalhoMeuPlano clinicaId={clinicaId} />
    </>
  );
  if (!status) return <>{acoes}</>;
  if (fechado) return comPlano;

  const passos: Passo[] = [
    { id: 'service', feito: status.temServico, to: '/admin/servicos/novo', Icon: Servicos },
    { id: 'prof', feito: status.temProfissional, to: '/admin/profissionais/novo', Icon: Equipe },
    { id: 'hours', feito: status.temHorario, to: '/admin/horarios', Icon: Horarios },
    { id: 'identity', feito: status.temIdentidade, to: '/admin/configuracoes/dados', Icon: Clinica },
    { id: 'pay', feito: status.temPagamento, to: '/admin/configuracoes/pagamentos', Icon: Pagamento },
    { id: 'guide', feito: lerGuiaFeito(userId), to: '/admin?guia=1', Icon: Guia },
  ];
  const feitos = passos.filter((p) => p.feito).length;
  if (feitos === passos.length) return comPlano;

  const fechar = () => {
    gravarLocal(dismissKey(clinicaId), '1'); // sem armazenamento: só não lembra
    setFechado(true);
    track('onboarding_dispensado', { feitos, total: passos.length });
  };

  const ir = (p: Passo) => {
    track('onboarding_passo_click', { passo: p.id });
    navigate(p.to);
  };

  return (
    <>
      <section>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">{t('primeirosPassos.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('primeirosPassos.title')}</h2>
            <p className="mt-1 text-sm text-ink-muted">
              {t('primeirosPassos.progress', { feitos, total: passos.length })}
            </p>
          </div>
          <button type="button" onClick={fechar} className="icon-btn -mr-2 shrink-0" aria-label={t('primeirosPassos.close')} title={t('primeirosPassos.close')}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <MenuList>
          {passos.map((p) => (
            <MenuItem
              key={p.id}
              icone={p.feito ? <Correto /> : <p.Icon />}
              titulo={t(`primeirosPassos.${p.id}.title`)}
              descricao={p.feito ? t('primeirosPassos.done') : t(`primeirosPassos.${p.id}.desc`)}
              onClick={() => ir(p)}
            />
          ))}
        </MenuList>
      </section>
      {acoes}
    </>
  );
}
