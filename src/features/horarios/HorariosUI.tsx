import { useEffect, useState, type ReactNode } from 'react';
import toast from 'react-hot-toast';
import { Lock, Trash2 } from 'lucide-react';
import { Toggle } from '@/components/ui/Toggle';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/dialogs/Modal';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { useI18n, useT } from '@/i18n';
import { DIA_KEYS, hojeIso, toMin, trimSec, type LinhaDia } from './horarioUtils';
import { humanizeError } from '@/lib/errors';
import { dataBR } from '@/utils/format';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const VazioAgenda = iconeSistema('vazio-agenda');

/**
 * Peças comuns das telas de horário (clínica, expediente, almoço e a agenda do profissional):
 * a semana em cartão único, a lista de bloqueios e o modal de novo bloqueio.
 */

/** Semana começando na segunda, como se lê no Brasil. */
const ORDEM_SEMANA = [1, 2, 3, 4, 5, 6, 0];

/** Cabeçalho de seção (sobretítulo + título) com ação opcional à direita. */
export function SecaoHorario({
  eyebrow,
  titulo,
  acao,
  children,
}: {
  eyebrow: string;
  titulo: string;
  acao?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{eyebrow}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{titulo}</h2>
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** Os 7 dias num cartão: nome e situação à esquerda, interruptor à direita, horários quando ligado. */
export function SemanaHorarios({
  linhas,
  rotuloLigado,
  rotuloDesligado,
  onChange,
}: {
  linhas: LinhaDia[];
  rotuloLigado: string;
  rotuloDesligado: string;
  onChange: (diaSemana: number, patch: Partial<Pick<LinhaDia, 'inicio' | 'fim' | 'ligado'>>) => void;
}) {
  const t = useT();
  const porDia = new Map(linhas.map((l) => [l.diaSemana, l]));
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {ORDEM_SEMANA.map((d) => {
        const l = porDia.get(d);
        if (!l) return null;
        const ligado = l.ligado && !l.travado;
        const dia = t(DIA_KEYS[d]);
        return (
          <li key={d} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4">
            <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
              <p className="font-display text-lg font-bold text-primary">{dia}</p>
              <p className="text-sm text-ink-muted">{l.travado ?? (ligado ? rotuloLigado : rotuloDesligado)}</p>
            </div>
            <Toggle
              checked={ligado}
              disabled={!!l.travado}
              onChange={(v) => onChange(d, { ligado: v })}
              label={dia}
              className="ml-auto sm:order-last"
            />
            {ligado && (
              <div className="flex w-full items-center gap-2 sm:w-auto sm:flex-1">
                <input
                  type="time"
                  value={l.inicio}
                  onChange={(e) => onChange(d, { inicio: e.target.value })}
                  className="input-field min-w-0 flex-1 !py-2 sm:w-32 sm:flex-none"
                  aria-label={`${dia} · ${t('profissional.config.start')}`}
                />
                <span className="text-sm text-ink-muted">{t('comum.to')}</span>
                <input
                  type="time"
                  value={l.fim}
                  onChange={(e) => onChange(d, { fim: e.target.value })}
                  className="input-field min-w-0 flex-1 !py-2 sm:w-32 sm:flex-none"
                  aria-label={`${dia} · ${t('profissional.config.end')}`}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface BloqueioRow {
  id: string;
  data: string;
  dia_todo: boolean;
  hora_inicio?: string | null;
  hora_fim?: string | null;
  motivo?: string | null;
}

/** Lista de bloqueios: data em bloco à esquerda, dia da semana em Playfair, horário e motivo em cinza. */
export function ListaBloqueios({
  bloqueios,
  onRemover,
  vazio,
  vazioDesc,
}: {
  bloqueios: BloqueioRow[];
  onRemover: (id: string) => void;
  vazio: string;
  vazioDesc?: string;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (bloqueios.length === 0) return <EmptyState icon={<VazioAgenda />} title={vazio} description={vazioDesc} />;
  return (
    <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
      {bloqueios.map((b) => {
        const d = new Date(`${b.data}T12:00:00`);
        const sem = d.toLocaleDateString(lang, { weekday: 'long' });
        const semana = sem.charAt(0).toUpperCase() + sem.slice(1);
        const mes = d.toLocaleDateString(lang, { month: 'short' }).replace('.', '');
        const quando = b.dia_todo ? t('profissional.config.allDay') : `${trimSec(b.hora_inicio)} ${t('comum.to')} ${trimSec(b.hora_fim)}`;
        return (
          <li key={b.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-soft-green text-primary">
              <span className="font-display text-xl font-bold leading-none">{d.getDate()}</span>
              <span className="mt-0.5 text-xs">{mes}</span>
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-display text-lg font-bold text-primary">{semana}</p>
              <p className="text-sm text-ink-muted">{quando}</p>
              {b.motivo && <p className="break-words text-sm text-ink-muted">{b.motivo}</p>}
            </div>
            <button
              type="button"
              onClick={() => onRemover(b.id)}
              className="icon-btn text-status-error hover:text-status-error"
              aria-label={`${t('comum.remover')} ${dataBR(b.data)}`}
              title={t('comum.remover')}
            >
              <Trash2 className="h-5 w-5" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Botão "Novo bloqueio": só o "+" no celular. */
export function BotaoNovoBloqueio({ onClick }: { onClick: () => void }) {
  const t = useT();
  const label = t('profissional.config.newBlock');
  return (
    <>
      <Button size="sm" leftIcon={<Adicionar />} onClick={onClick} className="sm:hidden" aria-label={label}>
        <span className="sr-only">{label}</span>
      </Button>
      <Button size="sm" leftIcon={<Adicionar />} onClick={onClick} className="hidden sm:inline-flex">
        {label}
      </Button>
    </>
  );
}

export interface NovoBloqueio {
  data: string;
  diaTodo: boolean;
  horaInicio: string;
  horaFim: string;
  motivo: string;
}

/** Modal de novo bloqueio. Valida data e horário; quem chama grava e fecha. */
export function NovoBloqueioModal({
  open,
  titulo,
  motivoPlaceholder,
  onClose,
  onSalvar,
}: {
  open: boolean;
  titulo: string;
  motivoPlaceholder: string;
  onClose: () => void;
  onSalvar: (b: NovoBloqueio) => Promise<void>;
}) {
  const t = useT();
  const [data, setData] = useState(hojeIso());
  const [diaTodo, setDiaTodo] = useState(true);
  const [horaInicio, setHoraInicio] = useState('08:00');
  const [horaFim, setHoraFim] = useState('18:00');
  const [motivo, setMotivo] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setData(hojeIso());
    setDiaTodo(true);
    setHoraInicio('08:00');
    setHoraFim('18:00');
    setMotivo('');
    setSaving(false);
  }, [open]);

  const salvar = async () => {
    if (!data) {
      toast.error(t('profissional.config.chooseDate'));
      return;
    }
    if (!diaTodo) {
      if (!horaInicio || !horaFim) {
        toast.error(t('profissional.config.chooseTimes'));
        return;
      }
      if (toMin(horaFim) <= toMin(horaInicio)) {
        toast.error(t('profissional.config.endAfterStart'));
        return;
      }
    }
    setSaving(true);
    try {
      await onSalvar({ data, diaTodo, horaInicio, horaFim, motivo: motivo.trim() });
    } catch (e) {
      toast.error(humanizeError(e, t('profissional.config.createBlockError')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titulo}
      icon={<Lock className="h-5 w-5" />}
      size="md"
      disableBackdropClose
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="cancel" onClick={onClose} disabled={saving}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={salvar} loading={saving}>
            {t('comum.salvar')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input type="date" label={t('profissional.config.fieldDate')} value={data} min={hojeIso()} onChange={(e) => setData(e.target.value)} />
        <div className="flex items-center gap-3 rounded-xl border border-divider px-4 py-3">
          <p className="flex-1 font-semibold text-primary">{t('profissional.config.allDayField')}</p>
          <Toggle checked={diaTodo} onChange={setDiaTodo} label={t('profissional.config.allDayField')} />
        </div>
        {!diaTodo && (
          <div className="grid grid-cols-2 gap-3">
            <Input type="time" label={t('profissional.config.start')} value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} />
            <Input type="time" label={t('profissional.config.end')} value={horaFim} onChange={(e) => setHoraFim(e.target.value)} />
          </div>
        )}
        <Input label={t('profissional.config.reason')} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={motivoPlaceholder} />
      </div>
    </Modal>
  );
}
