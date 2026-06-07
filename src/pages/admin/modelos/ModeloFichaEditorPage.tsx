import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Plus, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { modelosFichaRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import type { FichaSchema, SectionDef } from '@/features/anamnese/schema/types';
import { normalizeSchema, emptySchema, emptySection, uniqueKey, collectKeys } from '@/features/anamnese/schema/validate';
import { SectionEditor } from '@/features/anamnese/editor/SectionEditor';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { useT } from '@/i18n';

export default function ModeloFichaEditorPage() {
  const { modeloId = '' } = useParams<{ modeloId: string }>();
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-ficha' : '/admin/modelos-ficha';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const isNew = modeloId === 'novo';
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [schema, setSchema] = useState<FichaSchema>(emptySchema());
  const [preview, setPreview] = useState(false);
  // Novo: admin compartilha (modelo da clínica); profissional nasce privado.
  const [compartilhado, setCompartilhado] = useState(!isProf);

  useEffect(() => {
    if (isNew) return;
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const m = await modelosFichaRepo.getById(modeloId);
        if (m && !cancel) {
          setNome(m.nome);
          setDescricao(m.descricao ?? '');
          setSchema(normalizeSchema(m.schema, m.nome));
          setCompartilhado(m.compartilhado ?? true);
        }
      } catch (e: any) {
        if (!cancel) toast.error(e?.message ?? t('mod.loadError'));
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modeloId, isNew]);

  const makeFieldKey = (label: string) => uniqueKey(label, collectKeys(schema));

  const setSection = (i: number, patch: Partial<SectionDef>) => {
    setSchema((s) => {
      const sections = s.sections.slice();
      sections[i] = { ...sections[i], ...patch };
      return { ...s, sections };
    });
  };
  const removeSection = (i: number) =>
    setSchema((s) => ({ ...s, sections: s.sections.filter((_, idx) => idx !== i) }));
  const moveSection = (i: number, dir: -1 | 1) =>
    setSchema((s) => {
      const sections = s.sections.slice();
      const j = i + dir;
      if (j < 0 || j >= sections.length) return s;
      [sections[i], sections[j]] = [sections[j], sections[i]];
      return { ...s, sections };
    });
  const addSection = () =>
    setSchema((s) => ({ ...s, sections: [...s.sections, emptySection(`${t('mod.sectionPrefix')}${s.sections.length + 1}`)] }));

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error(t('mod.selectClinic')); return; }
    if (!nome.trim()) { toast.error(t('mod.nameRequired')); return; }
    setSaving(true);
    try {
      const schemaToSave: FichaSchema = { ...schema, titulo: nome.trim() };
      if (isNew) {
        const created = await modelosFichaRepo.create({
          clinicaId: clinicaAtivaId, nome: nome.trim(), descricao: descricao.trim() || null, schema: schemaToSave, compartilhado,
        });
        toast.success(t('mod.created'));
        navigate(`${base}/${created.id}`, { replace: true });
      } else {
        await modelosFichaRepo.update(modeloId, { nome: nome.trim(), descricao: descricao.trim() || null, schema: schemaToSave, compartilhado });
        toast.success(t('mod.saved'));
      }
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title={isNew ? t('mod.fichaEditor.newTitle') : t('mod.fichaEditor.editTitle')}
        subtitle={t('mod.fichaEditor.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="text" leftIcon={<ArrowLeft className="h-4 w-4" />} onClick={() => navigate(base)}>
              {t('common.voltar')}
            </Button>
            <Button
              variant="outline"
              leftIcon={preview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              onClick={() => setPreview((v) => !v)}
            >
              {preview ? t('mod.preview.close') : t('mod.preview.open')}
            </Button>
            <Button leftIcon={<Save className="h-4 w-4" />} loading={saving} onClick={handleSave}>
              {t('common.salvar')}
            </Button>
          </div>
        }
      />

      <Card className="mb-4 space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Input label={t('mod.nameLabel')} placeholder={t('mod.fichaEditor.namePlaceholder')} value={nome} onChange={(e) => setNome(e.target.value)} />
          <Input label={t('mod.descLabel')} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
        <label className="flex items-start gap-3 rounded-lg border border-divider bg-bg p-3">
          <input
            type="checkbox"
            checked={compartilhado}
            onChange={(e) => setCompartilhado(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-primary"
          />
          <span className="text-sm">
            <span className="font-semibold text-ink">{t('mod.share.title')}</span>
            <span className="block text-xs text-ink-muted">
              {t('mod.share.desc')}
            </span>
          </span>
        </label>
      </Card>

      {preview ? (
        <AnamneseForm
          schema={{ ...schema, titulo: nome }}
          values={{}}
          setField={() => {}}
          editableAudiences={new Set()}
        />
      ) : (
        <>
          {schema.sections.map((section, i) => (
            <SectionEditor
              key={section.key + i}
              section={section}
              index={i}
              count={schema.sections.length}
              makeFieldKey={makeFieldKey}
              onChange={(patch) => setSection(i, patch)}
              onRemove={() => removeSection(i)}
              onMove={(dir) => moveSection(i, dir)}
            />
          ))}
          <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={addSection}>
            {t('mod.addSection')}
          </Button>
        </>
      )}
    </div>
  );
}
