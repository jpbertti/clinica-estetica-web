import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Building2, Mail, Phone, Power } from 'lucide-react';
import { clinicasRepo } from '@/repositories/clinicas';
import type { ClinicaModel, PlanoModel } from '@/types/models';
import { PageHeader } from '@/components/common/PageHeader';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { ClinicMembersSection } from '@/components/super/ClinicMembersSection';
import { useT } from '@/i18n';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { humanizeError } from '@/lib/errors';
import { mascaraTelefone } from '@/utils/format';
import { useEvento } from '@/hooks/useEvento';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { atualizarTelas } from '@/lib/queryClient';

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);
}

const SEM_PLANOS: PlanoModel[] = [];
const CARTAO = 'flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card';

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
  // Teste grátis (T-16): na criação e na clínica que ficou sem assinatura.
  const [planoId, setPlanoId] = useState('');
  const [dias, setDias] = useState('30');
  const [iniciando, setIniciando] = useState(false);
  const { data: planos = SEM_PLANOS } = useQuery({ queryKey: ['super', 'planos-ativos'], queryFn: () => subscriptionsRepo.listAtivos() });
  const { data: assinatura, isSuccess: assinaturaLida, refetch: relerAssinatura } = useQuery({
    queryKey: ['super', 'assinatura', params.id],
    enabled: isEdit,
    queryFn: () => subscriptionsRepo.getByClinica(params.id as string),
  });
  const planoDoTeste = planoId || planos[Math.min(1, planos.length - 1)]?.id || '';
  const diasValidos = /^\d+$/.test(dias) && Number(dias) >= 1 && Number(dias) <= 365;

  useEffect(() => {
    if (!isEdit || !params.id) return;
    (async () => {
      try {
        const c = await clinicasRepo.getById(params.id!);
        if (!c) {
          toast.error(t('superClinicas.notFound'));
          navigate('/super/clinicas');
          return;
        }
        setNome(c.nomeComercial);
        setSlug(c.slug);
        setCidade(c.cidade ?? '');
        setUf(c.uf ?? '');
        setDescricao(c.descricao ?? '');
        setEndereco(c.endereco ?? '');
        setTelefone(c.telefone ? mascaraTelefone(c.telefone) : '');
        setWhatsapp(c.whatsapp ? mascaraTelefone(c.whatsapp) : '');
        setEmailContato(c.emailContato ?? '');
        setLogoUrl(c.logoUrl ?? '');
        setCapaUrl(c.capaUrl ?? '');
        setAtivo(c.ativo);
      } finally {
        setLoading(false);
      }
    })();
  }, [isEdit, params.id, navigate, t]);

  // Auto-slug enquanto o usuário digita o nome (apenas na criação)
  const sugerirSlug = useEvento(() => {
    if (!isEdit && nome && !slug) setSlug(slugify(nome));
  });
  useEffect(() => sugerirSlug(), [nome, sugerirSlug]);

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('superClinicas.nameRequired'));
      return;
    }
    if (!slug.trim()) {
      toast.error(t('superClinicas.slugRequired'));
      return;
    }
    if (!isEdit && !diasValidos) {
      toast.error(t('superClinicas.testePrazoErro'));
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
        toast.success(t('superClinicas.updated'));
      } else {
        const created = await clinicasRepo.create(payload);
        // A clínica já existe: se o teste falhar, a tela dela oferece iniciar de novo.
        try {
          await clinicasRepo.iniciarTeste(created.id, planoDoTeste, Number(dias));
          toast.success(t('superClinicas.created'));
        } catch (e) {
          toast.error(`${t('superClinicas.criadaSemTeste')} ${humanizeError(e)}`);
        }
        void atualizarTelas();
        navigate(`/super/clinicas/${created.id}`, { replace: true });
        return;
      }
      navigate('/super/clinicas');
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.saveError')));
    } finally {
      setSaving(false);
    }
  };

  const iniciarTeste = async () => {
    if (!params.id) return;
    if (!diasValidos) {
      toast.error(t('superClinicas.testePrazoErro'));
      return;
    }
    setIniciando(true);
    try {
      await clinicasRepo.iniciarTeste(params.id, planoDoTeste, Number(dias));
      toast.success(t('superClinicas.testeIniciado'));
      await relerAssinatura();
      void atualizarTelas();
    } catch (e) {
      toast.error(humanizeError(e, t('superClinicas.testeErro')));
    } finally {
      setIniciando(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const local = [cidade.trim(), uf.trim()].filter(Boolean).join(', ');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate('/super/clinicas')}
        title={isEdit ? t('superClinicas.editClinic') : t('superClinicas.newClinic')}
        subtitle={t('superClinicas.formSubtitle')}
      />

      <div className="flex flex-col gap-8">
        {/* Prévia: como a clínica aparece, atualiza enquanto digita */}
        <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {capaUrl.trim() && (
            <img loading="lazy" decoding="async" src={capaUrl} alt="" className="h-28 w-full object-cover" />
          )}
          <div className="flex items-center gap-4 p-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-soft-green text-primary" aria-hidden>
              {logoUrl.trim() ? (
                <img loading="lazy" decoding="async" src={logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <Building2 className="h-6 w-6" />
              )}
            </span>
            <span className="min-w-0 flex-1">
              <span className="eyebrow block">{t('superClinicas.preview')}</span>
              <span className="block truncate font-display text-xl font-bold text-primary">
                {nome.trim() || t('superClinicas.clinicNamePlaceholder')}
              </span>
              <span className="block truncate text-sm text-ink-muted">
                {[local || null, `/c/${slug || 'slug'}`].filter(Boolean).join(' · ')}
              </span>
            </span>
          </div>
        </div>

        <SecaoForm eyebrow={t('superClinicas.eyebrowIdentity')} titulo={t('superClinicas.identityTitle')}>
          <div className={CARTAO}>
            <Input label={t('superClinicas.commercialName')} value={nome} onChange={(e) => setNome(e.target.value)} />
            <Input
              label={t('superClinicas.slug')}
              value={slug}
              onChange={(e) => setSlug(slugify(e.target.value))}
              hint={t('superClinicas.slugHint')}
            />
            <div>
              <label className="label" htmlFor="supf-desc">
                {t('superClinicas.description')} <span className="font-normal text-ink-muted">· {t('formulario.optional')}</span>
              </label>
              <textarea
                id="supf-desc"
                rows={3}
                className="input-field resize-none"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder={t('superClinicas.descPlaceholder')}
              />
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('superClinicas.eyebrowLocation')} titulo={t('superClinicas.locationTitle')}>
          <div className={CARTAO}>
            <Input label={t('appCliente.svcs.address')} value={endereco} onChange={(e) => setEndereco(e.target.value)} />
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <Input label={t('superClinicas.city')} value={cidade} onChange={(e) => setCidade(e.target.value)} />
              </div>
              <Input
                label="UF"
                value={uf}
                onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                maxLength={2}
              />
            </div>
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('superClinicas.eyebrowContact')} titulo={t('superClinicas.contactTitle')} apoio={t('superClinicas.contactHint')}>
          <div className={CARTAO}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="WhatsApp"
                inputMode="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(mascaraTelefone(e.target.value))}
                leftIcon={<WhatsAppIcon className="h-4 w-4" />}
              />
              <Input
                label={t('superClinicas.landline')}
                inputMode="tel"
                value={telefone}
                onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                leftIcon={<Phone className="h-4 w-4" />}
              />
            </div>
            <Input
              label={t('superClinicas.contactEmail')}
              type="email"
              value={emailContato}
              onChange={(e) => setEmailContato(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
            />
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('superClinicas.eyebrowImages')} titulo={t('superClinicas.imagesTitle')} apoio={t('superClinicas.imagesHint')}>
          <div className={CARTAO}>
            <Input label={t('superClinicas.logoUrl')} value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." />
            <Input label={t('superClinicas.coverUrl')} value={capaUrl} onChange={(e) => setCapaUrl(e.target.value)} placeholder="https://..." />
          </div>
        </SecaoForm>

        {(!isEdit || (assinaturaLida && !assinatura)) && (
          <SecaoForm
            eyebrow={t('superClinicas.testeEyebrow')}
            titulo={t('superClinicas.testeTitulo')}
            apoio={isEdit ? t('superClinicas.testeSemPlano') : t('superClinicas.testeApoio')}
          >
            <div className={CARTAO}>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="supf-plano">{t('superClinicas.testePlano')}</label>
                  <select id="supf-plano" className="input-field" value={planoDoTeste} onChange={(e) => setPlanoId(e.target.value)}>
                    {planos.map((p) => (
                      <option key={p.id} value={p.id}>{p.nome}</option>
                    ))}
                  </select>
                </div>
                <Input
                  label={t('superClinicas.testeDias')}
                  inputMode="numeric"
                  value={dias}
                  onChange={(e) => setDias(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  hint={t('superClinicas.testeDiasDica')}
                />
              </div>
              {isEdit && (
                <Button className="self-start" onClick={iniciarTeste} loading={iniciando} disabled={!planoDoTeste}>
                  {t('superClinicas.testeIniciar')}
                </Button>
              )}
            </div>
          </SecaoForm>
        )}

        <SecaoForm eyebrow={t('superClinicas.eyebrowStatus')} titulo={t('superClinicas.statusTitle')}>
          <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
            <LinhaInterruptor
              icone={<Power />}
              titulo={t('superClinicas.activeLabel')}
              descricao={ativo ? t('superClinicas.activeOn') : t('superClinicas.activeOff')}
              ligado={ativo}
              onToggle={() => setAtivo(!ativo)}
            />
          </div>
        </SecaoForm>

        {/* Membros: só na edição (precisa do ID da clínica criada) */}
        {isEdit && params.id && <ClinicMembersSection clinicaId={params.id} />}
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/super/clinicas')} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
