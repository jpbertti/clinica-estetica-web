import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Building2, Camera, Loader2, Mail, MapPin, Phone, Star } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { satisfacaoRepo } from '@/repositories/satisfacao';
import { validarLinkGoogle } from '@/features/satisfacao/satisfacao';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { useVoltarPara } from '@/hooks/useVoltarPara';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { Toggle } from '@/components/ui/Toggle';
import { Loading } from '@/components/common/Loading';
import { mascaraCep, mascaraTelefone } from '@/utils/format';
import { RemoverFoto } from '@/components/common/RemoverFoto';
import { useT } from '@/i18n';
import { enviarImagemPublica } from '@/lib/uploadPublico';
import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';
import { atualizarTelas } from '@/lib/queryClient';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Clinica = iconeSistema('clinicas');

/**
 * Dados da clínica (saiu de Configurações): logo, nome, descrição, endereço e contato.
 * É o que o cliente vê na página da clínica. Salvar fica na barra de baixo.
 */
export default function AdminDadosClinicaPage() {
  const navigate = useNavigate();
  const voltarPara = useVoltarPara('/admin/configuracoes');
  // Vindo de "Endereço e contato" (Detalhes da clínica), a tela abre já no endereço.
  const foco = (useLocation().state as { foco?: string } | null)?.foco;
  const enderecoRef = useRef<HTMLElement>(null);
  const t = useT();
  const falhou = useFalhaAoCarregar();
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
  const [telefoneFixo, setTelefoneFixo] = useState(mascaraTelefone(config.telefoneFixo ?? ''));
  const [telefoneFixoAtivo, setTelefoneFixoAtivo] = useState(config.telefoneFixoAtivo);
  const [whatsapp, setWhatsapp] = useState(mascaraTelefone(config.whatsapp ?? ''));
  const [emailContato, setEmailContato] = useState(config.emailContato ?? '');
  const [descricao, setDescricao] = useState(config.descricao ?? '');
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(config.logoUrl);
  // Link de avaliação no Google (12.5). Só vai no salvar depois de lido do banco.
  const [linkGoogle, setLinkGoogle] = useState('');
  const [linkGoogleLido, setLinkGoogleLido] = useState(false);
  const [erroLinkGoogle, setErroLinkGoogle] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicaAtivaId) return;
    let vivo = true;
    satisfacaoRepo
      .linkGoogle(clinicaAtivaId)
      .then((link) => {
        if (!vivo) return;
        setLinkGoogle(link ?? '');
        setLinkGoogleLido(true);
      })
      .catch((e) => captureError(e, { onde: 'config.linkGoogle' }));
    return () => {
      vivo = false;
    };
  }, [clinicaAtivaId]);

  const carregarConfig = useEvento(() => {
    if (config.loaded) return;
    void config.loadConfig(clinicaAtivaId).then(() => {
      // Formulário em branco, salvo, apagaria os dados da clínica.
      const { falha } = useAppConfig.getState();
      if (falha) falhou(falha);
      else setLoading(false);
    });
  });
  useEffect(() => carregarConfig(), [carregarConfig]);

  const preencherDaConfig = useEvento(() => {
    if (!config.loaded) return;
    setNome(config.nomeComercial);
    setCep(config.cep ?? '');
    setRua(config.rua ?? '');
    setNumero(config.numero ?? '');
    setBairro(config.bairro ?? '');
    setCidade(config.cidade ?? '');
    setUf(config.uf ?? '');
    setTelefoneFixo(mascaraTelefone(config.telefoneFixo ?? ''));
    setTelefoneFixoAtivo(config.telefoneFixoAtivo);
    setWhatsapp(mascaraTelefone(config.whatsapp ?? ''));
    setEmailContato(config.emailContato ?? '');
    setDescricao(config.descricao ?? '');
    setLogoPreview(config.logoUrl);
    setLoading(false);
  });
  useEffect(() => preencherDaConfig(), [config.loaded, preencherDaConfig]);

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
        toast.error(t('configuracoes.cepNotFound'));
        return;
      }
      if (data?.logradouro) setRua(data.logradouro);
      if (data?.bairro) setBairro(data.bairro);
      if (data?.localidade) setCidade(data.localidade);
      if (data?.uf) setUf(String(data.uf).toUpperCase().slice(0, 2));
    } catch {
      toast.error(t('configuracoes.cepFail'));
    } finally {
      setBuscandoCep(false);
    }
  };

  const handleCepChange = (raw: string) => {
    const masked = mascaraCep(raw);
    setCep(masked);
    const digits = masked.replace(/\D/g, '');
    if (digits.length === 8) buscarCep(digits);
  };

  const onLogoPick = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error(t('procedimentoForm.invalidImage'));
      return;
    }
    setLogoFile(file);
    const r = new FileReader();
    r.onload = (e) => setLogoPreview(e.target?.result as string);
    r.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!nome.trim()) {
      toast.error(t('configuracoes.nameRequired'));
      return;
    }
    if (validarLinkGoogle(linkGoogle) === 'invalido') {
      setErroLinkGoogle(t('configuracoes.googleLinkInvalid'));
      toast.error(t('configuracoes.googleLinkInvalid'));
      return;
    }
    setSaving(true);
    try {
      // Sem prévia e sem arquivo: o logo foi tirado.
      let logoUrl: string | null = logoPreview ? config.logoUrl : null;
      if (logoFile && clinicaAtivaId) {
        logoUrl = await enviarImagemPublica('perfis', clinicaAtivaId, logoFile, { prefixo: 'logo', maxDim: 512 });
      }

      if (!clinicaAtivaId) {
        toast.error(t('servicos.noActiveClinic'));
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
        ...(linkGoogleLido ? { link_avaliacao_google: linkGoogle.trim() || null } : {}),
      };

      if (config.id == null) {
        await configuracoesRepo.criar(payload);
      } else {
        await configuracoesRepo.atualizar(config.id, payload);
      }

      // Sincroniza o endereço na tabela `clinicas` (usada na lista/seleção de
      // clínicas) via RPC — o admin não pode escrever em `clinicas` direto (RLS).
      try {
        await configuracoesRepo.atualizarEnderecoClinica(clinicaAtivaId, {
          endereco: montarEndereco(),
          cidade: cidade.trim(),
          uf: uf.trim().toUpperCase(),
        });
      } catch (e) {
        // Não bloqueia o salvamento das configurações: segue, mas fica registrado.
        captureError(e, { onde: 'config.enderecoClinica' });
      }

      void atualizarTelas();
      await config.loadConfig(clinicaAtivaId);
      toast.success(t('configuracoes.saved'));
      navigate(voltarPara);
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!loading && foco === 'endereco') enderecoRef.current?.scrollIntoView?.({ block: 'start' });
  }, [loading, foco]);

  if (loading) return <Loading />;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back={voltarPara} title={t('configuracoes.dataTitle')} subtitle={t('configuracoes.dataSub')} />

      <div className="flex flex-col gap-8">
        <section>
          <p className="eyebrow">{t('configuracoes.identityEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('configuracoes.identity')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <div className="flex items-center gap-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-soft-green">
                {logoPreview ? (
                  <img loading="lazy" decoding="async" src={logoPreview} alt={t('configuracoes.logoLabel')} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-primary">
                    <Clinica />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">{t('configuracoes.logoLabel')}</p>
                <p className="text-sm text-ink-muted">{t('configuracoes.logoHint')}</p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2"
                  leftIcon={<Camera className="h-4 w-4" />}
                  onClick={() => fileRef.current?.click()}
                >
                  {logoPreview ? t('configuracoes.changeLogo') : t('configuracoes.addLogo')}
                </Button>
                {logoPreview && (
                  <RemoverFoto
                    rotulo={t('configuracoes.removeLogo')}
                    className="mt-1"
                    onClick={() => {
                      setLogoFile(null);
                      setLogoPreview(null);
                      if (fileRef.current) fileRef.current.value = '';
                    }}
                  />
                )}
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
              label={t('configuracoes.commercialName')}
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              leftIcon={<Building2 className="h-4 w-4" />}
            />
            <Textarea
              label={t('procedimentoForm.description')}
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              rows={3}
              placeholder={t('configuracoes.descPlaceholder')}
            />
          </div>
        </section>

        <section id="endereco" ref={enderecoRef} className="scroll-mt-24">
          <p className="eyebrow">{t('configuracoes.addressEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('configuracoes.address')}</h2>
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
                hint={t('configuracoes.cepHint')}
              />
              <Input label={t('configuracoes.number')} value={numero} onChange={(e) => setNumero(e.target.value)} inputMode="numeric" />
            </div>
            <Input label={t('configuracoes.street')} value={rua} onChange={(e) => setRua(e.target.value)} />
            <Input label={t('configuracoes.district')} value={bairro} onChange={(e) => setBairro(e.target.value)} />
            <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3">
              <Input label={t('configuracoes.city')} value={cidade} onChange={(e) => setCidade(e.target.value)} />
              <Input label="UF" maxLength={2} value={uf} onChange={(e) => setUf(e.target.value.toUpperCase().slice(0, 2))} />
            </div>
          </div>
        </section>

        <section>
          <p className="eyebrow">{t('configuracoes.contactEyebrow')}</p>
          <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('configuracoes.contact')}</h2>
          <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Input
              label="WhatsApp"
              value={whatsapp}
              onChange={(e) => setWhatsapp(mascaraTelefone(e.target.value))}
              leftIcon={<Phone className="h-4 w-4" />}
              inputMode="tel"
            />
            <Input
              label={t('configuracoes.contactEmail')}
              type="email"
              value={emailContato}
              onChange={(e) => setEmailContato(e.target.value)}
              leftIcon={<Mail className="h-4 w-4" />}
            />
            <Input
              label={t('configuracoes.landline')}
              value={telefoneFixo}
              onChange={(e) => setTelefoneFixo(mascaraTelefone(e.target.value))}
              leftIcon={<Phone className="h-4 w-4" />}
              inputMode="tel"
            />
            <Input
              label={t('configuracoes.googleLink')}
              type="url"
              inputMode="url"
              value={linkGoogle}
              onChange={(e) => {
                setLinkGoogle(e.target.value);
                setErroLinkGoogle(null);
              }}
              leftIcon={<Star className="h-4 w-4" />}
              placeholder="https://g.page/r/..."
              hint={t('configuracoes.googleLinkHint')}
              error={erroLinkGoogle ?? undefined}
              disabled={!linkGoogleLido}
            />
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-primary">{t('configuracoes.showLandline')}</p>
                <p className="text-sm text-ink-muted">{t('configuracoes.showLandlineHint')}</p>
              </div>
              <Toggle checked={telefoneFixoAtivo} onChange={setTelefoneFixoAtivo} label={t('configuracoes.showLandline')} />
            </div>
          </div>
        </section>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate(voltarPara)} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
