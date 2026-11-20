import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CalendarDays,
  Coins,
  Copy,
  FileSignature,
  FileText,
  Images,
  Layers,
  Mail,
  MessageSquare,
  MoreVertical,
  Phone,
  ShoppingBag,
  Star,
  User as UserIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  anamneseRepo,
  appointmentsRepo,
  caixaRepo,
  clientsRepo,
  evaluationsRepo,
  packagesRepo,
  productsRepo,
  termosAssinadosRepo,
  fotosAntesDepoisRepo,
} from '@/repositories';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PaymentDialog, type PaymentResult } from '@/components/dialogs/PaymentDialog';
import type {
  AppointmentModel,
  EvaluationModel,
  FichaAnamneseModel,
  FotoSessaoModel,
  PacoteContratadoModel,
  ProfileModel,
  TermoAssinadoModel,
} from '@/types/models';
import { ProntuarioList } from '@/features/anamnese/components/ProntuarioList';
import { TermosList } from '@/features/termos/components/TermosList';
import { FotosList } from '@/features/fotos/components/FotosList';
import { AppointmentActionsModal } from '@/features/atendimentos/AppointmentActionsModal';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { cn } from '@/lib/cn';
import { currency, dateBR, dateTimeBR } from '@/utils/format';
import { getPaymentInfo } from '@/utils/formaPagamento';
import { useT } from '@/i18n';

type Tab = 'info' | 'agendamentos' | 'produtos' | 'pacotes' | 'avaliacoes' | 'prontuario' | 'termos' | 'fotos' | 'fidelidade';

const FORMA_KEY: Record<string, string> = {
  dinheiro: 'forma.dinheiro',
  pix: 'forma.pix',
  cartao_credito: 'forma.cartao_credito',
  cartao_debito: 'forma.cartao_debito',
  convenio: 'forma.convenio',
  transferencia: 'forma.transferencia',
  outro: 'forma.outro',
};

const STATUS_KEY: Record<string, string> = {
  pendente: 'status.pendente',
  confirmado: 'status.confirmado',
  concluido: 'status.concluido',
  cancelado: 'status.cancelado',
  no_show: 'status.no_show',
  ausente: 'status.ausente',
};
/** Rótulo de status em maiúsculas, traduzido. */
const statusLabel = (t: (k: string) => string, s: string) =>
  (STATUS_KEY[s] ? t(STATUS_KEY[s]) : s).toUpperCase();

const STATUS_TONE: Record<string, 'warning' | 'info' | 'success' | 'error' | 'neutral'> = {
  pendente: 'warning',
  confirmado: 'info',
  concluido: 'success',
  cancelado: 'error',
  no_show: 'warning',
  ausente: 'warning',
};

export default function AdminDetalhesClientePage() {
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const { id = '' } = useParams<{ id: string }>();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin);
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;
  const [searchParams] = useSearchParams();
  // Atalho vindo da agenda: ?tab=prontuario|termos&novo=1&ag=<agendamentoId>
  const queryTab = searchParams.get('tab') as Tab | null;
  const agParam = searchParams.get('ag') ?? '';
  const autoNew = searchParams.get('novo') === '1';
  const [tab, setTab] = useState<Tab>(
    queryTab === 'prontuario' || queryTab === 'termos' || queryTab === 'fotos' ? queryTab : 'info'
  );
  const [loading, setLoading] = useState(true);
  const [client, setClient] = useState<(ProfileModel & { observacoes?: string | null; ativo?: boolean }) | null>(null);
  const [appointments, setAppointments] = useState<AppointmentModel[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [packages, setPackages] = useState<PacoteContratadoModel[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationModel[]>([]);
  const [fichas, setFichas] = useState<FichaAnamneseModel[]>([]);
  const [termos, setTermos] = useState<TermoAssinadoModel[]>([]);
  const [fotos, setFotos] = useState<FotoSessaoModel[]>([]);

  // dialogs
  const [actionAppt, setActionAppt] = useState<AppointmentModel | null>(null);
  const [evaluationDetail, setEvaluationDetail] = useState<EvaluationModel | null>(null);
  const [productDetail, setProductDetail] = useState<any | null>(null);
  const [packageDetail, setPackageDetail] = useState<PacoteContratadoModel | null>(null);
  const [packageAppts, setPackageAppts] = useState<AppointmentModel[]>([]);
  const [packageApptsLoading, setPackageApptsLoading] = useState(false);
  const [payPackage, setPayPackage] = useState<PacoteContratadoModel | null>(null);
  const { descontoMaximoPercentual } = useAppConfig();

  const load = async () => {
    if (!id || !clinicaAtivaId) return;
    setLoading(true);
    try {
      const [c, ags, evs, pks, prods, fchs, trms, fts] = await Promise.all([
        clientsRepo.getById(id),
        appointmentsRepo.listAll({ clinicaId: clinicaAtivaId, clienteId: id }),
        evaluationsRepo.listByClient(id),
        packagesRepo.listContractedByClient(id),
        productsRepo.getPurchasesByClient(id),
        anamneseRepo.listByClient(id).catch(() => []),
        termosAssinadosRepo.listByClient(id).catch(() => []),
        fotosAntesDepoisRepo.listByClient(id).catch(() => []),
      ]);
      setClient(c as any);
      setAppointments(ags);
      setEvaluations(evs);
      setPackages(pks);
      setProducts(prods ?? []);
      setFichas(fchs);
      setTermos(trms);
      setFotos(fts);
    } catch (e: any) {
      toast.error(e?.message ?? t('clidet.loadError'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const openPackage = async (pkg: PacoteContratadoModel) => {
    setPackageDetail(pkg);
    setPackageApptsLoading(true);
    try {
      const list = await appointmentsRepo.listByPackageContract(pkg.id);
      setPackageAppts(list);
    } catch (e: any) {
      toast.error(e?.message ?? t('clidet.loadSessionsError'));
    } finally {
      setPackageApptsLoading(false);
    }
  };

  // Pacote: o valor a cobrar é o promocional (se houver) ou o total do pacote.
  const packageAmount = (pkg: PacoteContratadoModel) => {
    const t = pkg.template;
    const promo = t?.precoPromocional;
    const total = t?.valorTotal ?? Number(pkg.valorPago ?? 0);
    return promo != null && promo < (total ?? Infinity) ? promo : (total ?? 0);
  };

  const handlePackagePayment = async (result: PaymentResult) => {
    if (!payPackage || !clinicaAtivaId) return;
    const caixa = await caixaRepo.current(clinicaAtivaId).catch(() => null);
    if (!caixa) {
      toast.error(t('clidet.openCashFirst'));
      return;
    }
    await packagesRepo.registerPayment({
      contratoId: payPackage.id,
      caixaId: caixa.id,
      formaPagamento: result.forma_pagamento,
      parcelas: result.parcelas,
      valor: result.valor_total,
    });
    toast.success(t('clidet.pkgPaymentReceived'));
    setPayPackage(null);
    setPackageDetail(null);
    await load();
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} ${t('clidet.copiedSuffix')}`);
    } catch {/* ignora */}
  };

  if (loading) return <Loading />;
  if (!client) return <EmptyState title={t('clidet.notFound')} />;

  return (
    <div>
      <PageHeader
        title={client.nomeCompleto}
        subtitle={t('clidet.subtitle')}
        actions={
          <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(`${isProf ? '/profissional' : '/admin'}/clientes`)}>
            {t('common.voltar')}
          </Button>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-4">
        <Avatar src={client.avatarUrl} name={client.nomeCompleto} size={72} />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl font-bold text-primary">{client.nomeCompleto}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Mail className="h-3 w-3" /> {client.email ?? '—'}
            </span>
            <span className="inline-flex items-center gap-1">
              <Phone className="h-3 w-3" /> {client.telefone ?? '—'}
            </span>
            {client.criadoEm && (
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="h-3 w-3" /> {t('clidet.clientSince')} {dateBR(client.criadoEm)}
              </span>
            )}
            {client.ativo === false && <Badge tone="error">{t('cli.badgeInactive')}</Badge>}
          </div>
        </div>
      </Card>

      {/* Tabs */}
      <div className="mb-4 flex gap-2 overflow-x-auto rounded-lg border border-divider bg-white p-1 shadow-card">
        {(
          [
            { id: 'info', label: t('clidet.tabInfo'), icon: <UserIcon className="h-4 w-4" /> },
            { id: 'agendamentos', label: t('nav.agendamentos'), icon: <CalendarDays className="h-4 w-4" /> },
            { id: 'produtos', label: t('nav.produtos'), icon: <ShoppingBag className="h-4 w-4" /> },
            { id: 'pacotes', label: t('prof.novoag.packages'), icon: <Layers className="h-4 w-4" /> },
            { id: 'avaliacoes', label: t('dash.reviews'), icon: <Star className="h-4 w-4" /> },
            { id: 'prontuario', label: t('clidet.tabProntuario'), icon: <FileText className="h-4 w-4" /> },
            { id: 'termos', label: t('clidet.tabTermos'), icon: <FileSignature className="h-4 w-4" /> },
            { id: 'fotos', label: t('clidet.tabFotos'), icon: <Images className="h-4 w-4" /> },
            { id: 'fidelidade', label: t('nav.fidelidade'), icon: <Coins className="h-4 w-4" /> },
          ] as { id: Tab; label: string; icon: React.ReactNode }[]
        ).map((tb) => (
          <button
            key={tb.id}
            onClick={() => setTab(tb.id)}
            className={cn(
              'inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-semibold transition',
              tab === tb.id ? 'bg-primary text-white shadow-card' : 'text-ink-muted hover:bg-bg'
            )}
          >
            {tb.icon}
            {tb.label}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('clidet.contactData')}</h3>
            <InfoRow icon={<Mail className="h-4 w-4" />} label={t('prof.perfil.email')} value={client.email ?? '—'} onCopy={() => copy(client.email ?? '', t('prof.perfil.email'))} copyTitle={t('common.copiar')} />
            <InfoRow icon={<Phone className="h-4 w-4" />} label={t('prof.perfil.phone')} value={client.telefone ?? '—'} onCopy={() => copy(client.telefone ?? '', t('prof.perfil.phone'))} copyTitle={t('common.copiar')} />
            <InfoRow icon={<CalendarDays className="h-4 w-4" />} label={t('clidet.registration')} value={dateBR(client.criadoEm)} copyTitle={t('common.copiar')} />
          </Card>
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('common.observacoes')}</h3>
            <p className="whitespace-pre-line text-sm text-ink">
              {client.observacoes?.trim() || (
                <span className="text-ink-muted">{t('clidet.noObs')}</span>
              )}
            </p>
          </Card>
        </div>
      )}

      {tab === 'agendamentos' && (
        <AppointmentsList appointments={appointments} onAction={setActionAppt} />
      )}

      {tab === 'produtos' && (
        <ProductsList products={products} onOpenDetail={setProductDetail} />
      )}

      {tab === 'pacotes' && (
        <PackagesList packages={packages} onOpenDetail={openPackage} />
      )}

      {tab === 'avaliacoes' && (
        <EvaluationsList evaluations={evaluations} onOpenDetail={setEvaluationDetail} />
      )}

      {tab === 'prontuario' && (
        <ProntuarioList
          fichas={fichas}
          basePath={basePath}
          canDelete={isAdmin()}
          autoNew={autoNew}
          onOpen={(fichaId) => navigate(`${basePath}/anamnese/${fichaId}`)}
          onNew={(modeloId: string) =>
            navigate(`${basePath}/anamnese/nova?modelo=${modeloId}${agParam ? `&ag=${agParam}` : ''}`)
          }
          onChanged={load}
        />
      )}

      {tab === 'termos' && (
        <TermosList
          termos={termos}
          canDelete={isAdmin()}
          autoNew={autoNew}
          onOpen={(termoId) => navigate(`${basePath}/termo/${termoId}`)}
          onNew={(modeloId: string) =>
            navigate(`${basePath}/termo/novo?modelo=${modeloId}${agParam ? `&ag=${agParam}` : ''}`)
          }
          onChanged={load}
        />
      )}

      {tab === 'fotos' && (
        <FotosList
          fotos={fotos}
          canDelete={isAdmin()}
          autoNew={autoNew}
          onOpen={(sessaoId) => navigate(`${basePath}/foto/${sessaoId}`)}
          onNew={() => navigate(`${basePath}/foto/nova${agParam ? `?ag=${agParam}` : ''}`)}
          onChanged={load}
        />
      )}

      {tab === 'fidelidade' && clinicaAtivaId && id && (
        <ClientLoyaltyTab clinicaId={clinicaAtivaId} clienteId={id} />
      )}

      {actionAppt && (
        <AppointmentActionsModal
          appointment={actionAppt}
          basePath={basePath}
          clinicaId={clinicaAtivaId}
          actorId={userId}
          onClose={() => setActionAppt(null)}
          onChanged={() => { setActionAppt(null); load(); }}
        />
      )}

      <EvaluationDetailModal evaluation={evaluationDetail} onClose={() => setEvaluationDetail(null)} />
      <ProductDetailModal product={productDetail} onClose={() => setProductDetail(null)} />
      <PackageDetailModal
        pkg={packageDetail}
        appts={packageAppts}
        loading={packageApptsLoading}
        canReceive={isAdmin()}
        onReceivePayment={(p) => setPayPackage(p)}
        onClose={() => {
          setPackageDetail(null);
          setPackageAppts([]);
        }}
      />

      <PaymentDialog
        open={!!payPackage}
        appointment={
          payPackage
            ? ({
                servicoNome: payPackage.template?.titulo ?? 'Pacote',
                valorTotal: packageAmount(payPackage),
                valorOriginal: packageAmount(payPackage),
              } as unknown as AppointmentModel)
            : null
        }
        descontoMaximoPercentual={descontoMaximoPercentual ?? 100}
        onClose={() => setPayPackage(null)}
        onConfirm={handlePackagePayment}
      />
    </div>
  );
}

function InfoRow({
  icon,
  label,
  value,
  onCopy,
  copyTitle,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onCopy?: () => void;
  copyTitle: string;
}) {
  return (
    <div className="flex items-center gap-3 py-2">
      <span className="rounded-full bg-bg p-2 text-primary">{icon}</span>
      <div className="flex-1">
        <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{label}</p>
        <p className="text-sm text-ink">{value}</p>
      </div>
      {onCopy && value !== '—' && (
        <button onClick={onCopy} className="rounded-md p-2 text-ink-muted hover:bg-bg hover:text-primary" title={copyTitle}>
          <Copy className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

function AppointmentsList({
  appointments,
  onAction,
}: {
  appointments: AppointmentModel[];
  onAction: (a: AppointmentModel) => void;
}) {
  const t = useT();
  if (appointments.length === 0)
    return <EmptyState icon={<Calendar className="h-10 w-10" />} title={t('clidet.noAppts')} />;
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {appointments.map((a) => (
          <li key={a.id} className="flex items-start gap-3 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-base font-bold text-primary">{a.servicoNome ?? t('common.servico')}</p>
              <dl className="mt-1.5 space-y-1">
                <ApptInfo label={t('common.data')} value={dateTimeBR(a.dataHora)} />
                <ApptInfo label={t('common.profissional')} value={a.profissionalNome ?? '—'} />
                <ApptInfo label={t('common.status')}>
                  <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{statusLabel(t, a.status)}</Badge>
                </ApptInfo>
                {(() => {
                  const pi = getPaymentInfo(a);
                  const blocked = a.status === 'no_show' || a.status === 'ausente';
                  return (
                    <>
                      <ApptInfo label={t('clidet.payment')}>
                        {pi.isPaid && !blocked ? (
                          <Badge tone="success">{t('clidet.paidBadge')}{pi.formaLabel ? ` · ${pi.formaLabel}` : ''}</Badge>
                        ) : pi.isSinal && !blocked ? (
                          <Badge tone="warning">{t('clidet.sinalBadge')}{pi.formaLabel ? ` · ${pi.formaLabel}` : ''}</Badge>
                        ) : (
                          <Badge tone="neutral">{t('clidet.unpaidBadge')}</Badge>
                        )}
                      </ApptInfo>
                      {a.valorTotal != null && <ApptInfo label={t('common.valor')} value={currency(a.valorTotal)} />}
                      {pi.isSinal && !blocked && (
                        <>
                          <ApptInfo label={t('clidet.paid')} value={currency(pi.paidAmount)} />
                          <ApptInfo label={t('clidet.remaining')} value={currency(pi.remaining)} />
                        </>
                      )}
                    </>
                  );
                })()}
              </dl>
            </div>
            <button
              onClick={() => onAction(a)}
              aria-label={t('common.acoes')}
              title={t('common.acoes')}
              className="flex shrink-0 items-center gap-2 rounded-lg border border-divider px-2.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-bg sm:px-3"
            >
              <MoreVertical className="h-4 w-4" />
              <span className="hidden sm:inline">{t('common.acoes')}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ApptInfo({ label, value, children }: { label: string; value?: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <dt className="w-24 shrink-0 font-bold uppercase tracking-wide text-ink-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-ink">{children ?? value}</dd>
    </div>
  );
}

function ProductsList({ products, onOpenDetail }: { products: any[]; onOpenDetail: (p: any) => void }) {
  const t = useT();
  if (products.length === 0)
    return <EmptyState icon={<ShoppingBag className="h-10 w-10" />} title={t('clidet.noProducts')} />;
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {products.map((p) => (
          <li key={p.id}>
            <button
              onClick={() => onOpenDetail(p)}
              className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-bg"
            >
              <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-soft-green">
                {p.produtos?.imagem_url ? (
                  <img src={p.produtos.imagem_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-primary">
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="truncate font-display text-base font-bold text-primary">
                  {p.produtos?.nome ?? t('common.produto')}
                </p>
                <p className="text-xs text-ink-muted">
                  {p.quantidade ?? 1}× · {dateBR(p.criado_em)}
                </p>
              </div>
              <p className="font-bold text-accent">{currency(Number(p.valor_total ?? 0))}</p>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PackagesList({
  packages,
  onOpenDetail,
}: {
  packages: PacoteContratadoModel[];
  onOpenDetail: (p: PacoteContratadoModel) => void;
}) {
  const t = useT();
  if (packages.length === 0)
    return <EmptyState icon={<Layers className="h-10 w-10" />} title={t('clidet.noPackages')} />;
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {packages.map((pkg) => {
        const progress = pkg.sessoesTotais > 0 ? (pkg.sessoesRealizadas ?? 0) / pkg.sessoesTotais : 0;
        return (
          <Card key={pkg.id}>
            <div className="flex items-start justify-between gap-2">
              <p className="font-display text-base font-bold text-primary">
                {pkg.template?.titulo ?? t('clidet.pkgFallback')}
              </p>
              <Badge
                tone={pkg.status === 'concluido' ? 'success' : pkg.status === 'cancelado' ? 'error' : 'warning'}
              >
                {statusLabel(t, pkg.status)}
              </Badge>
            </div>
            <p className="mt-2 text-xs text-ink-muted">
              {(pkg.sessoesRealizadas ?? 0)}/{pkg.sessoesTotais} {t('clidet.sessionsDone')}
            </p>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-divider">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
            </div>
            <p className="mt-2 text-[11px] font-bold">
              {pkg.pago || pkg.caixaId ? (
                <span className="text-status-success">{t('clidet.paidBadge')}</span>
              ) : pkg.status === 'cancelado' ? (
                <span className="text-ink-muted">—</span>
              ) : (
                <span className="text-status-error">{t('clidet.unpaidBadge')}</span>
              )}
            </p>
            <div className="mt-2 flex items-center justify-between">
              <p className="text-[11px] text-ink-muted">{t('clidet.contractedOn')} {dateBR(pkg.dataContratacao)}</p>
              {pkg.status !== 'cancelado' && (
                <Button variant="text" size="sm" onClick={() => onOpenDetail(pkg)}>
                  {t('common.verDetalhes')}
                </Button>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function EvaluationsList({
  evaluations,
  onOpenDetail,
}: {
  evaluations: EvaluationModel[];
  onOpenDetail: (e: EvaluationModel) => void;
}) {
  const t = useT();
  if (evaluations.length === 0)
    return <EmptyState icon={<Star className="h-10 w-10" />} title={t('clidet.noEvaluations')} />;
  return (
    <Card className="!p-0">
      <ul className="divide-y divide-divider">
        {evaluations.map((ev) => (
          <li key={ev.id}>
            <button
              onClick={() => onOpenDetail(ev)}
              className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-bg"
            >
              <div className="flex-1 min-w-0">
                <p className="truncate font-display text-base font-bold text-primary">
                  {ev.serviceName ?? t('common.servico')}
                </p>
                <div className="mt-1 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Star
                      key={i}
                      className={cn(
                        'h-4 w-4',
                        i <= ev.nota ? 'fill-accent text-accent-bright' : 'text-divider'
                      )}
                    />
                  ))}
                </div>
                {ev.comentario && (
                  <p className="mt-1 line-clamp-2 text-xs text-ink-muted">{ev.comentario}</p>
                )}
                <p className="mt-1 text-[11px] text-ink-muted">{dateBR(ev.criadoEm)}</p>
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function EvaluationDetailModal({
  evaluation,
  onClose,
}: {
  evaluation: EvaluationModel | null;
  onClose: () => void;
}) {
  const t = useT();
  return (
    <Modal
      open={!!evaluation}
      onClose={onClose}
      title={t('clidet.evalSummary')}
      icon={<Star className="h-5 w-5" />}
      size="sm"
    >
      {evaluation && (
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <Star
                key={i}
                className={cn(
                  'h-6 w-6',
                  i <= evaluation.nota ? 'fill-accent text-accent-bright' : 'text-divider'
                )}
              />
            ))}
          </div>
          <div className="space-y-1">
            <p><strong className="text-ink-muted">{t('common.servico')}:</strong> {evaluation.serviceName ?? '—'}</p>
            <p><strong className="text-ink-muted">{t('common.profissional')}:</strong> {evaluation.professionalName ?? '—'}</p>
            {evaluation.appointmentDate && (
              <p><strong className="text-ink-muted">{t('common.data')}:</strong> {dateBR(evaluation.appointmentDate)}</p>
            )}
            <p><strong className="text-ink-muted">{t('clidet.reviewedOn')}:</strong> {dateTimeBR(evaluation.criadoEm)}</p>
          </div>
          {evaluation.comentario && (
            <div className="rounded-lg bg-bg p-3">
              <p className="mb-1 text-[11px] font-bold uppercase tracking-widest text-ink-muted">
                <MessageSquare className="mr-1 inline h-3 w-3" /> {t('clidet.comment')}
              </p>
              <p className="whitespace-pre-line">{evaluation.comentario}</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function ProductDetailModal({ product, onClose }: { product: any | null; onClose: () => void }) {
  const t = useT();
  return (
    <Modal
      open={!!product}
      onClose={onClose}
      title={t('clidet.purchaseDetails')}
      icon={<ShoppingBag className="h-5 w-5" />}
      size="sm"
    >
      {product && (
        <div className="space-y-3 text-sm">
          <div className="space-y-1">
            <p><strong className="text-ink-muted">{t('common.produto')}:</strong> {product.produtos?.nome ?? '—'}</p>
            <p><strong className="text-ink-muted">{t('common.quantidade')}:</strong> {product.quantidade ?? 1}</p>
            <p><strong className="text-ink-muted">{t('clidet.paymentMethod')}:</strong> {product.forma_pagamento ? (FORMA_KEY[product.forma_pagamento] ? t(FORMA_KEY[product.forma_pagamento]) : product.forma_pagamento) : '—'}</p>
            <p><strong className="text-ink-muted">{t('common.data')}:</strong> {dateTimeBR(product.criado_em)}</p>
          </div>
          <div className="rounded-lg bg-soft-green px-4 py-3">
            <p className="text-[11px] uppercase tracking-widest text-primary/70">{t('clidet.totalPaid')}</p>
            <p className="num text-2xl font-bold text-primary">
              {currency(Number(product.valor_total ?? 0))}
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

function PackageDetailModal({
  pkg,
  appts,
  loading,
  canReceive,
  onReceivePayment,
  onClose,
}: {
  pkg: PacoteContratadoModel | null;
  appts: AppointmentModel[];
  loading: boolean;
  canReceive: boolean;
  onReceivePayment: (p: PacoteContratadoModel) => void;
  onClose: () => void;
}) {
  const t = useT();
  const pago = !!pkg?.pago || !!pkg?.caixaId;
  const cancelado = pkg?.status === 'cancelado';
  const formaLabel = (f: string) => (FORMA_KEY[f] ? t(FORMA_KEY[f]) : f);
  return (
    <Modal
      open={!!pkg}
      onClose={onClose}
      title={pkg?.template?.titulo ?? t('clidet.pkgFallback')}
      subtitle={pkg ? `${pkg.sessoesRealizadas ?? 0}/${pkg.sessoesTotais} ${t('clidet.sessionsDone')}` : undefined}
      icon={<Layers className="h-5 w-5" />}
      size="lg"
    >
      {pkg && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-bg px-4 py-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-ink-muted">{t('clidet.payment')}</p>
            {pago ? (
              <p className="text-sm font-bold text-status-success">
                {t('clidet.paidLabel')}{pkg.formaPagamento ? ` · ${formaLabel(pkg.formaPagamento)}` : ''}
                {pkg.parcelas && pkg.parcelas > 1 ? ` em ${pkg.parcelas}x` : ''}
              </p>
            ) : (
              <p className="text-sm font-bold text-status-error">{t('clidet.notPaid')}</p>
            )}
            <p className="mt-0.5 text-xs text-ink-muted">{t('common.valor')}: {currency(Number(pkg.valorPago ?? pkg.template?.valorTotal ?? 0))}</p>
          </div>
          {!pago && !cancelado && canReceive && (
            <Button size="sm" onClick={() => onReceivePayment(pkg)}>
              {t('clidet.receivePayment')}
            </Button>
          )}
        </div>
      )}
      {loading ? (
        <Loading />
      ) : appts.length === 0 ? (
        <EmptyState title={t('clidet.noSessions')} />
      ) : (
        <ul className="divide-y divide-divider">
          {appts.map((a, idx) => (
            <li key={a.id} className="flex items-center gap-3 py-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-soft-green text-xs font-bold text-primary">
                {a.sessaoNumero ?? idx + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-bold text-primary">{a.servicoNome ?? t('clidet.session')}</p>
                <p className="text-xs text-ink-muted">
                  {dateTimeBR(a.dataHora)}
                  {a.profissionalNome ? ` · ${t('clidet.with')} ${a.profissionalNome}` : ''}
                </p>
              </div>
              <Badge tone={STATUS_TONE[a.status] ?? 'neutral'}>{statusLabel(t, a.status)}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

/** Aba de Fidelidade: saldo, extrato e ajuste manual de pontos. */
function ClientLoyaltyTab({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const [saldo, setSaldo] = useState(0);
  const [trans, setTrans] = useState<{ id: string; pontos: number; tipo: string; origem: string; descricao: string | null; criadoEm: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [pts, setPts] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [s, tr] = await Promise.all([
        fidelidadeRepo.getSaldo(clinicaId, clienteId),
        fidelidadeRepo.listTransacoes(clinicaId, clienteId),
      ]);
      setSaldo(s);
      setTrans(tr);
    } catch (e: any) {
      toast.error(e?.message ?? t('common.errorLoading'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId, clienteId]);

  const adjust = async (sign: 1 | -1) => {
    const n = Math.abs(parseInt(pts, 10) || 0);
    if (n <= 0) return;
    setBusy(true);
    try {
      await fidelidadeRepo.ajustar(clinicaId, clienteId, sign * n, motivo.trim() || undefined);
      toast.success(t('fid.adjustDone'));
      setPts('');
      setMotivo('');
      await load();
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <p className="text-xs font-bold uppercase tracking-widest text-ink-muted">{t('fid.balance')}</p>
        <p className="mt-1 font-display text-4xl font-bold text-primary">
          {saldo} <span className="text-base font-semibold text-ink-muted">{t('cli.fid.points')}</span>
        </p>
        <div className="mt-5 border-t border-divider pt-4">
          <p className="mb-2 text-sm font-bold text-primary">{t('fid.adjust')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              value={pts}
              onChange={(e) => setPts(e.target.value)}
              placeholder="0"
              className="input-field !py-2 w-24"
            />
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={t('fid.adjustReason')}
              className="input-field !py-2 flex-1 min-w-[140px]"
            />
          </div>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => adjust(1)} loading={busy}>{t('fid.adjustAdd')}</Button>
            <Button size="sm" variant="outline" onClick={() => adjust(-1)} loading={busy}>{t('fid.adjustRemove')}</Button>
          </div>
        </div>
      </Card>

      <Card className="!p-0">
        <p className="px-4 pt-4 text-sm font-bold text-primary">{t('fid.history')}</p>
        {trans.length === 0 ? (
          <p className="p-4 text-sm text-ink-muted">{t('cli.fid.empty')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-divider">
            {trans.map((tr) => (
              <li key={tr.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{tr.descricao ?? t(`fid.origem.${tr.origem}`)}</p>
                  <p className="text-[11px] text-ink-muted">{dateTimeBR(tr.criadoEm)}</p>
                </div>
                <span className={cn('shrink-0 text-sm font-bold', tr.pontos >= 0 ? 'text-status-success' : 'text-status-error')}>
                  {tr.pontos >= 0 ? '+' : ''}{tr.pontos}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
