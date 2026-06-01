import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Eye, Pencil, Printer, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { anamneseRepo, appointmentsRepo, clientsRepo, modelosFichaRepo, notificationsRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import type { AppointmentModel } from '@/types/models';
import type { FichaSchema } from '@/features/anamnese/schema/types';
import { getSchema, type FichaAudience } from '@/features/anamnese/schema';
import { normalizeSchema, emptySchema } from '@/features/anamnese/schema/validate';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { FichaPrint } from '@/features/anamnese/components/FichaPrint';
import { useAnamneseValues } from '@/features/anamnese/components/useAnamneseValues';
import { mergeRespostas, splitRespostas } from '@/features/anamnese/utils/audience';
import { dateTimeBR } from '@/utils/format';

// Equipe (admin/profissional) edita ambas as audiences.
const STAFF_AUDIENCES = new Set<FichaAudience>(['cliente', 'profissional']);

export default function AnamneseFichaPage() {
  const { id = '', fichaId = '' } = useParams<{ id: string; fichaId: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const basePath = `${isProf ? '/profissional' : '/admin'}/clientes/${id}`;

  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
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
  const [appts, setAppts] = useState<AppointmentModel[]>([]);
  const [agendamentoId, setAgendamentoId] = useState<string>(params.get('ag') ?? '');
  const [criadoEm, setCriadoEm] = useState<string | null>(null);
  // Identidade do modelo (preenchida ao criar ou ao abrir ficha existente).
  const [modeloId, setModeloId] = useState<string | null>(null);
  const [modeloNome, setModeloNome] = useState<string>('');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const cliente = await clientsRepo.getById(id);
        if (!cancel) setClienteNome(cliente?.nomeCompleto ?? '');

        if (isNew) {
          const modeloParam = params.get('modelo');
          if (!modeloParam) {
            if (!cancel) setErro('Modelo não informado.');
            return;
          }
          const modelo = await modelosFichaRepo.getById(modeloParam);
          if (!modelo) {
            if (!cancel) setErro('Modelo não encontrado.');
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
          reset({ nome: cliente?.nomeCompleto ?? '', celular: cliente?.telefone ?? '' });
        } else {
          const ficha = await anamneseRepo.getById(fichaId);
          if (!ficha) { if (!cancel) setErro('Ficha não encontrada.'); return; }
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
          reset(mergeRespostas(ficha.respostasCliente, ficha.respostasProfissional));
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? 'Erro ao carregar ficha.');
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fichaId]);

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error('Selecione uma clínica.'); return; }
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
        const quem = `${isProfRole ? 'Profissional' : 'Administrador'} ${userNome ?? ''}`.trim();
        notificationsRepo
          .create({
            userId: id,
            clinicaId: clinicaAtivaId,
            titulo: 'Nova ficha de avaliação',
            mensagem: `${quem} adicionou a ficha "${modeloNome}" ao seu prontuário.`,
            tipo: 'ficha',
            metadata: { fichaId: created.id, adicionadoPor: userNome, papel: isProfRole ? 'profissional' : 'admin' },
          })
          .catch(() => { /* notificação é best-effort */ });
        toast.success('Ficha criada.');
        navigate(`${basePath}/anamnese/${created.id}`, { replace: true });
        setEditing(false);
      } else {
        await anamneseRepo.update(fichaId, {
          respostasCliente: cliente,
          respostasProfissional: profissional,
        });
        toast.success('Ficha salva.');
        setEditing(false);
      }
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (erro) {
    return (
      <div className="mx-auto max-w-2xl">
        <EmptyState title={erro} />
        <div className="mt-3 text-center">
          <Button variant="text" onClick={() => navigate(basePath)}>Voltar</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={`Ficha ${modeloNome}`}
        subtitle={clienteNome}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(basePath)}>
              Voltar
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              Imprimir
            </Button>
            {editing ? (
              <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
                Salvar
              </Button>
            ) : (
              <Button variant="outline" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>
                Editar
              </Button>
            )}
          </div>
        }
      />

      {/* Vínculo a um atendimento (só ao criar) */}
      {isNew && (
        <Card className="mb-4">
          <span className="label">Vincular a um atendimento (opcional)</span>
          <select
            className="input-field"
            value={agendamentoId}
            onChange={(e) => setAgendamentoId(e.target.value)}
          >
            <option value="">— Sem vínculo —</option>
            {appts.map((a) => (
              <option key={a.id} value={a.id}>
                {dateTimeBR(a.dataHora)} · {a.servicoNome ?? 'Atendimento'}
              </option>
            ))}
          </select>
        </Card>
      )}

      {!editing && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/5 px-4 py-2 text-sm text-ink-muted">
          <Eye className="h-4 w-4 text-accent" /> Modo leitura — clique em Editar para alterar.
        </div>
      )}

      <AnamneseForm
        schema={schema}
        values={values}
        setField={setField}
        editableAudiences={editing ? STAFF_AUDIENCES : new Set()}
      />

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
