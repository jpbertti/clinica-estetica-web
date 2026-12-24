import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, CreditCard, SearchX } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { useClinicSelection } from '@/stores/clinicSelection';
import { packagesRepo } from '@/repositories/packages';
import { professionalsRepo } from '@/repositories/professionals';
import { pagamentosRepo } from '@/repositories/pagamentos';
import { perfilRepo } from '@/repositories/perfil';
import { CpfModal } from '@/components/dialogs/CpfModal';
import type { PagamentoConfigPublico, ProfessionalModel } from '@/types/models';
import { moeda } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { Skeleton } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { Avatar } from '@/components/common/Avatar';
import { EmptyState } from '@/components/common/EmptyState';
import { FlowSteps } from '@/components/common/FlowSteps';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { PASSOS_PACOTE } from '@/hooks/usePassosReserva';
import { humanizeError } from '@/lib/errors';
import type { EstadoServico } from '@/types/navegacao';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { CupomNaConfirmacao } from '@/features/cuponsClinica/CupomNaConfirmacao';
import { esquecerCupomDoLink, lerCupomDoLink, type ResultadoCupom } from '@/features/cuponsClinica/cupons';
import { iconeSistema } from '@/components/icons/IconeSistema';

const SemProfissional = iconeSistema('sem-profissional');
const Brilho = iconeSistema('brilho');

export default function PacoteConfirmacaoPage() {
  const navigate = useNavigate();
  const t = useT();
  const { userId } = useAuth();
  const clinicaId = useClinicSelection((s) => s.id);
  const slug = useClinicSelection((s) => s.slug);
  const prefix = slug ? `/c/${slug}` : '';
  const location = useLocation();
  const pacote = (location.state as EstadoServico | null)?.pacote;

  const [professionals, setProfessionals] = useState<ProfessionalModel[]>([]);
  const [selectedProf, setSelectedProf] = useState<ProfessionalModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Pagamento online (item 3 da Etapa 6): só aparece se a clínica cobra pelo Asaas.
  const [payCfg, setPayCfg] = useState<PagamentoConfigPublico | null>(null);
  const [escolha, setEscolha] = useState<'online' | 'clinica' | null>(null);
  const [showCpf, setShowCpf] = useState(false);
  // Cupom da clínica conferido aqui (prévia); vai para o contrato ao confirmar.
  const [cupom, setCupom] = useState<ResultadoCupom | null>(null);
  const [codigoDoLink] = useState(() => lerCupomDoLink(slug));

  useEffect(() => {
    if (!clinicaId) return;
    pagamentosRepo.getConfigPublica(clinicaId).then(setPayCfg).catch(() => {});
  }, [clinicaId]);
  const pagaOnline = !!payCfg?.ativo && payCfg.provedor === 'asaas' && (payCfg.aceitaPix || payCfg.aceitaCartao);

  useEffect(() => {
    if (!pacote) return;
    (async () => {
      try {
        const list = await professionalsRepo.listByPackage(pacote.id);
        setProfessionals(list);
      } catch (e) {
        setError(humanizeError(e, t('reserva.loadProfsError')));
      } finally {
        setLoading(false);
      }
    })();
  }, [pacote, t]);

  if (!pacote) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<SearchX />}
        title={t('appCliente.pkgd.notFound')}
        description={t('naoEncontrado.svcDesc')}
        action={<Button onClick={() => navigate(`${prefix}/servicos`)}>{t('naoEncontrado.toServices')}</Button>}
      />
    );
  }

  const promo = pacote.precoPromocional != null && pacote.precoPromocional < pacote.valorTotal;
  const valor = promo ? pacote.precoPromocional! : pacote.valorTotal;
  // Com pagamento online, a cliente escolhe; sem ele, é sempre na clínica.
  const escolhaFinal = pagaOnline ? escolha : 'clinica';
  const online = escolhaFinal === 'online';
  const passos = online ? (['contratar', 'pagamento', 'sessoes'] as const) : PASSOS_PACOTE;
  const podeConfirmar = !!selectedProf && !!escolhaFinal;

  // Selecionar o profissional exige login (o pacote é contratado por cliente).
  // Sem login, manda pro /login preservando o retorno (com o pacote no state).
  const selecionarProf = (p: ProfessionalModel) => {
    if (!userId) {
      navigate('/login', { state: { from: location.pathname, fromState: { pacote } } });
      return;
    }
    setSelectedProf(p);
  };

  const contratar = async () => {
    if (!selectedProf || !userId || !clinicaId || !escolhaFinal) return;
    setSaving(true);
    setError(null);
    try {
      const contrato = await packagesRepo.hire(clinicaId, userId, pacote, {
        profissionalId: selectedProf.id,
        pagamentoEscolha: escolhaFinal,
      });
      // O cupom entra no contrato novo (o valor do contrato cai). Se não entrar
      // mais (ex.: esgotou agora), o pacote fica com o valor cheio e a cliente
      // é avisada.
      let total = valor;
      if (cupom) {
        try {
          const r = await cuponsClinicaRepo.aplicarNoPacote(contrato.id, cupom.codigo);
          total = r.total;
          toast.success(t('cupomClinica.aplicado', { codigo: r.codigo }));
        } catch (e) {
          toast.error(humanizeError(e, t('cupomClinica.erroAplicar')));
        }
      }
      esquecerCupomDoLink(slug);
      const sessoes = {
        pacote,
        profissional: selectedProf,
        contratoId: contrato.id,
        sessaoNumero: 1,
        // Veio do fluxo de contratação: a tela das sessões mostra o último passo.
        doFluxo: true,
        pagouOnline: online,
      };
      if (online) {
        // O valor cobrado sai do contrato, no servidor; aqui é só o resumo.
        navigate(`${prefix}/checkout`, {
          state: {
            bookingData: { serviceName: pacote.titulo, price: moeda(total), priceValue: total },
            contratoId: contrato.id,
            clinicaId,
            payCfg,
            successTo: `${prefix}/pacote-sessao-selecao`,
            successState: sessoes,
          },
        });
        return;
      }
      navigate(`${prefix}/pacote-sessao-selecao`, { state: sessoes });
    } catch (e) {
      setError(humanizeError(e, t('appCliente.pkgc.confirmError')));
    } finally {
      setSaving(false);
    }
  };

  // Pagamento online exige CPF (Asaas). Pede uma vez, antes de contratar.
  const confirmar = async () => {
    if (!online || !userId) return contratar();
    // Sem conseguir ler o CPF, pede de novo.
    const cpf = await perfilRepo.getCpf(userId).catch(() => null);
    if (cpf) return contratar();
    setShowCpf(true);
  };

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <FlowSteps<string> passos={passos} atual="contratar" />
        <PageHeader back fit title={t('appCliente.pkgc.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Resumo do pacote */}
          <section>
            <p className="eyebrow">{t('appCliente.pkgc.summaryEyebrow')}</p>
            <div className="mt-2 overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="flex items-center gap-4 px-5 py-4">
                {pacote.imagemUrl ? (
                  <img
                    loading="eager"
                    decoding="async"
                    src={pacote.imagemUrl}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                  />
                ) : (
                  <span className="grid h-14 w-14 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-bright">
                    <Brilho />
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold leading-snug text-primary">{pacote.titulo}</p>
                  <p className="text-sm text-ink-muted">
                    <span className="num">{pacote.quantidadeSessoes}</span> {t('appCliente.pkgd.sessions')}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-divider px-5 py-4">
                <span className="eyebrow-sm">{t('agendamentoDetalhe.totalPackage')}</span>
                <span className="flex items-baseline gap-2">
                  {(promo || cupom) && (
                    <span className="num text-sm text-ink-muted line-through">
                      {moeda(promo ? pacote.valorTotal : (cupom?.valorOriginal ?? valor))}
                    </span>
                  )}
                  <span key={cupom?.total ?? 'cheio'} className="anim-swap num text-xl font-bold text-primary">
                    {moeda(cupom ? cupom.total : valor)}
                  </span>
                </span>
              </div>
              {pagaOnline && escolha && (
                <div className="flex items-center justify-between gap-3 border-t border-divider px-5 py-4">
                  <span className="eyebrow-sm">{t('appCliente.pkgc.paymentRow')}</span>
                  <span className="text-sm font-semibold text-ink">
                    {escolha === 'online' ? t('opcoesPagamento.payOnlineTitle') : t('opcoesPagamento.payClinicTitle')}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Quem vai atender */}
          <section>
            <p className="eyebrow">{t('reserva.whoAttends')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.pkgc.chooseProf')}</h2>

            {loading ? (
              <div className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {[0, 1].map((i) => (
                  <div key={i} className="flex items-center gap-4 px-5 py-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-40 rounded-full" />
                      <Skeleton className="h-3 w-24 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : professionals.length === 0 ? (
              <div className="mt-4 rounded-2xl bg-bg-card shadow-card">
                <EmptyState variant="compact" icon={<SemProfissional />} title={t('appCliente.pkgc.noProfs')} />
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label={t('appCliente.pkgc.chooseProf')}
                className="mt-4 divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card"
              >
                {professionals.map((p) => {
                  const ativo = selectedProf?.id === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={ativo}
                      onClick={() => selecionarProf(p)}
                      className={cn(
                        'flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast',
                        ativo ? 'bg-primary/5' : 'hover:bg-bg',
                      )}
                    >
                      <Avatar src={p.avatarUrl} name={p.nomeCompleto} size={40} />
                      <div className="min-w-0 flex-1">
                        <p className="font-display text-lg font-bold text-primary">{p.nomeCompleto}</p>
                        <p className="text-sm text-ink-muted">{p.cargo ?? t('reserva.specialist')}</p>
                      </div>
                      <span
                        aria-hidden
                        className={cn(
                          'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-fast',
                          ativo ? 'border-primary' : 'border-divider',
                        )}
                      >
                        {ativo && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

          </section>

          {/* Como pagar: online agora ou na clínica */}
          {pagaOnline && (
            <section>
              <p className="eyebrow">{t('appCliente.pkgc.payEyebrow')}</p>
              <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.pkgc.payTitle')}</h2>
              <div role="radiogroup" aria-label={t('appCliente.pkgc.payTitle')} className="mt-4 space-y-3">
                <OpcaoPagamento
                  ativo={escolha === 'online'}
                  icone={<CreditCard />}
                  titulo={t('opcoesPagamento.payOnlineTitle')}
                  descricao={t('appCliente.pkgc.payOnlineSub')}
                  onClick={() => setEscolha('online')}
                />
                <OpcaoPagamento
                  ativo={escolha === 'clinica'}
                  icone={<Building2 />}
                  titulo={t('opcoesPagamento.payClinicTitle')}
                  descricao={t('appCliente.pkgc.payClinicSub')}
                  onClick={() => setEscolha('clinica')}
                />
              </div>
            </section>
          )}

          {userId && clinicaId && (
            <CupomNaConfirmacao
              clinicaId={clinicaId}
              alvo={{ pacoteId: pacote.id }}
              codigoDoLink={codigoDoLink}
              onMudou={setCupom}
            />
          )}

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
        </div>
      </div>

      <StickyActionBar stack>
        {/* Mesma largura da coluna do conteúdo. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
          <p className="text-center text-xs text-ink-muted">
            {!selectedProf
              ? t('appCliente.pkgc.pickProf')
              : !escolhaFinal
                ? t('appCliente.pkgc.payTitle')
                : online
                  ? t('appCliente.pkgc.finePrintOnline')
                  : t('appCliente.pkgc.finePrint')}
          </p>
          <Button size="lg" className="w-full" disabled={!podeConfirmar} loading={saving} onClick={confirmar}>
            {online ? t('appCliente.pkgc.confirmPayBtn') : t('appCliente.pkgc.confirmBtn')}
          </Button>
        </div>
      </StickyActionBar>

      {showCpf && userId && (
        <CpfModal
          userId={userId}
          onDone={() => {
            setShowCpf(false);
            void contratar();
          }}
          onClose={() => setShowCpf(false)}
        />
      )}
    </div>
  );
}

/** Opção de pagamento (rádio): ícone, nome em Playfair e o marcador à direita. */
function OpcaoPagamento({
  ativo,
  icone,
  titulo,
  descricao,
  onClick,
}: {
  ativo: boolean;
  icone: React.ReactNode;
  titulo: string;
  descricao: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onClick}
      className={cn(
        'press flex w-full items-center gap-4 rounded-2xl border bg-bg-card p-4 text-left shadow-card transition-colors duration-fast',
        ativo ? 'border-primary ring-2 ring-primary/15' : 'border-divider hover:border-primary/40',
      )}
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-base font-bold text-primary">{titulo}</span>
        <span className="block text-sm text-ink-muted">{descricao}</span>
      </span>
      <span
        aria-hidden
        className={cn(
          'grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 transition-colors duration-fast',
          ativo ? 'border-primary' : 'border-divider',
        )}
      >
        {ativo && <span className="h-2.5 w-2.5 rounded-full bg-primary" />}
      </span>
    </button>
  );
}
