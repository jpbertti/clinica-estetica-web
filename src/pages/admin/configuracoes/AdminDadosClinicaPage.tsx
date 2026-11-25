import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Camera, Loader2, Mail, MapPin, Phone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { Loading } from '@/components/common/Loading';
import { cepMask, phoneMask } from '@/utils/format';
import { useT } from '@/i18n';
import { otimizarImagem } from '@/features/fotos/utils/compressImage';

/**
 * Dados da clínica (saiu de Configurações): logo, nome, descrição, endereço e contato.
 * É o que o cliente vê na página da clínica. Salvar fica na barra de baixo.
 */
export default function AdminDadosClinicaPage() {
  const navigate = useNavigate();
  const t = useT();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const fileRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(!config.loaded);
  const [saving, setSaving] = useState(false);
  const [nome, setNome] = useState(config.nomeComercial);
  const [cep, setCep] = useState(config.cep ?? '');
  const [rua, setRua] = useState(config.rua ?? '');
  const [numero, setNumero] = useState(config.numero ?? '');
  const [bairro, setBairro] = useState(config.bairro ?? '');
  const [cidade, setCidade] = useState(config.cidade ?? '');
  const [uf, setUf] = useState(config.uf ?? '');
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [telefoneFixo, setTelefoneFixo] = useState(config.telefoneFixo ?? '');
  const [telefoneFixoAtivo, setTelefoneFixoAtivo] = useState(config.telefoneFixoAtivo);
  const [whatsapp, setWhatsapp] = useState(config.whatsapp ?? '');
  const [emailContato, setEmailContato] = useState(config.emailContato ?? '');
  const [descricao, setDescricao] = useState(config.descricao ?? '');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(config.logoUrl);

  useEffect(() => {
    if (config.loaded) return;
    config.loadConfig(clinicaAtivaId).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!config.loaded) return;
    setNome(config.nomeComercial);
    setCep(config.cep ?? '');
    setRua(config.rua ?? '');
    setNumero(config.numero ?? '');
    setBairro(config.bairro ?? '');
    setCidade(config.cidade ?? '');
    setUf(config.uf ?? '');
    setTelefoneFixo(config.telefoneFixo ?? '');
    setTelefoneFixoAtivo(config.telefoneFixoAtivo);
    setWhatsapp(config.whatsapp ?? '');
    setEmailContato(config.emailContato ?? '');
    setDescricao(config.descricao ?? '');
    setLogoPreview(config.logoUrl);
    setLoading(false);
  }, [config.loaded]);

  const montarEndereco = () => {
    const linha1 = [rua.trim(), numero.trim()].filter(Boolean).join(', ');
    const cidadeUf = [cidade.trim(), uf.trim().toUpperCase()].filter(Boolean).join(' - ');
    return [linha1, bairro.trim(), cidadeUf].filter(Boolean).join(' - ');
  };

  const buscarCep = async (cepDigits: string) => {
    setBuscandoCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`, {
        signal: AbortSignal.timeout(8_000),
      });
      const data = await res.json();
      if (data?.erro) {
        toast.error(t('cfg.cepNotFound'));
        return;
      }
      if (data?.logradouro) setRua(data.logradouro);
      if (data?.bairro) setBairro(data.bairro);
      if (data?.localidade) setCidade(data.localidade);
      if (data?.uf) setUf(String(data.uf).toUpperCase().slice(0, 2));
    } catch {
      toast.error(t('cfg.cepFail'));
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleCepChange = (raw: string) => {
    const masked = cepMask(raw);
    setCep(masked);
    const digits = masked.replace(/\D/g, '');
    if (digits.length === 8) buscarCep(digits);
  };

  const onLogoPick = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procf.invalidImage'));
      return;
    }
    setLogoFile(file);
    const r = new FileReader();
    r.onload = (e) => setLogoPreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('cfg.nameRequired'));
      return;
    }
    setSaving(true);
    try {
      let logoUrl: string | null = config.logoUrl;
      if (logoFile) {
        const logo = await otimizarImagem(logoFile, 512);
        const ext = logo.name.split('.').pop()?.toLowerCase() || 'png';
        const fileName = `logo_clinica_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('perfis')
          .upload(fileName, logo, { cacheControl: '3600', upsert: true });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from('perfis').getPublicUrl(fileName);
        logoUrl = pub.publicUrl;
      }

      if (!clinicaAtivaId) {
        toast.error(t('srv.noActiveClinic'));
        return;
      }
      const payload = {
        clinica_id: clinicaAtivaId,
        nome_comercial: nome.trim(),
        endereco: montarEndereco(),
        cep: cep.trim() || null,
        rua: rua.trim() || null,
        numero: numero.trim() || null,
        bairro: bairro.trim() || null,
        cidade: cidade.trim() || null,
        uf: uf.trim().toUpperCase() || null,
        telefone_fixo: telefoneFixo.trim(),
        telefone_fixo_ativo: telefoneFixoAtivo,
        whatsapp: whatsapp.trim(),
        email_contato: emailContato.trim() || null,
        descricao: descricao.trim() || null,
        logo_url: logoUrl,
      };

      if (config.id == null) {
        const { error } = await supabase.from('configuracoes_clinica').insert(payload);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('configuracoes_clinica')
          .update(payload)
          .eq('id', config.id);
        if (error) throw error;
      }

      // Sincroniza o endereço na tabela `clinicas` (usada na lista/seleção de
      // clínicas) via RPC — o admin não pode escrever em `clinicas` direto (RLS).
      try {
        await supabase.rpc('update_clinic_address', {
          p_clinica: clinicaAtivaId,
          p_endereco: montarEndereco(),
          p_cidade: cidade.trim() || null,
          p_uf: uf.trim().toUpperCase() || null,
        });
      } catch {
        // não bloqueia o salvamento das configurações
      }

      await config.loadConfig(clinicaAtivaId);
      toast.success(t('cfg.saved'));
      navigate('/admin/configuracoes');
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader back="/admin/configuracoes" title={t('cfg.dataTitle')} subtitle={t('cfg.dataSub')} />

      <div className="flex flex-col gap-8">
        <section>
          <p className="eyebrow">{t('cfg.identityEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cfg.identity')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="flex items-center gap-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-soft-green">
                {logoPreview ? (
                  <img loading="lazy" decoding="async" src={logoPreview} alt={t('cfg.logoLabel')} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-primary">
                    <Building2 className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">{t('cfg.logoLabel')}</p>
                <p className="text-sm text-ink-muted">{t('cfg.logoHint')}</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  leftIcon={<Camera className="h-4 w-4" />}
                  onClick={() => fileRef.current?.click()}
                >
                  {logoPreview ? t('cfg.changeLogo') : t('cfg.addLogo')}
                </Button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => onLogoPick(e.target.files?.[0] ?? null)}
                />
              </div>
            </div>
            <Input
              label={t('cfg.commercialName')}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              leftIcon={<Building2 className="h-4 w-4" />}
            />
            <Textarea
              label={t('procf.description')}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={3}
              placeholder={t('cfg.descPlaceholder')}
            />
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('cfg.addressEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cfg.address')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
              <Input
                label="CEP"
                value={cep}
                onChange={(e) => handleCepChange(e.target.value)}
                leftIcon={<MapPin className="h-4 w-4" />}
                rightIcon={buscandoCep ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : undefined}
                placeholder="00000-000"
                inputMode="numeric"
                hint={t('cfg.cepHint')}
              />
              <Input label={t('cfg.number')} value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="numeric" />
            </div>
            <Input label={t('cfg.street')} value={rua} onChange={(e) => setRua(e.target.value)} />
            <Input label={t('cfg.district')} value={bairro} onChange={(e) => setBairro(e.target.value)} />
            <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
              <Input label={t('cfg.city')} value={cidade} onChange={(e) => setCidade(e.target.value)} />
              <Input label="UF" maxLength={2} value={uf} onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))} />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('cfg.contactEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('cfg.contact')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label="WhatsApp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(phoneMask(e.target.value))}
              leftIcon={<Phone className="h-4 w-4" />}
              inputMode="tel"
            />
            <Input
              label={t('cfg.contactEmail')}
              type="email"
              value={emailContato}
              onChange={(e) => setEmailContato(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
            />
            <Input
              label={t('cfg.landline')}
              value={telefoneFixo}
              onChange={(e) => setTelefoneFixo(phoneMask(e.target.value))}
              leftIcon={<Phone className="h-4 w-4" />}
              inputMode="tel"
            />
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">{t('cfg.showLandline')}</p>
                <p className="text-sm text-ink-muted">{t('cfg.showLandlineHint')}</p>
              </div>
              <Toggle checked={telefoneFixoAtivo} onChange={setTelefoneFixoAtivo} label={t('cfg.showLandline')} />
            </div>
          </div>
        </section>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('common.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving}>
          {t('common.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
