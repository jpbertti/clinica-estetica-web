import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ban, Lock, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo, clientsRepo, notificationsRepo, termosAssinadosRepo, termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ProntuarioRestrito } from '@/features/clientes/ProntuarioRestrito';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import type { AppointmentModel, TermoAssinadoModel } from '@/types/models';
import { SignaturePad, type SignaturePadHandle } from '@/features/termos/components/SignaturePad';
import { TermoPrint } from '@/features/termos/components/TermoPrint';
import { dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

export default function TermoAssinarPage() {
  const { id = '', termoId = '' } = useParams<{ id: string; termoId: string }>();
  const tr = useT();
  const falhou = useFalhaAoCarregar();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;

  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const semProntuario = useVeProntuario(clinicaAtivaId, id) === false;
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const isProfRole = useAuth((s) => s.isProfissional());
  const { nomeComercial, logoUrl } = useAppConfig();

  const isNew = termoId === 'novo';
  const sigRef = useRef<SignaturePadHandle>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  // Modo criação
  const [titulo, setTitulo] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [modeloId, setModeloId] = useState<string | null>(null);
  const [assinanteNome, setAssinanteNome] = useState('');
  const [appts, setAppts] = useState<AppointmentModel[]>([]);
  const [agendamentoId, setAgendamentoId] = useState(params.get('ag') ?? '');

  // Modo leitura (termo já assinado)
  const [termo, setTermo] = useState<TermoAssinadoModel | null>(null);

  const carregar = useEvento(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        if (isNew) {
          const modeloParam = params.get('modelo');
          if (!modeloParam) { if (!cancel) setErro(tr('termo.modeloNotInformed')); return; }
          const [modelo, cliente] = await Promise.all([
            termosModeloRepo.getById(modeloParam),
            clientsRepo.getById(id),
          ]);
          if (!modelo) { if (!cancel) setErro(tr('termo.modeloNotFound')); return; }
          if (clinicaAtivaId) {
            const list = await appointmentsRepo.listAll({ clinicaId: clinicaAtivaId, clienteId: id });
            if (!cancel) setAppts(list);
          }
          if (cancel) return;
          setTitulo(modelo.nome);
          setConteudo(modelo.conteudo);
          setModeloId(modelo.id);
          setAssinanteNome(cliente?.nomeCompleto ?? '');
        } else {
          const found = await termosAssinadosRepo.getById(termoId);
          if (!found) { if (!cancel) setErro(tr('termo.notFound')); return; }
          if (!cancel) setTermo(found);
        }
      } catch (e) {
        if (!cancel) falhou(e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  });
  useEffect(() => carregar(), [id, termoId, carregar]);

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error(tr('procedimentoForm.selectClinic')); return; }
    if (!assinanteNome.trim()) { toast.error(tr('termo.nameRequired')); return; }
    const assinatura = sigRef.current?.toDataURL();
    if (!assinatura) { toast.error(tr('termo.signatureRequired')); return; }
    setSaving(true);
    try {
      const created = await termosAssinadosRepo.create({
        clinicaId: clinicaAtivaId,
        clienteId: id,
        profissionalId: userId,
        agendamentoId: agendamentoId || null,
        modeloId,
        titulo,
        conteudoSnapshot: conteudo,
        assinanteNome: assinanteNome.trim(),
        assinaturaImagem: assinatura,
      });
      // Notifica o cliente (confirmação do que assinou) e a equipe da clínica.
      const quem = `${isProfRole ? tr('comum.profissional') : tr('papel.admin')} ${userNome ?? ''}`.trim();
      const meta = { termoId: created.id, coletadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' };
      notificationsRepo
        .create({
          userId: id,
          clinicaId: clinicaAtivaId,
          titulo: tr('termo.signedNotifTitle'),
          mensagem: `${tr('termo.youSigned')} "${titulo}". ${quem} ${tr('termo.collectedSignature')}.`,
          tipo: 'termo',
          metadata: meta,
        })
        .catch(() => { /* best-effort */ });
      notificationsRepo
        .notifyClinicAdmins(clinicaAtivaId, {
          titulo: tr('termo.signedAdminTitle'),
          mensagem: `${assinanteNome.trim()} ${tr('termo.signedThe')} "${titulo}".`,
          tipo: 'termo',
        })
        .catch(() => { /* best-effort */ });
      toast.success(tr('termo.saved'));
      navigate(`${basePath}/termo/${created.id}`, { replace: true });
    } catch (e) {
      toast.error(humanizeError(e, tr('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const imprimir = tr('foto.print');

  if (loading) return <Loading />;
  if (semProntuario) return <ProntuarioRestrito onVoltar={() => navigate(basePath)} />;
  if (erro) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(basePath)}>{tr('comum.voltar')}</Button>
        </div>
      </div>
    );
  }

  // ----- Modo leitura (termo assinado) -----
  if (!isNew && termo) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(basePath)}
          title={termo.titulo}
          subtitle={`${tr('termo.signedByPrefix')} ${termo.assinanteNome}`}
          actions={
            <>
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} className="sm:hidden" aria-label={imprimir}>
                <span className="sr-only">{imprimir}</span>
              </Button>
              <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} className="hidden sm:inline-flex">
                {imprimir}
              </Button>
            </>
          }
        />

        <div className="flex flex-col gap-8">
          {termo.invalidadoEm && (
            <div role="status" className="flex items-start gap-3 rounded-2xl bg-status-error-light p-4">
              <Ban className="mt-0.5 h-5 w-5 shrink-0 text-status-error" />
              <div className="text-sm text-ink">
                <p className="font-semibold text-status-error">{tr('termo.invalidated')} {dataHoraBR(termo.invalidadoEm)}</p>
                {termo.motivoInvalidacao && <p>{tr('termo.invalidatedReason')}: {termo.motivoInvalidacao}</p>}
              </div>
            </div>
          )}
          <div className="flex items-start gap-3 rounded-2xl bg-soft-gold p-4">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
            <p className="text-sm text-ink">{tr('termo.lockedNote')}</p>
          </div>

          <SecaoForm eyebrow={tr('termo.eyebrowRecord')} titulo={tr('termo.recordTitle')}>
            <dl className="grid gap-4 rounded-2xl bg-bg-card p-4 shadow-card sm:grid-cols-2">
              <InfoField label={tr('termo.signedByPrefix')} value={termo.assinanteNome} />
              <InfoField label={tr('termo.signedAt')} value={dataHoraBR(termo.assinadoEm)} />
              <InfoField label={tr('termo.collectedBy')} value={termo.profissionalNome || tr('comum.naoInformado')} />
              <InfoField
                label={tr('comum.atendimento')}
                value={[termo.servicoNome, termo.dataHora ? dataHoraBR(termo.dataHora) : null].filter(Boolean).join(' · ') || tr('foto.noLink')}
              />
            </dl>
          </SecaoForm>

          <SecaoForm eyebrow={tr('termo.eyebrowContent')} titulo={tr('termo.contentTitle')}>
            <article className="rounded-2xl bg-bg-card p-4 shadow-card sm:p-6">
              <div className="whitespace-pre-wrap leading-relaxed text-ink">{termo.conteudoSnapshot}</div>
              <div className="mt-6 border-t border-divider pt-6">
                <img loading="lazy" decoding="async" src={termo.assinaturaImagem} alt={tr('termo.signature')} className="h-24 object-contain" />
                <div className="mt-1 max-w-xs border-t border-ink/40 pt-2">
                  <p className="text-ink">{termo.assinanteNome}</p>
                  <p className="text-sm text-ink-muted">{dataHoraBR(termo.assinadoEm)}</p>
                </div>
              </div>
            </article>
          </SecaoForm>
        </div>
        <TermoPrint
          titulo={termo.titulo}
          conteudo={termo.conteudoSnapshot}
          assinanteNome={termo.assinanteNome}
          assinaturaImagem={termo.assinaturaImagem}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          assinadoEm={termo.assinadoEm}
        />
      </div>
    );
  }

  // ----- Modo criação (coletar assinatura) -----
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={() => navigate(basePath)}
        title={titulo}
        subtitle={tr('termo.createSubtitle')}
      />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={tr('termo.eyebrowRead')} titulo={tr('termo.readTitle')}>
          <article className="whitespace-pre-wrap rounded-2xl bg-bg-card p-4 leading-relaxed text-ink shadow-card sm:p-6">
            {conteudo}
          </article>
        </SecaoForm>

        <SecaoForm eyebrow={tr('termo.eyebrowSign')} titulo={tr('termo.signTitle')} apoio={tr('termo.signHint')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <div className="flex flex-col gap-4 p-4">
              <Input label={tr('termo.nameOfSigner')} value={assinanteNome} onChange={(e) => setAssinanteNome(e.target.value)} />
              <div>
                <span className="label">{tr('termo.signature')}</span>
                <SignaturePad ref={sigRef} />
              </div>
            </div>
            <div className="border-t border-divider p-4">
              <label className="label" htmlFor="termo-ag">{tr('foto.linkAppt')}</label>
              <select id="termo-ag" className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
                <option value="">{tr('foto.noLink')}</option>
                {appts.map((a) => (
                  <option key={a.id} value={a.id}>{dataHoraBR(a.dataHora)} · {a.servicoNome ?? tr('comum.atendimento')}</option>
                ))}
              </select>
            </div>
          </div>
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate(basePath)} disabled={saving}>
          {tr('comum.cancelar')}
        </Button>
        <Button loading={saving} onClick={handleSave}>
          {tr('termo.saveBtn')}
        </Button>
      </StickyActionBar>
    </div>
  );
}

function InfoField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-ink">{value}</dd>
    </div>
  );
}
