import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { AtSign, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { configuracoesRepo } from '@/repositories/configuracoes';
import { useAppConfig, type Comodidades, type FormasPagamento, type RedeSocial } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { SecaoForm } from '@/components/common/SecaoForm';
import { MenuItem, MenuList } from '@/components/ui/MenuList';
import { Loading } from '@/components/common/Loading';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import type { ComponentType } from 'react';
import { useEvento } from '@/hooks/useEvento';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const Wifi = iconeSistema('wifi');
const Carro = iconeSistema('carro');
const Acessibilidade = iconeSistema('acessibilidade');
const Crianca = iconeSistema('atendimento-crianca');
const Pix = iconeSistema('pix');
const Cartao = iconeSistema('cartao');
const Dinheiro = iconeSistema('dinheiro');
const Instagram = iconeSistema('instagram');
const Facebook = iconeSistema('facebook');
const Tiktok = iconeSistema('tiktok');
const Youtube = iconeSistema('youtube');
const Linkedin = iconeSistema('linkedin');
const Relogio = iconeSistema('relogio');
const Localizacao = iconeSistema('localizacao');
const Adicionar = iconeSistema('adicionar');

const COMODIDADES: Array<{ key: keyof Comodidades; labelKey: string; icon: ComponentType<{ className?: string }> }> = [
  { key: 'wifi', labelKey: 'Wi-Fi', icon: Wifi },
  { key: 'estacionamento', labelKey: 'detalhesClinica.parking', icon: Carro },
  { key: 'acessibilidade', labelKey: 'detalhesClinica.accessibility', icon: Acessibilidade },
  { key: 'atendimento_crianca', labelKey: 'detalhesClinica.childCare', icon: Crianca },
];

const PAGAMENTOS: Array<{ key: keyof FormasPagamento; labelKey: string; icon: ComponentType<{ className?: string }> }> = [
  { key: 'pix', labelKey: 'Pix', icon: Pix },
  { key: 'debito', labelKey: 'formaPagamento.cartao_debito', icon: Cartao },
  { key: 'credito', labelKey: 'formaPagamento.cartao_credito', icon: Cartao },
  { key: 'dinheiro', labelKey: 'formaPagamento.dinheiro', icon: Dinheiro },
];

export const REDES_OPCOES: Array<{ value: string; label: string; icon: ComponentType<{ className?: string }> }> = [
  { value: 'instagram', label: 'Instagram', icon: Instagram },
  { value: 'facebook', label: 'Facebook', icon: Facebook },
  { value: 'tiktok', label: 'TikTok', icon: Tiktok },
  { value: 'youtube', label: 'YouTube', icon: Youtube },
  { value: 'linkedin', label: 'LinkedIn', icon: Linkedin },
];

export default function AdminDetalhesPage() {
  const navigate = useNavigate();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const config = useAppConfig();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);

  const [loading, setLoading] = useState(!config.loaded);
  const [saving, setSaving] = useState(false);

  const [sobre, setSobre] = useState(config.sobre ?? '');
  const [comodidades, setComodidades] = useState<Comodidades>(config.comodidades ?? {});
  const [formasPagamento, setFormasPagamento] = useState<FormasPagamento>(config.formasPagamento ?? {});
  const [redes, setRedes] = useState<RedeSocial[]>(config.redesSociais ?? []);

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
    setSobre(config.sobre ?? '');
    setComodidades(config.comodidades ?? {});
    setFormasPagamento(config.formasPagamento ?? {});
    setRedes(config.redesSociais ?? []);
    setLoading(false);
  });
  useEffect(() => preencherDaConfig(), [config.loaded, preencherDaConfig]);

  const toggleComodidade = (k: keyof Comodidades) =>
    setComodidades((c) => {
      const next = { ...c, [k]: !c[k] };
      // Ao desativar o estacionamento, zera a flag de pago.
      if (k === 'estacionamento' && !next.estacionamento) next.estacionamento_pago = false;
      return next;
    });
  const setEstacionamentoPago = (pago: boolean) => setComodidades((c) => ({ ...c, estacionamento_pago: pago }));
  const togglePagamento = (k: keyof FormasPagamento) => setFormasPagamento((c) => ({ ...c, [k]: !c[k] }));

  const addRede = () => setRedes((r) => [...r, { rede: 'instagram', handle: '' }]);
  const updateRede = (i: number, patch: Partial<RedeSocial>) =>
    setRedes((r) => r.map((item, idx) => (idx === i ? { ...item, ...patch } : item)));
  const removeRede = (i: number) => setRedes((r) => r.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    if (!clinicaAtivaId) {
      toast.error(t('servicos.noActiveClinic'));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        sobre: sobre.trim() || null,
        comodidades,
        formas_pagamento: formasPagamento,
        redes_sociais: redes
          .map((r) => ({ rede: r.rede, handle: r.handle.trim().replace(/^@/, '') }))
          .filter((r) => r.handle),
      };

      if (config.id == null) {
        await configuracoesRepo.criar({
          clinica_id: clinicaAtivaId,
          nome_comercial: config.nomeComercial || 'Clínica',
          ...payload,
        });
      } else {
        await configuracoesRepo.atualizar(config.id, payload);
      }
      await config.loadConfig(clinicaAtivaId);
      toast.success(t('detalhesClinica.saved'));
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading variant="formulario" linhas={4} />;

  const novaRede = t('detalhesClinica.addSocial');

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back="/admin/configuracoes" title={t('configuracoes.scDetails')} subtitle={t('detalhesClinica.subtitle')} />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={t('detalhesClinica.eyebrowAbout')} titulo={t('detalhesClinica.about')}>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            <Textarea
              value={sobre}
              onChange={(e) => setSobre(e.target.value)}
              rows={4}
              placeholder={t('detalhesClinica.aboutPlaceholder')}
              aria-label={t('detalhesClinica.about')}
            />
          </div>
        </SecaoForm>

        <SecaoForm eyebrow={t('detalhesClinica.eyebrowAmenities')} titulo={t('detalhesClinica.amenities')} apoio={t('detalhesClinica.amenitiesHint')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {COMODIDADES.map(({ key, labelKey, icon: Icon }) => (
              <li key={key}>
                <LinhaInterruptor
                  icone={<Icon />}
                  titulo={t(labelKey)}
                  ligado={!!comodidades[key]}
                  onToggle={() => toggleComodidade(key)}
                />
                {/* Sub-opção: estacionamento gratuito ou pago */}
                {key === 'estacionamento' && comodidades.estacionamento && (
                  <GrupoDeslizante valor={!!comodidades.estacionamento_pago} className="flex gap-2 px-4 pb-4 pl-16">
                    <Chip ativo={!comodidades.estacionamento_pago} onClick={() => setEstacionamentoPago(false)}>
                      {t('detalhesClinica.free')}
                    </Chip>
                    <Chip ativo={!!comodidades.estacionamento_pago} onClick={() => setEstacionamentoPago(true)}>
                      {t('detalhesClinica.paid')}
                    </Chip>
                  </GrupoDeslizante>
                )}
              </li>
            ))}
          </ul>
        </SecaoForm>

        <SecaoForm eyebrow={t('detalhesClinica.eyebrowPayment')} titulo={t('detalhesClinica.paymentMethods')} apoio={t('detalhesClinica.paymentHint')}>
          <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
            {PAGAMENTOS.map(({ key, labelKey, icon: Icon }) => (
              <li key={key}>
                <LinhaInterruptor
                  icone={<Icon />}
                  titulo={t(labelKey)}
                  ligado={!!formasPagamento[key]}
                  onToggle={() => togglePagamento(key)}
                />
              </li>
            ))}
          </ul>
        </SecaoForm>

        <SecaoForm
          eyebrow={t('detalhesClinica.eyebrowSocial')}
          titulo={t('detalhesClinica.social')}
          acao={
            <>
              <Button size="sm" leftIcon={<Adicionar />} onClick={addRede} className="sm:hidden" aria-label={novaRede}>
                <span className="sr-only">{novaRede}</span>
              </Button>
              <Button size="sm" leftIcon={<Adicionar />} onClick={addRede} className="hidden sm:inline-flex">
                {novaRede}
              </Button>
            </>
          }
        >
          {redes.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('detalhesClinica.noSocial')}</p>
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {redes.map((r, i) => {
                const Icone = REDES_OPCOES.find((o) => o.value === r.rede)?.icon ?? AtSign;
                return (
                  <li key={i} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary">
                      <Icone className="h-5 w-5" />
                    </span>
                    <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[10rem_1fr]">
                      <select
                        value={r.rede}
                        onChange={(e) => updateRede(i, { rede: e.target.value })}
                        className="input-field !py-2"
                        aria-label={t('detalhesClinica.network')}
                      >
                        {REDES_OPCOES.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <Input
                        value={r.handle}
                        onChange={(e) => updateRede(i, { handle: e.target.value })}
                        placeholder={t('detalhesClinica.handlePlaceholder')}
                        leftIcon={<AtSign className="h-4 w-4" />}
                        aria-label={t('detalhesClinica.handle')}
                        className="!py-2"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRede(i)}
                      className="icon-btn text-status-error hover:text-status-error"
                      aria-label={t('comum.remover')}
                      title={t('comum.remover')}
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </SecaoForm>

        {/* Atalhos para dados configurados em outras telas */}
        <SecaoForm eyebrow={t('detalhesClinica.eyebrowOther')} titulo={t('detalhesClinica.alsoShownTitle')}>
          <MenuList>
            <MenuItem
              icone={<Relogio />}
              titulo={t('detalhesClinica.serviceHours')}
              descricao={t('detalhesClinica.serviceHoursDesc')}
              onClick={() => navigate('/admin/horarios', { state: { voltar: '/admin/configuracoes/detalhes' } })}
            />
            <MenuItem
              icone={<Localizacao />}
              titulo={t('detalhesClinica.addressContact')}
              descricao={t('detalhesClinica.addressContactDesc')}
              onClick={() => navigate('/admin/configuracoes/dados', { state: { voltar: '/admin/configuracoes/detalhes', foco: 'endereco' } })}
            />
          </MenuList>
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => navigate('/admin/configuracoes')} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}

function Chip({ ativo, onClick, children }: { ativo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        'press h-9 rounded-full border px-4 text-sm font-semibold transition-colors',
        ativo ? 'border-primary bg-primary text-white' : 'border-divider bg-bg-card text-ink hover:border-primary/40',
      )}
    >
      <span className="relative">{children}</span>
    </button>
  );
}
