import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  Clock,
  Info,
  PhoneOff,
  Save,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { useAuth } from '@/stores/auth';
import { useAppConfig } from '@/stores/appConfig';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import {
  remindersRepo,
  TEMPLATE_PLACEHOLDERS,
  DEFAULT_TEMPLATE,
} from '@/repositories/reminders';
import type { LembretesConfigModel, LembreteLogModel, LembreteStatus } from '@/types/models';
import { track } from '@/lib/analytics';
import { cn } from '@/lib/cn';

const EMPTY_LOG: LembreteLogModel[] = [];

const ANTECEDENCIA_OPCOES = [
  { horas: 2, label: '2 horas antes' },
  { horas: 4, label: '4 horas antes' },
  { horas: 12, label: '12 horas antes' },
  { horas: 24, label: '1 dia antes' },
  { horas: 48, label: '2 dias antes' },
  { horas: 72, label: '3 dias antes' },
];

export default function AdminLembretesPage() {
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const nomeComercial = useAppConfig((s) => s.nomeComercial);
  const logoUrl = useAppConfig((s) => s.logoUrl);

  const [config, setConfig] = useState<LembretesConfigModel | null>(null);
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
    if (lembretesData) setConfig(lembretesData.config);
  }, [lembretesData]);
  const log = lembretesData?.log ?? EMPTY_LOG;

  const preview = useMemo(() => {
    if (!config) return '';
    const sample: Record<string, string> = {
      cliente: 'Maria Silva',
      clinica: nomeComercial || 'sua clínica',
      servico: 'Limpeza de Pele',
      profissional: 'Dra. Ana',
      data: '15/06/2026',
      hora: '14:30',
      link: 'app.suaclinica.com/lembrete/…',
    };
    return config.templateMensagem.replace(
      /\{\{\s*(\w+)\s*\}\}/g,
      (_m, key) => sample[key] ?? `{{${key}}}`
    );
  }, [config, nomeComercial]);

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
    // Reposiciona o cursor logo após o placeholder inserido.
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
      toast.error('A mensagem não pode ficar vazia.');
      return;
    }
    setSaving(true);
    try {
      await remindersRepo.saveConfig({ ...config, templateMensagem: text, clinicaId: clinicaAtivaId });
      track('lembretes_config_salva', {
        ativo: config.ativo,
        antecedencia_horas: config.antecedenciaHoras,
      });
      toast.success('Lembretes salvos!');
    } catch (e: any) {
      toast.error(e?.message ?? 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Loading />;

  if (!clinicaAtivaId || !config) {
    return (
      <Card className="text-center text-sm text-ink-muted">
        Selecione uma clínica para configurar os lembretes.
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      {/* Cabeçalho */}
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <WhatsAppIcon className="h-6 w-6" />
        </span>
        <div>
          <h1 className="font-display text-2xl font-bold text-primary">Lembretes WhatsApp</h1>
          <p className="text-sm text-ink-muted">
            Reduza faltas avisando o cliente antes do horário.
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        {/* ===== Coluna esquerda: configuração + histórico ===== */}
        <div className="space-y-6">
          <Card className="space-y-6">
            {/* Liga/desliga */}
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="font-semibold text-primary">Ativar lembretes automáticos</p>
                <p className="text-sm text-ink-muted">
                  Quando desligado, nenhum lembrete é enviado.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={config.ativo}
                onClick={() => patch({ ativo: !config.ativo })}
                className={cn(
                  'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                  config.ativo ? 'bg-primary' : 'bg-divider'
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all',
                    config.ativo ? 'left-[22px]' : 'left-0.5'
                  )}
                />
              </button>
            </div>

            <div className="border-t border-divider" />

            {/* Antecedência */}
            <div>
              <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
                <Clock className="h-4 w-4 text-accent" />
                Antecedência do envio
              </label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {ANTECEDENCIA_OPCOES.map((opt) => (
                  <button
                    key={opt.horas}
                    type="button"
                    onClick={() => patch({ antecedenciaHoras: opt.horas })}
                    className={cn(
                      'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                      config.antecedenciaHoras === opt.horas
                        ? 'border-primary bg-primary-50 text-primary'
                        : 'border-divider text-ink hover:bg-bg'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Mensagem */}
            <div>
              <label className="mb-2 block text-sm font-semibold text-primary">
                Mensagem do lembrete
              </label>
              <div className="mb-2 flex flex-wrap gap-1.5">
                {TEMPLATE_PLACEHOLDERS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => insertPlaceholder(p.key)}
                    title={`Inserir ${p.label}`}
                    className="rounded-full border border-accent/40 bg-accent/5 px-2.5 py-1 text-xs font-medium text-accent hover:bg-accent/10"
                  >
                    {p.key}
                  </button>
                ))}
              </div>
              <textarea
                ref={textareaRef}
                value={config.templateMensagem}
                onChange={(e) => patch({ templateMensagem: e.target.value })}
                rows={7}
                className="w-full rounded-lg border border-divider bg-white px-3 py-2 text-sm text-ink focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                placeholder="Escreva a mensagem do lembrete…"
              />
              <div className="mt-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => patch({ templateMensagem: DEFAULT_TEMPLATE })}
                  className="text-xs font-medium text-accent hover:underline"
                >
                  Restaurar texto padrão
                </button>
                <span className="text-xs text-ink-muted">{config.templateMensagem.length} caracteres</span>
              </div>
            </div>
          </Card>

          {/* Histórico */}
          <div>
            <h2 className="mb-3 font-display text-lg font-bold text-primary">Histórico de envios</h2>
            {log.length === 0 ? (
              <Card className="text-center text-sm text-ink-muted">
                Nenhum lembrete enviado ainda. Assim que houver agendamentos na janela configurada,
                eles aparecem aqui.
              </Card>
            ) : (
              <div className="divide-y divide-divider rounded-2xl bg-bg-card shadow-card">
                {log.map((l) => (
                  <LogRow key={l.id} log={l} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ===== Coluna direita (fixa): como funciona + prévia + salvar ===== */}
        <div className="space-y-4 lg:sticky lg:top-6">
          {/* Como funciona */}
          <div className="flex gap-3 rounded-2xl border border-accent/40 bg-accent/5 p-4">
            <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
            <div className="text-sm text-ink">
              <p className="font-semibold text-primary">Como funciona</p>
              <p className="mt-1 text-ink-muted">
                O envio é automático e roda no servidor — você só liga, escolhe a antecedência e
                escreve a mensagem. O sistema dispara o lembrete pelo número da plataforma e
                registra tudo no histórico. Cada agendamento recebe no máximo um lembrete. Use o{' '}
                <span className="font-semibold text-accent">{'{{link}}'}</span> para o cliente
                confirmar ou cancelar com um toque.
              </p>
            </div>
          </div>

          {/* Pré-visualização — mock de conversa do WhatsApp */}
          <div>
            <p className="mb-2 text-sm font-semibold text-primary">Pré-visualização</p>
            <WhatsAppPreview
              text={preview}
              clinicName={nomeComercial || 'Sua clínica'}
              logoUrl={logoUrl}
            />
          </div>

          <Button
            onClick={handleSave}
            loading={saving}
            leftIcon={<Save className="h-4 w-4" />}
            className="w-full"
          >
            Salvar
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Mock de conversa do WhatsApp para a pré-visualização do lembrete. */
function WhatsAppPreview({
  text,
  clinicName,
  logoUrl,
}: {
  text: string;
  clinicName: string;
  logoUrl?: string | null;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-divider shadow-card">
      {/* Barra de topo do chat */}
      <div className="flex items-center gap-3 bg-[#075E54] px-3 py-2.5 text-white">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20">
          {logoUrl ? (
            <img src={logoUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <span className="font-display text-sm font-bold">
              {clinicName.charAt(0).toUpperCase()}
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight">{clinicName}</p>
          <p className="text-[11px] leading-tight text-white/80">online</p>
        </div>
        <WhatsAppIcon className="h-5 w-5 text-white/90" />
      </div>

      {/* Corpo do chat (papel de parede do WhatsApp) */}
      <div className="min-h-[260px] bg-[#ECE5DD] bg-[radial-gradient(rgba(0,0,0,0.035)_1px,transparent_1px)] [background-size:16px_16px] px-3 py-4">
        <div className="ml-auto max-w-[88%]">
          <div className="relative whitespace-pre-wrap break-words rounded-2xl rounded-tr-sm bg-[#dcf8c6] px-3 py-2 text-sm leading-relaxed text-[#111b21] shadow-sm">
            {text || <span className="text-[#111b21]/50">A mensagem aparecerá aqui…</span>}
            <span className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#667781]">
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
  return (
    <div className="flex items-start gap-3 p-4">
      <StatusBadge status={log.status} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">{log.telefone || 'sem telefone'}</p>
        {log.mensagem && <p className="line-clamp-2 text-xs text-ink-muted">{log.mensagem}</p>}
        {log.erro && <p className="mt-0.5 text-xs text-status-error">{log.erro}</p>}
      </div>
      <span className="shrink-0 text-[11px] text-ink-muted">{formatDateTime(log.criadoEm)}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: LembreteStatus }) {
  const map: Record<LembreteStatus, { label: string; cls: string; Icon: typeof Check }> = {
    enviado: { label: 'Enviado', cls: 'bg-primary/10 text-primary', Icon: Check },
    simulado: { label: 'Simulado', cls: 'bg-accent/10 text-accent', Icon: Info },
    falha: { label: 'Falha', cls: 'bg-status-error-light text-status-error', Icon: XCircle },
    sem_telefone: { label: 'Sem nº', cls: 'bg-amber-100 text-amber-700', Icon: PhoneOff },
  };
  const { label, cls, Icon } = map[status] ?? {
    label: status,
    cls: 'bg-bg text-ink-muted',
    Icon: AlertTriangle,
  };
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold',
        cls
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
    </span>
  );
}

function formatDateTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
    d.getHours()
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
