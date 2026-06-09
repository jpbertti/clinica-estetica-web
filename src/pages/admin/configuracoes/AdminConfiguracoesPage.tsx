import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  Building2,
  Camera,
  ChevronRight,
  Clock,
  CreditCard,
  DollarSign,
  FileCheck2,
  FileSignature,
  FileText,
  Gift,
  Images,
  Info,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  Tag,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { cepMask, phoneMask } from '@/utils/format';
import { useT } from '@/i18n';

export default function AdminConfiguracoesPage() {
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
      const res = await fetch(`https://viacep.com.br/ws/${cepDigits}/json/`);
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
        const ext = logoFile.name.split('.').pop()?.toLowerCase() || 'png';
        const fileName = `logo_clinica_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from('perfis')
          .upload(fileName, logoFile, { cacheControl: '3600', upsert: true });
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
    } catch (e: any) {
      toast.error(e?.message ?? t('common.saveError'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div>
      <PageHeader
        title={t('nav.configuracoes')}
        subtitle={t('cfg.subtitle')}
        actions={
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            {t('common.salvar')}
          </Button>
        }
      />

      <div className="grid gap-6 md:grid-cols-3">
        {/* Coluna esquerda: Logo (compacto) + Atalhos */}
        <div className="space-y-4 md:col-span-1">
          <Card className="flex flex-col items-center !p-4">
            <div className="relative">
              <div className="h-24 w-24 overflow-hidden rounded-2xl border-4 border-white shadow-elev">
                {logoPreview ? (
                  <img src={logoPreview} alt="Logo" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-soft-green">
                    <Building2 className="h-10 w-10 text-primary" />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-accent text-white shadow-card hover:opacity-90"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onLogoPick(e.target.files?.[0] ?? null)}
              />
            </div>
            <p className="mt-3 text-center font-display text-base font-bold text-primary">{nome}</p>
            <p className="text-[11px] text-ink-muted">{t('cfg.logoLabel')}</p>
          </Card>

          <div>
            <h2 className="mb-2 font-display text-base font-bold text-primary">{t('cfg.shortcuts')}</h2>
            <div className="space-y-2">
              <ShortcutCard
                icon={<Info className="h-5 w-5" />}
                title={t('cfg.scDetails')}
                subtitle={t('cfg.scDetailsSub')}
                onClick={() => navigate('/admin/configuracoes/detalhes')}
              />
              <ShortcutCard
                icon={<Clock className="h-5 w-5" />}
                title={t('cfg.scHours')}
                subtitle={t('cfg.scHoursSub')}
                onClick={() => navigate('/admin/horarios')}
              />
              <ShortcutCard
                icon={<DollarSign className="h-5 w-5" />}
                title={t('cfg.scFees')}
                subtitle={t('cfg.scFeesSub')}
                onClick={() => navigate('/admin/configuracoes/taxas')}
              />
              <ShortcutCard
                icon={<CreditCard className="h-5 w-5" />}
                title={t('cfg.scPayments')}
                subtitle={t('cfg.scPaymentsSub')}
                onClick={() => navigate('/admin/configuracoes/pagamentos')}
              />
              <ShortcutCard
                icon={<FileCheck2 className="h-5 w-5" />}
                title={t('cfg.scNfse')}
                subtitle={t('cfg.scNfseSub')}
                onClick={() => navigate('/admin/configuracoes/nfse')}
              />
              <ShortcutCard
                icon={<Tag className="h-5 w-5" />}
                title={t('promo.title')}
                subtitle={t('cfg.scPromosSub')}
                onClick={() => navigate('/admin/promocoes')}
              />
              <ShortcutCard
                icon={<Gift className="h-5 w-5" />}
                title={t('nav.fidelidade')}
                subtitle={t('cfg.scFidelidadeSub')}
                onClick={() => navigate('/admin/fidelidade')}
              />
              <ShortcutCard
                icon={<FileText className="h-5 w-5" />}
                title={t('cfg.scFichas')}
                subtitle={t('cfg.scFichasSub')}
                onClick={() => navigate('/admin/modelos-ficha')}
              />
              <ShortcutCard
                icon={<FileSignature className="h-5 w-5" />}
                title={t('cfg.scTermos')}
                subtitle={t('cfg.scTermosSub')}
                onClick={() => navigate('/admin/modelos-termo')}
              />
              <ShortcutCard
                icon={<Images className="h-5 w-5" />}
                title={t('cfg.scFotos')}
                subtitle={t('cfg.scFotosSub')}
                onClick={() => navigate('/admin/clientes')}
              />
              <ShortcutCard
                icon={<KeyRound className="h-5 w-5" />}
                title={t('prof.perfil.changePassword')}
                subtitle={t('cfg.scPasswordSub')}
                onClick={() => navigate('/alterar-senha')}
              />
            </div>
          </div>
        </div>

        <div className="space-y-4 md:col-span-2">
          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('cfg.identity')}</h3>
            <div className="space-y-3">
              <Input
                label={t('cfg.commercialName')}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                leftIcon={<Building2 className="h-4 w-4" />}
              />
              <div className="rounded-xl border border-divider p-3">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-muted">
                  {t('cfg.address')}
                </p>
                <div className="grid gap-3 md:grid-cols-6">
                  <div className="md:col-span-2">
                    <Input
                      label="CEP"
                      value={cep}
                      onChange={(e) => handleCepChange(e.target.value)}
                      leftIcon={<MapPin className="h-4 w-4" />}
                      rightIcon={
                        buscandoCep ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : undefined
                      }
                      placeholder="00000-000"
                      inputMode="numeric"
                      hint={t('cfg.cepHint')}
                    />
                  </div>
                  <div className="md:col-span-4">
                    <Input label={t('cfg.street')} value={rua} onChange={(e) => setRua(e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label={t('cfg.number')}
                      value={numero}
                      onChange={(e) => setNumero(e.target.value)}
                      inputMode="numeric"
                    />
                  </div>
                  <div className="md:col-span-4">
                    <Input label={t('cfg.district')} value={bairro} onChange={(e) => setBairro(e.target.value)} />
                  </div>
                  <div className="md:col-span-4">
                    <Input label={t('cfg.city')} value={cidade} onChange={(e) => setCidade(e.target.value)} />
                  </div>
                  <div className="md:col-span-2">
                    <Input
                      label="UF"
                      maxLength={2}
                      value={uf}
                      onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))}
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="label">{t('procf.description')}</label>
                <textarea
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  rows={3}
                  className="input-field resize-none"
                  placeholder={t('cfg.descPlaceholder')}
                />
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-display text-lg text-primary">{t('cfg.contact')}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {/* Coluna 1: Telefone fixo + toggle de exibição logo abaixo */}
              <div className="space-y-3">
                <Input
                  label={t('cfg.landline')}
                  value={telefoneFixo}
                  onChange={(e) => setTelefoneFixo(phoneMask(e.target.value))}
                  leftIcon={<Phone className="h-4 w-4" />}
                />
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={telefoneFixoAtivo}
                    onChange={(e) => setTelefoneFixoAtivo(e.target.checked)}
                    className="h-5 w-5 accent-primary"
                  />
                  <span className="font-semibold text-primary">
                    {t('cfg.showLandline')}
                  </span>
                </label>
              </div>

              {/* Coluna 2: WhatsApp + E-mail logo abaixo */}
              <div className="space-y-3">
                <Input
                  label="WhatsApp"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(phoneMask(e.target.value))}
                  leftIcon={<Phone className="h-4 w-4" />}
                />
                <Input
                  label={t('cfg.contactEmail')}
                  type="email"
                  value={emailContato}
                  onChange={(e) => setEmailContato(e.target.value)}
                  leftIcon={<Mail className="h-4 w-4" />}
                />
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

function ShortcutCard({
  icon,
  title,
  subtitle,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left shadow-card transition-colors hover:bg-bg"
    >
      <span className="shrink-0 rounded-md bg-primary/10 p-2 text-primary">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-bold text-primary">{title}</p>
        <p className="truncate text-[11px] text-ink-muted">{subtitle}</p>
      </div>
      <ChevronRight className="h-4 w-4 shrink-0 text-accent" />
    </button>
  );
}
