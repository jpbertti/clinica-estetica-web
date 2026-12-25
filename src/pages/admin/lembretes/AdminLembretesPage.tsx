import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCheck, RotateCcw } from 'lucide-react';
import toast from 'react-hot-toast';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Loading } from '@/components/common/Loading';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { EmptyState } from '@/components/common/EmptyState';
import { remindersRepo, TEMPLATE_PLACEHOLDERS, DEFAULT_TEMPLATE } from '@/repositories/reminders';
import type { LembretesConfigModel, LembreteLogModel, LembreteStatus } from '@/types/models';
import { track } from '@/lib/analytics';
import { cn } from '@/lib/cn';
import { diaMes, horaMin, mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { GrupoDeslizante } from '@/components/ui/PilulaDeslizante';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { PRAZOS_CONFIRMACAO } from '@/features/confirmacao/confirmacao';

const Whatsapp = iconeSistema('whatsapp');
const CalendarioConfirmado = iconeSistema('calendario-confirmado');
const Informacoes = iconeSistema('informacoes');

const EMPTY_LOG: LembreteLogModel[] = [];

const ANTECEDENCIA_OPCOES = [
  { horas: 2, labelKey: 'lembretes.ant2' },
  { horas: 4, labelKey: 'lembretes.ant4' },
  { horas: 12, labelKey: 'lembretes.ant12' },
  { horas: 24, labelKey: 'lembretes.ant1d' },
  { horas: 48, labelKey: 'lembretes.ant2d' },
  { horas: 72, labelKey: 'lembretes.ant3d' },
];

const STATUS: Record<LembreteStatus, { key: string; tone: 'success' | 'warning' | 'error' | 'info' | 'neutral' }> = {
  enviado: { key: 'lembretes.statusSent', tone: 'success' },
  simulado: { key: 'lembretes.statusSimulated', tone: 'info' },
  falha: { key: 'lembretes.statusFailed', tone: 'error' },
  enviando: { key: 'lembretes.statusSending', tone: 'neutral' },
  sem_telefone: { key: 'lembretes.statusNoPhone', tone: 'warning' },
};

export default function AdminLembretesPage() {
  const t = useT();
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const nomeComercial = useAppConfig((s) => s.nomeComercial);
  const logoUrl = useAppConfig((s) => s.logoUrl);

  const [config, setConfig] = useState<LembretesConfigModel | null>(null);
  const [salvo, setSalvo] = useState<LembretesConfigModel | null>(null);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const { data: lembretesData, isLoading: loading } = useQuery({
    queryKey: ['admin', 'lembretes', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: async () => {
      const cId = clinicaAtivaId as string;
      const [cfg, logs] = await Promise.all([
        remindersRepo.getConfig(cId),
        remindersRepo.listLog(cId, 50).catch(() => [] as LembreteLogModel[]),
      ]);
      return { config: cfg, log: logs };
    },
  });
  useEffect(() => {
    if (lembretesData) {
      setConfig(lembretesData.config);
      setSalvo(lembretesData.config);
    }
  }, [lembretesData]);
  const log = lembretesData?.log ?? EMPTY_LOG;

  const preview = useMemo(() => {
    if (!config) return '';
    const sample: Record<string, string> = {
      cliente: 'Maria Silva',
      clinica: nomeComercial || t('lembretes.yourClinicLower'),
      servico: t('lembretes.sampleService'),
      profissional: 'Dra. Ana',
      data: '15/06/2026',
      hora: '14:30',
      link: 'app.suaclinica.com/lembrete/…',
    };
    return config.templateMensagem.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key) => sample[key] ?? `{{${key}}}`);
  }, [config, nomeComercial, t]);

  function patch(p: Partial<LembretesConfigModel>) {
    setConfig((c) => (c ? { ...c, ...p } : c));
  }

  function insertPlaceholder(ph: string) {
    const el = textareaRef.current;
    if (!el || !config) {
      patch({ templateMensagem: (config?.templateMensagem ?? '') + ph });
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = config.templateMensagem.slice(0, start) + ph + config.templateMensagem.slice(end);
    patch({ templateMensagem: next });
    // Reposiciona o cursor logo após o campo inserido.
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + ph.length;
      el.setSelectionRange(pos, pos);
    });
  }

  async function handleSave() {
    if (!config || !clinicaAtivaId) return;
    const text = config.templateMensagem.trim();
    if (!text) {
      toast.error(t('lembretes.emptyMsg'));
      return;
    }
    setSaving(true);
    try {
      const novo = { ...config, templateMensagem: text, clinicaId: clinicaAtivaId };
      await remindersRepo.saveConfig(novo);
      setConfig(novo);
      setSalvo(novo);
      track('lembretes_config_salva', {
        ativo: config.ativo,
        antecedencia_horas: config.antecedenciaHoras,
        confirmacao_ativa: config.confirmacaoAtiva,
        confirmacao_prazo_horas: config.confirmacaoPrazoHoras,
      });
      toast.success(t('lembretes.saved'));
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.saveError')));
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading variant="formulario" linhas={4} />;

  if (!clinicaAtivaId || !config) {
    return <Card className="text-center text-sm text-ink-muted">{t('lembretes.selectClinic')}</Card>;
  }

  const alterado =
    !!salvo &&
    (salvo.ativo !== config.ativo ||
      salvo.antecedenciaHoras !== config.antecedenciaHoras ||
      salvo.templateMensagem !== config.templateMensagem ||
      salvo.confirmacaoAtiva !== config.confirmacaoAtiva ||
      salvo.confirmacaoPrazoHoras !== config.confirmacaoPrazoHoras);
  const temOpcao = ANTECEDENCIA_OPCOES.some((o) => o.horas === config.antecedenciaHoras);

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader title={t('lembretes.title')} subtitle={t('lembretes.subtitle')} />

      <div className="flex flex-col gap-8">
        <div className="flex items-start gap-3 rounded-2xl bg-soft-gold p-4">
          <Informacoes className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
          <p className="text-sm text-ink">
            {t('lembretes.howA')}
            <span className="font-semibold">{'{{link}}'}</span>
            {t('lembretes.howB')}
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr] lg:items-start">
          <div className="flex min-w-0 flex-col gap-8">
            <SecaoForm eyebrow={t('lembretes.eyebrowSend')} titulo={t('lembretes.sendTitle')}>
              <div className="overflow-hidden rounded-2xl bg-bg-card shadow-card">
                <LinhaInterruptor
                  icone={<WhatsAppIcon />}
                  titulo={t('lembretes.activate')}
                  descricao={config.ativo ? t('lembretes.activeOn') : t('lembretes.activateSub')}
                  ligado={config.ativo}
                  onToggle={() => patch({ ativo: !config.ativo })}
                />
                <div className="border-t border-divider p-4">
                  <p className="label">{t('lembretes.leadTime')}</p>
                  <GrupoDeslizante valor={config.antecedenciaHoras} className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('lembretes.leadTime')}>
                    {ANTECEDENCIA_OPCOES.map((opt) => {
                      const ativo = config.antecedenciaHoras === opt.horas;
                      return (
                        <button
                          key={opt.horas}
                          type="button"
                          role="radio"
                          aria-checked={ativo}
                          onClick={() => patch({ antecedenciaHoras: opt.horas })}
                          className={cn(
                            'press h-9 rounded-full border px-4 text-sm font-semibold transition-colors',
                            ativo
                              ? 'border-primary bg-primary text-white'
                              : 'border-divider bg-bg-card text-ink hover:border-primary/40'
                          )}
                        >
                          <span className="relative">{t(opt.labelKey)}</span>
                        </button>
                      );
                    })}
                    {!temOpcao && (
                      <span className="inline-flex h-9 items-center rounded-full border border-primary bg-primary px-4 text-sm font-semibold text-white">
                        {config.antecedenciaHoras} {t('lembretes.hoursBefore')}
                      </span>
                    )}
                  </GrupoDeslizante>
                </div>
                <div className="border-t border-divider">
                  <LinhaInterruptor
                    icone={<CalendarioConfirmado />}
                    titulo={t('lembretes.confirmacaoTitulo')}
                    descricao={config.confirmacaoAtiva ? t('lembretes.confirmacaoOn') : t('lembretes.confirmacaoOff')}
                    ligado={config.confirmacaoAtiva}
                    onToggle={() => patch({ confirmacaoAtiva: !config.confirmacaoAtiva })}
                  />
                </div>
                {config.confirmacaoAtiva && (
                  <div className="border-t border-divider p-4">
                    <p className="label">{t('lembretes.confirmacaoPrazo')}</p>
                    <GrupoDeslizante
                      valor={config.confirmacaoPrazoHoras}
                      className="flex flex-wrap gap-2"
                      role="radiogroup"
                      aria-label={t('lembretes.confirmacaoPrazo')}
                    >
                      {PRAZOS_CONFIRMACAO.map((horas) => {
                        const ativo = config.confirmacaoPrazoHoras === horas;
                        return (
                          <button
                            key={horas}
                            type="button"
                            role="radio"
                            aria-checked={ativo}
                            onClick={() => patch({ confirmacaoPrazoHoras: horas })}
                            className={cn(
                              'press h-9 rounded-full border px-4 text-sm font-semibold transition-colors',
                              ativo
                                ? 'border-primary bg-primary text-white'
                                : 'border-divider bg-bg-card text-ink hover:border-primary/40'
                            )}
                          >
                            <span className="relative num">{t('lembretes.confirmacaoPrazoHoras', { n: horas })}</span>
                          </button>
                        );
                      })}
                      {!PRAZOS_CONFIRMACAO.some((h) => h === config.confirmacaoPrazoHoras) && (
                        <span className="num inline-flex h-9 items-center rounded-full border border-primary bg-primary px-4 text-sm font-semibold text-white">
                          {t('lembretes.confirmacaoPrazoHoras', { n: config.confirmacaoPrazoHoras })}
                        </span>
                      )}
                    </GrupoDeslizante>
                    <p className="mt-3 text-sm text-ink-muted">{t('lembretes.confirmacaoNota')}</p>
                    {!config.ativo && (
                      <p className="mt-2 text-sm font-semibold text-status-warning">{t('lembretes.confirmacaoSemLembrete')}</p>
                    )}
                  </div>
                )}
              </div>
            </SecaoForm>

            <SecaoForm eyebrow={t('lembretes.eyebrowMessage')} titulo={t('lembretes.messageLabel')} apoio={t('lembretes.messageHint')}>
              <div className="flex flex-col gap-3 rounded-2xl bg-bg-card p-4 shadow-card">
                <div className="flex flex-wrap gap-2">
                  {TEMPLATE_PLACEHOLDERS.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => insertPlaceholder(p.key)}
                      title={`${t('lembretes.insertPrefix')}${p.label}`}
                      className="rounded-full bg-soft-gold px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/15"
                    >
                      {p.key}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={textareaRef}
                  value={config.templateMensagem}
                  onChange={(e) => patch({ templateMensagem: e.target.value })}
                  rows={8}
                  className="input-field"
                  aria-label={t('lembretes.messageLabel')}
                  placeholder={t('lembretes.msgPlaceholder')}
                />
                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => patch({ templateMensagem: DEFAULT_TEMPLATE })}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-accent hover:underline"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t('lembretes.restoreDefault')}
                  </button>
                  <span className="text-sm text-ink-muted">
                    {config.templateMensagem.length} {t('lembretes.chars')}
                  </span>
                </div>
              </div>
            </SecaoForm>
          </div>

          <div className="min-w-0 lg:sticky lg:top-20">
            <SecaoForm eyebrow={t('lembretes.eyebrowPreview')} titulo={t('lembretes.previewTitle')}>
              <WhatsAppPreview text={preview} clinicName={nomeComercial || t('lembretes.yourClinic')} logoUrl={logoUrl} />
            </SecaoForm>
          </div>
        </div>

        <SecaoForm eyebrow={t('lembretes.eyebrowHistory')} titulo={t('lembretes.history')}>
          {log.length === 0 ? (
            <EmptyState icon={<Whatsapp />} title={t('lembretes.historyEmpty')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {log.map((l) => (
                <LogRow key={l.id} log={l} />
              ))}
            </ul>
          )}
        </SecaoForm>
      </div>

      <StickyActionBar>
        <Button variant="cancel" onClick={() => salvo && setConfig(salvo)} disabled={saving || !alterado}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={handleSave} loading={saving} disabled={!alterado}>
          {t('comum.salvar')}
        </Button>
      </StickyActionBar>
    </div>
  );
}

/** Conversa do WhatsApp para a prévia do lembrete. */
function WhatsAppPreview({ text, clinicName, logoUrl }: { text: string; clinicName: string; logoUrl?: string | null }) {
  const t = useT();
  return (
    <div className="overflow-hidden rounded-2xl shadow-card">
      <div className="flex items-center gap-3 bg-[#075E54] px-3 py-3 text-white">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20">
          {logoUrl ? (
            <img loading="lazy" decoding="async" src={logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="font-display text-sm font-bold">{clinicName.charAt(0).toUpperCase()}</span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{clinicName}</p>
          <p className="text-xs leading-tight text-white/80">{t('lembretes.online')}</p>
        </div>
        <WhatsAppIcon className="h-5 w-5 text-white/90" />
      </div>

      <div className="min-h-[260px] bg-[#ECE5DD] bg-[radial-gradient(rgba(0,0,0,0.035)_1px,transparent_1px)] [background-size:16px_16px] px-3 py-4">
        <div className="ml-auto max-w-[88%]">
          <div className="relative whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-sm leading-relaxed text-[#111b21] shadow-sm">
            {text || <span className="text-[#111b21]/50">{t('lembretes.previewPlaceholder')}</span>}
            <span className="mt-1 flex items-center justify-end gap-1 text-xs text-[#667781]">
              14:30
              <CheckCheck className="h-3.5 w-3.5 text-[#53bdeb]" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function LogRow({ log }: { log: LembreteLogModel }) {
  const t = useT();
  const st = STATUS[log.status];
  return (
    <li className="flex items-start gap-3 px-4 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft-green text-primary">
        <WhatsAppIcon className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <p className="truncate font-semibold text-primary">
            {log.telefone ? mascaraTelefone(log.telefone) : t('lembretes.noPhone')}
          </p>
          <Badge tone={st?.tone ?? 'neutral'}>{st ? t(st.key) : log.status}</Badge>
        </div>
        <p className="text-sm text-ink-muted">{diaMes(log.criadoEm)} · {horaMin(log.criadoEm)}</p>
        {log.mensagem && <p className="mt-1 line-clamp-2 text-sm text-ink-muted">{log.mensagem}</p>}
        {log.erro && <p className="mt-1 text-sm text-status-error">{log.erro}</p>}
      </div>
    </li>
  );
}

