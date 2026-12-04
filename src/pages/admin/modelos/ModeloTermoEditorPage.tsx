import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Eye, Pencil, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { termosModeloRepo } from '@/repositories';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { Loading } from '@/components/common/Loading';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';

type Aba = 'editar' | 'previa';

export default function ModeloTermoEditorPage() {
  const { modeloId = '' } = useParams<{ modeloId: string }>();
  const navigate = useNavigate();
  const t = useT();
  const location = useLocation();
  const isProf = location.pathname.startsWith('/profissional');
  const base = isProf ? '/profissional/modelos-termo' : '/admin/modelos-termo';
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const isNew = modeloId === 'novo';
  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [nome, setNome] = useState('');
  const [descricao, setDescricao] = useState('');
  const [conteudo, setConteudo] = useState('');
  const [aba, setAba] = useState<Aba>('editar');
  // Novo: admin compartilha (modelo da clínica); profissional nasce privado.
  const [compartilhado, setCompartilhado] = useState(!isProf);

  useEffect(() => {
    if (isNew) return;
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const m = await termosModeloRepo.getById(modeloId);
        if (m && !cancel) {
          setNome(m.nome);
          setDescricao(m.descricao ?? '');
          setConteudo(m.conteudo);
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

  const handleSave = async () => {
    if (!clinicaAtivaId) { toast.error(t('mod.selectClinic')); return; }
    if (!nome.trim()) { toast.error(t('mod.nameRequired')); return; }
    if (!conteudo.trim()) { toast.error(t('mod.termoEditor.emptyContent')); return; }
    setSaving(true);
    try {
      if (isNew) {
        const created = await termosModeloRepo.create({
          clinicaId: clinicaAtivaId, nome: nome.trim(), descricao: descricao.trim() || null, conteudo, compartilhado,
        });
        toast.success(t('mod.created'));
        navigate(`${base}/${created.id}`, { replace: true });
      } else {
        await termosModeloRepo.update(modeloId, { nome: nome.trim(), descricao: descricao.trim() || null, conteudo, compartilhado });
        toast.success(t('mod.saved'));
      }
    } catch (e: any) {
      toast.error(humanizeError(e, t('mod.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        back={() => navigate(base)}
        title={isNew ? t('mod.termoEditor.newTitle') : t('mod.termoEditor.editTitle')}
        subtitle={t('mod.termoEditor.subtitle')}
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
        <article className="rounded-2xl bg-bg-card p-6 shadow-card sm:p-8">
          <h2 className="font-display text-2xl font-bold text-primary">{nome || t('mod.termoEditor.contentLabel')}</h2>
          <p className="mt-4 whitespace-pre-wrap break-words leading-relaxed text-ink">
            {conteudo || <span className="text-ink-muted">{t('mod.termoEditor.contentPlaceholder')}</span>}
          </p>
          <div className="mt-12 border-t border-ink/40 pt-2 text-center text-sm text-ink-muted sm:mx-auto sm:w-2/3">
            {t('mod.termoEditor.signLine')}
          </div>
        </article>
      ) : (
        <div className="flex flex-col gap-8">
          <SecaoForm eyebrow={t('mod.eyebrowModel')} titulo={t('mod.modelTitle')}>
            <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
              <div className="flex flex-col gap-4 p-4">
                <Input label={t('mod.nameLabel')} placeholder={t('mod.termoEditor.namePlaceholder')} value={nome} onChange={(e) => setNome(e.target.value)} />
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

          <SecaoForm eyebrow={t('mod.eyebrowSections')} titulo={t('mod.termoEditor.contentLabel')} apoio={t('mod.termoEditor.contentHint')}>
            <div className="rounded-2xl bg-bg-card p-4 shadow-card">
              <textarea
                rows={18}
                value={conteudo}
                onChange={(e) => setConteudo(e.target.value)}
                placeholder={t('mod.termoEditor.contentPlaceholder')}
                aria-label={t('mod.termoEditor.contentLabel')}
                className="input-field leading-relaxed"
              />
              <p className="mt-2 text-right text-sm text-ink-muted">
                {conteudo.length} {t('lem.chars')}
              </p>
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
