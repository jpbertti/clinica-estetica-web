import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Info, Pencil, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { anamneseRepo, appointmentsRepo, clientsRepo, modelosFichaRepo, notificationsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { HistoricoFicha } from '@/features/anamnese/components/HistoricoFicha';
import { SecaoForm } from '@/components/common/SecaoForm';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ProntuarioRestrito } from '@/features/clientes/ProntuarioRestrito';
import { useVeProntuario } from '@/features/clientes/useVeProntuario';
import type { AppointmentModel } from '@/types/models';
import type { FichaSchema } from '@/features/anamnese/schema/types';
import { getSchema, type FichaAudience } from '@/features/anamnese/schema';
import { normalizeSchema, emptySchema } from '@/features/anamnese/schema/validate';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { FichaPrint } from '@/features/anamnese/components/FichaPrint';
import { useAnamneseValues } from '@/features/anamnese/components/useAnamneseValues';
import { mergeRespostas, splitRespostas } from '@/features/anamnese/utils/audience';
import { dataHoraBR, mascaraTelefone } from '@/utils/format';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { CuidarDoRascunho } from '@/components/common/CuidarDoRascunho';
import { useRascunho } from '@/hooks/useRascunho';

// Equipe (admin/profissional) edita ambas as audiences.
const STAFF_AUDIENCES = new Set<FichaAudience>(['cliente', 'profissional']);
const NENHUMA = new Set<FichaAudience>();

/**
 * Ficha "inteligente": como ela é vinculada a um cliente (e a um procedimento),
 * já preenchemos os campos de identificação do modelo a partir do perfil do
 * cliente (nome / telefone / e-mail). Preenche só as chaves que existem no schema.
 */
function buildClientPrefill(
  schema: FichaSchema,
  cliente: { nomeCompleto?: string | null; telefone?: string | null; email?: string | null } | null,
): Record<string, unknown> {
  if (!cliente) return {};
  const byKey: Record<string, string> = {
    nome: cliente.nomeCompleto ?? '',
    nome_completo: cliente.nomeCompleto ?? '',
    celular: cliente.telefone ? mascaraTelefone(cliente.telefone) : '',
    telefone: cliente.telefone ? mascaraTelefone(cliente.telefone) : '',
    whatsapp: cliente.telefone ? mascaraTelefone(cliente.telefone) : '',
    email: cliente.email ?? '',
    e_mail: cliente.email ?? '',
  };
  const out: Record<string, unknown> = {};
  for (const sec of schema.sections) {
    for (const f of sec.fields) {
      const v = byKey[f.key];
      if (v) out[f.key] = v;
    }
  }
  return out;
}

export default function AnamneseFichaPage() {
  const { id = '', fichaId = '' } = useParams<{ id: string; fichaId: string }>();
  const t = useT();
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

  const isNew = fichaId === 'nova';
  const [schema, setSchema] = useState<FichaSchema>(emptySchema());
  const { values, setField, reset } = useAnamneseValues(schema, {});

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(isNew);
  const [clienteNome, setClienteNome] = useState('');
  const [clienteEmail, setClienteEmail] = useState('');
  const [clienteTelefone, setClienteTelefone] = useState('');
  const [procServico, setProcServico] = useState<string | null>(null);
  const [procData, setProcData] = useState<string | null>(null);
  const [appts, setAppts] = useState<AppointmentModel[]>([]);
  const [agendamentoId, setAgendamentoId] = useState<string>(params.get('ag') ?? '');
  const [criadoEm, setCriadoEm] = useState<string | null>(null);
  // Identidade do modelo (preenchida ao criar ou ao abrir ficha existente).
  const [modeloId, setModeloId] = useState<string | null>(null);
  const [modeloNome, setModeloNome] = useState<string>('');
  const [erro, setErro] = useState<string | null>(null);
  // Respostas como estão salvas, para o Cancelar desfazer a edição.
  const [salvos, setSalvos] = useState<Record<string, unknown>>({});

  const carregar = useEvento(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const cliente = await clientsRepo.getById(id);
        if (!cancel) {
          setClienteNome(cliente?.nomeCompleto ?? '');
          setClienteEmail(cliente?.email ?? '');
          setClienteTelefone(cliente?.telefone ?? '');
        }

        if (isNew) {
          const modeloParam = params.get('modelo');
          if (!modeloParam) {
            if (!cancel) setErro(t('termo.modeloNotInformed'));
            return;
          }
          const modelo = await modelosFichaRepo.getById(modeloParam);
          if (!modelo) {
            if (!cancel) setErro(t('termo.modeloNotFound'));
            return;
          }
          const sc = normalizeSchema(modelo.schema, modelo.nome);
          if (clinicaAtivaId) {
            const list = await appointmentsRepo.listAll({ clinicaId: clinicaAtivaId, clienteId: id });
            if (!cancel) setAppts(list);
          }
          if (cancel) return;
          setSchema(sc);
          setModeloId(modelo.id);
          setModeloNome(modelo.nome);
          const inicio = buildClientPrefill(sc, cliente);
          setSalvos(inicio);
          reset(inicio);
        } else {
          const ficha = await anamneseRepo.getById(fichaId);
          if (!ficha) { if (!cancel) setErro(t('anamnese.notFound')); return; }
          if (cancel) return;
          // Schema: snapshot da ficha (preferido) → fallback no schema embutido por tipo.
          const sc = ficha.schemaSnapshot
            ? normalizeSchema(ficha.schemaSnapshot, ficha.modeloNome ?? ficha.tipo)
            : getSchema(ficha.tipo === 'corporal' ? 'corporal' : 'facial');
          setSchema(sc);
          setModeloId(ficha.modeloId ?? null);
          setModeloNome(ficha.modeloNome ?? ficha.tipo);
          setAgendamentoId(ficha.agendamentoId ?? '');
          setCriadoEm(ficha.criadoEm ?? null);
          setProcServico(ficha.servicoNome ?? null);
          setProcData(ficha.dataHora ?? null);
          const resp = mergeRespostas(ficha.respostasCliente, ficha.respostasProfissional);
          setSalvos(resp);
          reset(resp);
        }
      } catch (e) {
        if (!cancel) falhou(e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  });
  useEffect(() => carregar(), [id, fichaId, carregar]);

  const [agInicial] = useState(agendamentoId);
  const rascunho = useRascunho({
    tela: loading || erro || !editing ? null : `ficha:${id}:${isNew ? `nova:${modeloId}` : fichaId}`,
    base: { respostas: salvos, ag: isNew ? agInicial : '' },
    valor: { respostas: values, ag: isNew ? agendamentoId : '' },
    aplicar: (v) => {
      reset(v.respostas);
      if (isNew) setAgendamentoId(v.ag);
    },
  });

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error(t('procedimentoForm.selectClinic')); return; }
    setSaving(true);
    try {
      const { cliente, profissional } = splitRespostas(schema, values);
      if (isNew) {
        const created = await anamneseRepo.create({
          clinicaId: clinicaAtivaId,
          clienteId: id,
          profissionalId: userId,
          agendamentoId: agendamentoId || null,
          tipo: modeloNome || 'ficha',
          modeloId,
          modeloNome,
          schemaSnapshot: schema,
          schemaVersao: schema.schemaVersao,
          respostasCliente: cliente,
          respostasProfissional: profissional,
        });
        // Notifica o cliente, registrando quem adicionou (profissional ou admin).
        const quem = `${isProfRole ? t('comum.profissional') : t('papel.admin')} ${userNome ?? ''}`.trim();
        notificationsRepo
          .create({
            userId: id,
            clinicaId: clinicaAtivaId,
            titulo: t('anamnese.newNotifTitle'),
            mensagem: `${quem} ${t('anamnese.notifAddedA')} "${modeloNome}" ${t('anamnese.notifAddedB')}`,
            tipo: 'ficha',
            metadata: { fichaId: created.id, adicionadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' },
          })
          .catch(() => { /* notificação é best-effort */ });
        toast.success(t('anamnese.created'));
        rascunho.concluir();
        setSalvos(values);
        navigate(`${basePath}/anamnese/${created.id}`, { replace: true });
        setEditing(false);
      } else {
        await anamneseRepo.update(fichaId, {
          respostasCliente: cliente,
          respostasProfissional: profissional,
        });
        toast.success(t('anamnese.saved'));
        rascunho.concluir();
        setSalvos(values);
        setEditing(false);
      }
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (semProntuario) return <ProntuarioRestrito onVoltar={() => navigate(basePath)} />;
  if (erro) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(basePath)}>{t('comum.voltar')}</Button>
        </div>
      </div>
    );
  }

  // Procedimento vinculado: ao criar vem do atendimento selecionado; ao abrir, da ficha.
  const selectedAppt = isNew ? appts.find((a) => a.id === agendamentoId) : null;
  const cardServico = isNew ? selectedAppt?.servicoNome ?? null : procServico;
  const cardData = isNew ? selectedAppt?.dataHora ?? null : procData;

  const cancelar = () => {
    if (isNew) { navigate(basePath); return; }
    rascunho.concluir();
    reset(salvos);
    setEditing(false);
  };
  const imprimir = t('foto.print');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(basePath)}
        title={`${t('anamnese.fichaPrefix')} ${modeloNome}`}
        subtitle={clienteNome}
        actions={
          <>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} className="sm:hidden" aria-label={imprimir}>
              <span className="sr-only">{imprimir}</span>
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()} className="hidden sm:inline-flex">
              {imprimir}
            </Button>
            {!editing && (
              <Button leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)} aria-label={t('anamnese.edit')}>
                <span className="hidden sm:inline">{t('anamnese.edit')}</span>
              </Button>
            )}
          </>
        }
      />

      <CuidarDoRascunho rascunho={rascunho} />

      <div className="flex flex-col gap-8">
        {/* Dados do cliente, puxados do perfil (ficha inteligente) */}
        <SecaoForm eyebrow={t('anamnese.automatic')} titulo={t('anamnese.clientData')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <dl className="grid gap-4 p-4 sm:grid-cols-2">
              <InfoField label={t('anamnese.name')} value={clienteNome || t('comum.naoInformado')} destaque={!!clienteNome} />
              <InfoField label={t('profissional.perfil.phone')} value={clienteTelefone ? mascaraTelefone(clienteTelefone) : t('comum.naoInformado')} />
              <InfoField label={t('anamnese.email')} value={clienteEmail || t('comum.naoInformado')} breakAll />
              {!isNew && (cardServico || cardData) && (
                <InfoField
                  label={t('comum.atendimento')}
                  value={[cardServico, cardData ? dataHoraBR(cardData) : null].filter(Boolean).join(' · ') || t('comum.naoInformado')}
                />
              )}
            </dl>
            {/* Vínculo a um atendimento (só ao criar) */}
            {isNew && (
              <div className="border-t border-divider p-4">
                <label className="label" htmlFor="ana-ag">{t('foto.linkAppt')}</label>
                <select id="ana-ag" className="input-field" value={agendamentoId} onChange={(e) => setAgendamentoId(e.target.value)}>
                  <option value="">{t('foto.noLink')}</option>
                  {appts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {dataHoraBR(a.dataHora)} · {a.servicoNome ?? t('comum.atendimento')}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </SecaoForm>

        {!editing && (
          <div className="flex items-start gap-3 rounded-2xl bg-soft-gold p-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
            <p className="text-sm text-ink">{t('anamnese.readMode')}</p>
          </div>
        )}

        <AnamneseForm
          schema={schema}
          values={values}
          setField={setField}
          editableAudiences={editing ? STAFF_AUDIENCES : NENHUMA}
        />

        {!isNew && !editing && <HistoricoFicha fichaId={fichaId} schema={schema} atuais={salvos} />}
      </div>

      {editing && (
        <StickyActionBar>
          <Button variant="cancel" onClick={cancelar} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button loading={saving} onClick={handleSave}>
            {t('comum.salvar')}
          </Button>
        </StickyActionBar>
      )}

      <FichaPrint
        schema={schema}
        values={values}
        clinicaNome={nomeComercial}
        logoUrl={logoUrl}
        clienteNome={clienteNome}
        criadoEm={criadoEm}
      />
    </div>
  );
}

function InfoField({ label, value, breakAll, destaque }: { label: string; value: string; breakAll?: boolean; destaque?: boolean }) {
  return (
    <div>
      <dt className="eyebrow-sm">{label}</dt>
      <dd className={cn(destaque ? 'font-display text-lg font-bold leading-snug text-primary' : 'text-ink', breakAll && 'break-all')}>{value}</dd>
    </div>
  );
}
