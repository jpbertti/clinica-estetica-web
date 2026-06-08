import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowLeft, Building2, Save } from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import type { ClinicaModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { ClinicMembersSection } from './_ClinicMembersSection';
import { useT } from '@/i18n';

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

export default function SuperClinicaFormPage() {
  const navigate = useNavigate();
  const t = useT();
  const params = useParams<{ id?: string }>();
  const isEdit = !!params.id;

  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [nome, setNome] = useState('');
  const [slug, setSlug] = useState('');
  const [cidade, setCidade] = useState('');
  const [uf, setUf] = useState('');
  const [descricao, setDescricao] = useState('');
  const [endereco, setEndereco] = useState('');
  const [telefone, setTelefone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [emailContato, setEmailContato] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [capaUrl, setCapaUrl] = useState('');
  const [ativo, setAtivo] = useState(true);

  useEffect(() => {
    if (!isEdit || !params.id) return;
    (async () => {
      try {
        const c = await clinicasRepo.getById(params.id!);
        if (!c) {
          toast.error(t('sup.notFound'));
          navigate('/super/clinicas');
          return;
        }
        setNome(c.nomeComercial);
        setSlug(c.slug);
        setCidade(c.cidade ?? '');
        setUf(c.uf ?? '');
        setDescricao(c.descricao ?? '');
        setEndereco(c.endereco ?? '');
        setTelefone(c.telefone ?? '');
        setWhatsapp(c.whatsapp ?? '');
        setEmailContato(c.emailContato ?? '');
        setLogoUrl(c.logoUrl ?? '');
        setCapaUrl(c.capaUrl ?? '');
        setAtivo(c.ativo);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, params.id, navigate]);

  // Auto-slug enquanto o usuário digita o nome (apenas na criação)
  useEffect(() => {
    if (!isEdit && nome && !slug) setSlug(slugify(nome));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nome]);

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('sup.nameRequired'));
      return;
    }
    if (!slug.trim()) {
      toast.error(t('sup.slugRequired'));
      return;
    }
    setSaving(true);
    try {
      const payload: Omit<ClinicaModel, 'id' | 'criadoEm'> = {
        nomeComercial: nome.trim(),
        slug: slug.trim(),
        cidade: cidade.trim() || null,
        uf: uf.trim().toUpperCase() || null,
        descricao: descricao.trim() || null,
        endereco: endereco.trim() || null,
        telefone: telefone.trim() || null,
        whatsapp: whatsapp.trim() || null,
        emailContato: emailContato.trim() || null,
        logoUrl: logoUrl.trim() || null,
        capaUrl: capaUrl.trim() || null,
        ativo,
      };
      if (isEdit && params.id) {
        await clinicasRepo.update(params.id, payload);
        toast.success(t('sup.updated'));
      } else {
        const created = await clinicasRepo.create(payload);
        toast.success(t('sup.created'));
        navigate(`/super/clinicas/${created.id}`, { replace: true });
        return;
      }
      navigate('/super/clinicas');
    } catch (e: any) {
      toast.error(e?.message ?? t('mod.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={isEdit ? t('sup.editClinic') : t('sup.newClinic')}
        subtitle={t('sup.formSubtitle')}
        actions={
          <Button
            variant="text"
            leftIcon={<ArrowLeft className="h-4 w-4" />}
            onClick={() => navigate('/super/clinicas')}
          >
            {t('common.voltar')}
          </Button>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="md:col-span-2">
          <Card>
            <h3 className="mb-3 inline-flex items-center gap-2 font-display text-lg text-primary">
              <Building2 className="h-5 w-5" /> {t('sup.identity')}
            </h3>
            <div className="grid gap-3 md:grid-cols-2">
              <Input
                label={t('sup.commercialName')}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                className="md:col-span-2"
              />
              <Input
                label={t('sup.slug')}
                value={slug}
                onChange={(e) => setSlug(slugify(e.target.value))}
                hint={t('sup.slugHint')}
              />
              <Input label={t('sup.city')} value={cidade} onChange={(e) => setCidade(e.target.value)} />
              <Input
                label="UF"
                value={uf}
                onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                maxLength={2}
              />
              <Input
                label={t('cli.svcs.address')}
                value={endereco}
                onChange={(e) => setEndereco(e.target.value)}
                className="md:col-span-2"
              />
              <div className="md:col-span-2">
                <label className="label">{t('sup.description')}</label>
                <textarea
                  rows={3}
                  className="input-field resize-none"
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder={t('sup.descPlaceholder')}
                />
              </div>
              <Input
                label={t('sup.landline')}
                value={telefone}
                onChange={(e) => setTelefone(e.target.value)}
              />
              <Input
                label="WhatsApp"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
              <Input
                label={t('sup.contactEmail')}
                type="email"
                value={emailContato}
                onChange={(e) => setEmailContato(e.target.value)}
                className="md:col-span-2"
              />
              <Input
                label={t('sup.logoUrl')}
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
                className="md:col-span-2"
              />
              <Input
                label={t('sup.coverUrl')}
                value={capaUrl}
                onChange={(e) => setCapaUrl(e.target.value)}
                placeholder="https://..."
                className="md:col-span-2"
              />
              <label className="inline-flex items-center gap-2 text-sm md:col-span-2">
                <input
                  type="checkbox"
                  checked={ativo}
                  onChange={(e) => setAtivo(e.target.checked)}
                  className="h-5 w-5 accent-primary"
                />
                <span className="font-semibold text-primary">
                  {t('sup.activeLabel')}
                </span>
              </label>
            </div>
          </Card>
        </div>

        <div>
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('sup.preview')}</h3>
            <div className="flex flex-col items-center text-center">
              <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-divider bg-soft-green">
                {logoUrl ? (
                  <img src={logoUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <Building2 className="h-8 w-8 text-primary" />
                )}
              </div>
              <p className="mt-3 font-display text-base font-bold text-primary">
                {nome || t('sup.clinicNamePlaceholder')}
              </p>
              <p className="text-xs text-ink-muted">/c/{slug || 'slug'}</p>
            </div>
          </Card>
          {isEdit && params.id && (
            <p className="mt-4 text-xs text-ink-muted">
              {t('sup.membersHint')}
            </p>
          )}
        </div>
      </div>

      {/* Aba Membros — só disponível na edição (precisa do ID da clínica criada) */}
      {isEdit && params.id && (
        <div className="mt-6">
          <ClinicMembersSection clinicaId={params.id} />
        </div>
      )}

      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="text" onClick={() => navigate('/super/clinicas')} disabled={saving}>
          {t('common.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
          {t('common.salvar')}
        </Button>
      </div>
    </div>
  );
}
