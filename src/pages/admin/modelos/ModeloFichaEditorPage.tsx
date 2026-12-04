import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Eye, Pencil, Plus, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { modelosFichaRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { Loading } from '@/components/common/Loading';
import { confirmar } from '@/components/dialogs/ConfirmDialog';
import type { FichaAudience, FichaSchema, SectionDef } from '@/features/anamnese/schema/types';
import { normalizeSchema, emptySchema, emptySection, uniqueKey, collectKeys } from '@/features/anamnese/schema/validate';
import { SectionEditor } from '@/features/anamnese/editor/SectionEditor';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

type Aba = 'editar' | 'previa';

// Na prévia dá para preencher tudo (só para testar; nada é salvo).
const TODAS_AUDIENCIAS = new Set<FichaAudience>(['cliente', 'profissional']);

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
  const [aba, setAba] = useState<Aba>('editar');
  const [previa, setPrevia] = useState<Record<string, unknown>>({});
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
        if (!cancel) toast.error(humanizeError(e, t('mod.loadError')));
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
  const removeSection = async (i: number) => {
    const sec = schema.sections[i];
    const ok = await confirmar({
      variant: 'danger',
      title: t('mod.removeSectionTitle'),
      message: t('mod.removeSectionDesc', { nome: sec?.title || t('mod.sectionPrefix') + (i + 1), n: sec?.fields.length ?? 0 }),
      confirmLabel: t('common.remover'),
    });
    if (!ok) return;
    setSchema((s) => ({ ...s, sections: s.sections.filter((_, idx) => idx !== i) }));
  };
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
      toast.error(humanizeError(e, t('mod.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const nSec = schema.sections.length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        back={() => navigate(base)}
        title={isNew ? t('mod.fichaEditor.newTitle') : t('mod.fichaEditor.editTitle')}
        subtitle={t('mod.fichaEditor.subtitle')}
      />

      <Tabs<Aba>
        className="mb-8"
        value={aba}
        onChange={setAba}
        items={[
          { id: 'editar', label: t('mod.tabEdit'), icon: <Pencil className="h-4 w-4" /> },
          { id: 'previa', label: t('mod.preview.open'), icon: <Eye className="h-4 w-4" /> },
        ]}
      />

      {aba === 'previa' ? (
        <AnamneseForm
          schema={{ ...schema, titulo: nome }}
          values={previa}
          setField={(k, v) => setPrevia((p) => ({ ...p, [k]: v }))}
          editableAudiences={TODAS_AUDIENCIAS}
        />
      ) : (
        <div className="flex flex-col gap-8">
          <SecaoForm eyebrow={t('mod.eyebrowModel')} titulo={t('mod.modelTitle')}>
            <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="grid gap-4 p-4 sm:grid-cols-2">
                <Input label={t('mod.nameLabel')} placeholder={t('mod.fichaEditor.namePlaceholder')} value={nome} onChange={(e) => setNome(e.target.value)} />
                <Input label={t('mod.descLabel')} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
              </div>
              <div className="border-t border-divider">
                <LinhaInterruptor
                  icone={<Users />}
                  titulo={t('mod.share.title')}
                  descricao={compartilhado ? t('mod.share.on') : t('mod.share.off')}
                  ligado={compartilhado}
                  onToggle={() => setCompartilhado((v) => !v)}
                />
              </div>
            </div>
          </SecaoForm>

          <SecaoForm
            eyebrow={t('mod.eyebrowSections')}
            titulo={t('mod.sectionsTitle')}
            apoio={nSec === 1 ? t('mod.sectionsHintOne') : t('mod.sectionsHintMany', { n: nSec })}
          >
            <div className="flex flex-col gap-4">
              {schema.sections.map((section, i) => (
                <SectionEditor
                  key={section.key + i}
                  section={section}
                  index={i}
                  count={nSec}
                  makeFieldKey={makeFieldKey}
                  onChange={(patch) => setSection(i, patch)}
                  onRemove={() => removeSection(i)}
                  onMove={(dir) => moveSection(i, dir)}
                />
              ))}
              <Button variant="outline" leftIcon={<Plus className="h-4 w-4" />} onClick={addSection} className="w-full">
                {t('mod.addSection')}
              </Button>
            </div>
          </SecaoForm>
        </div>
      )}

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate(base)} disabled={saving}>
          {t('common.cancelar')}
        </Button>
        <Button loading={saving} onClick={handleSave}>
          {t('common.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
