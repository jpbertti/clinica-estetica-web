import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, Pencil, Printer, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { anamneseRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { getSchema, type FichaAudience } from '@/features/anamnese/schema';
import type { FichaSchema } from '@/features/anamnese/schema/types';
import { normalizeSchema, emptySchema } from '@/features/anamnese/schema/validate';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { FichaPrint } from '@/features/anamnese/components/FichaPrint';
import { useAnamneseValues } from '@/features/anamnese/components/useAnamneseValues';
import { mergeRespostas, splitRespostas } from '@/features/anamnese/utils/audience';
import type { FichaAnamneseModel } from '@/types/models';
import { dateTimeBR } from '@/utils/format';
import { useT } from '@/i18n';

// O cliente só edita as seções de auto-relato.
const CLIENTE_AUDIENCES = new Set<FichaAudience>(['cliente']);

export default function ClienteFichaPage() {
  const { fichaId = '' } = useParams<{ fichaId: string }>();
  const navigate = useNavigate();
  const t = useT();
  const { nomeComercial, logoUrl } = useAppConfig();
  const userNome = useAuth((s) => s.userNome);

  const [ficha, setFicha] = useState<FichaAnamneseModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);

  const [schema, setSchema] = useState<FichaSchema>(emptySchema());
  const { values, setField, reset } = useAnamneseValues(schema, {});

  useEffect(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const f = await anamneseRepo.getById(fichaId);
        if (cancel) return;
        setFicha(f);
        if (f) {
          const sc = f.schemaSnapshot
            ? normalizeSchema(f.schemaSnapshot, f.modeloNome ?? f.tipo)
            : getSchema(f.tipo === 'corporal' ? 'corporal' : 'facial');
          setSchema(sc);
          reset(mergeRespostas(f.respostasCliente, f.respostasProfissional));
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? t('ana.loadError'));
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fichaId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      // O cliente só pode gravar respostas_cliente (o banco também garante isso).
      const { cliente } = splitRespostas(schema, values);
      await anamneseRepo.update(fichaId, { respostasCliente: cliente });
      toast.success(t('ana.saved'));
      setEditing(false);
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (!ficha) {
    return (
      <div className="p-6">
        <EmptyState title={t('ana.notFound')} />
        <button onClick={() => navigate('/agenda')} className="mt-3 text-primary underline">{t('common.voltar')}</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={`${t('apd.formPrefix')}${ficha.modeloNome ?? ficha.tipo}`}
        subtitle={ficha.servicoNome ?? undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(-1)}>
              {t('common.voltar')}
            </Button>
            <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              {t('apd.print')}
            </Button>
            {editing ? (
              <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
                {t('common.salvar')}
              </Button>
            ) : (
              <Button variant="outline" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>
                {t('cli.fichaView.fillMyData')}
              </Button>
            )}
          </div>
        }
      />

      {/* Dados do atendimento vinculado */}
      {(ficha.servicoNome || ficha.profissionalNome || ficha.dataHora) && (
        <div className="mb-4 grid gap-2 rounded-lg border border-divider bg-bg-card p-4 text-sm sm:grid-cols-3">
          {ficha.servicoNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('common.atendimento')}</p>
              <p className="text-ink">{ficha.servicoNome}</p>
            </div>
          )}
          {ficha.profissionalNome && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('common.profissional')}</p>
              <p className="text-ink">{ficha.profissionalNome}</p>
            </div>
          )}
          <div>
            <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">{t('cfm.dateLabel')}</p>
            <p className="text-ink">{dateTimeBR(ficha.dataHora ?? ficha.criadoEm)}</p>
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center gap-2 rounded-lg border border-accent/40 bg-accent/5 px-4 py-2 text-sm text-ink-muted">
        <Eye className="h-4 w-4 text-accent" />
        {editing
          ? t('cli.fichaView.editInfo')
          : t('cli.fichaView.readInfo')}
      </div>

      <AnamneseForm
        schema={schema}
        values={values}
        setField={setField}
        editableAudiences={editing ? CLIENTE_AUDIENCES : new Set()}
      />

      <FichaPrint
        schema={schema}
        values={values}
        clinicaNome={nomeComercial}
        logoUrl={logoUrl}
        clienteNome={userNome}
        criadoEm={ficha.criadoEm}
      />
    </div>
  );
}
