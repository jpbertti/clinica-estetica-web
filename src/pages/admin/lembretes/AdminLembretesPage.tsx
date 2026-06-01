import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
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

  const [config, setConfig] = useState<LembretesConfigModel | null>(null);
  const [log, setLog] = useState<LembreteLogModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!clinicaAtivaId) {
      setLoading(false);
      return;
    }
    let cancel = false;
    setLoading(true);
    Promise.all([
      remindersRepo.getConfig(clinicaAtivaId),
      remindersRepo.listLog(clinicaAtivaId, 50).catch(() => []),
    ])
      .then(([cfg, logs]) => {
        if (cancel) return;
        setConfig(cfg);
        setLog(logs);
      })
      .catch((e: any) => {
        if (!cancel) toast.error(e?.message ?? 'Erro ao carregar lembretes.');
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [clinicaAtivaId]);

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
    <div className="mx-auto max-w-3xl">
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

      {/* Como funciona */}
      <div className="mb-6 flex gap-3 rounded-2xl border border-accent/40 bg-accent/5 p-4">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-accent" />
        <div className="text-sm text-ink">
          <p className="font-semibold text-primary">Como funciona</p>
          <p className="mt-1 text-ink-muted">
            O envio é automático e roda no servidor — você só liga, escolhe a antecedência e
            escreve a mensagem. O sistema dispara o lembrete pelo número da plataforma e registra
            tudo no histórico abaixo. Cada agendamento recebe no máximo um lembrete. Use o{' '}
            <span className="font-semibold text-accent">{'{{link}}'}</span> para o cliente
            confirmar ou cancelar com um toque, direto pela mensagem.
          </p>
        </div>
      </div>

      {/* Configuração */}
      <Card className="mb-6 space-y-6">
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
            rows={5}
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

        {/* Pré-visualização */}
        <div>
          <p className="mb-2 text-sm font-semibold text-primary">Pré-visualização</p>
          <div className="flex justify-start">
            <div className="max-w-sm whitespace-pre-wrap rounded-2xl rounded-tl-sm bg-[#dcf8c6] px-3 py-2 text-sm text-[#111b21] shadow-sm">
              {preview || <span className="text-ink-muted">A mensagem aparecerá aqui…</span>}
            </div>
          </div>
        </div>

        <div className="flex justify-end border-t border-divider pt-4">
          <Button onClick={handleSave} loading={saving} leftIcon={<Save className="h-4 w-4" />}>
            Salvar
          </Button>
        </div>
      </Card>

      {/* Histórico */}
      <h2 className="mb-3 font-display text-lg font-bold text-primary">Histórico de envios</h2>
      {log.length === 0 ? (
        <Card className="text-center text-sm text-ink-muted">
          Nenhum lembrete enviado ainda. Assim que houver agendamentos na janela configurada, eles
          aparecem aqui.
        </Card>
      ) : (
        <div className="divide-y divide-divider rounded-2xl bg-bg-card shadow-card">
          {log.map((l) => (
            <LogRow key={l.id} log={l} />
          ))}
        </div>
      )}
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
