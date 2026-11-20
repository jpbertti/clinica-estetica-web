import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  MessageCircle,
  Sparkles,
  UserRound,
  XCircle,
} from 'lucide-react';
import { remindersRepo, type AgendamentoPublico, type AcaoLembrete } from '@/repositories/reminders';
import { useT, useI18n } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_ACCENT_INK = '#8A6A3B'; // dourado para texto

type Estado =
  | { fase: 'carregando' }
  | { fase: 'erro'; msg: string }
  | { fase: 'pronto'; appt: AgendamentoPublico }
  | { fase: 'feito'; appt: AgendamentoPublico; acao: AcaoLembrete };

export default function LembreteAcaoPage() {
  const { token } = useParams<{ token: string }>();
  const t = useT();
  const [estado, setEstado] = useState<Estado>({ fase: 'carregando' });
  const [enviando, setEnviando] = useState<AcaoLembrete | null>(null);

  useEffect(() => {
    if (!token) {
      setEstado({ fase: 'erro', msg: t('remind.invalidLink') });
      return;
    }
    let cancel = false;
    remindersRepo
      .getByToken(token)
      .then((appt) => {
        if (cancel) return;
        if (!appt) {
          setEstado({ fase: 'erro', msg: t('remind.notFound') });
          return;
        }
        setEstado({ fase: 'pronto', appt });
      })
      .catch(() => {
        if (!cancel) setEstado({ fase: 'erro', msg: t('remind.loadError') });
      });
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function agir(acao: AcaoLembrete) {
    if (!token || estado.fase !== 'pronto') return;
    setEnviando(acao);
    try {
      const res = await remindersRepo.acaoByToken(token, acao);
      if (res.ok) {
        setEstado({ fase: 'feito', appt: estado.appt, acao });
      } else {
        const msg =
          res.erro === 'status_invalido'
            ? t('remind.cannotChange')
            : t('remind.tryAgain');
        setEstado({ fase: 'erro', msg });
      }
    } catch {
      setEstado({ fase: 'erro', msg: t('remind.tryAgain') });
    } finally {
      setEnviando(null);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-elev">
        {/* Cabeçalho */}
        <div
          className="px-6 py-5 text-center"
          style={{ background: `linear-gradient(135deg, ${COLOR_PRIMARY}, ${COLOR_PRIMARY}E6)` }}
        >
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white">
            <CalendarDays className="h-6 w-6" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">
            {estado.fase === 'pronto' || estado.fase === 'feito'
              ? estado.appt.clinicaNome
              : t('remind.yourAppt')}
          </h1>
        </div>

        <div className="p-6">
          {estado.fase === 'carregando' && <Carregando />}
          {estado.fase === 'erro' && <Erro msg={estado.msg} />}
          {estado.fase === 'pronto' && (
            <Pronto appt={estado.appt} enviando={enviando} onAgir={agir} />
          )}
          {estado.fase === 'feito' && <Feito appt={estado.appt} acao={estado.acao} />}
        </div>
      </div>
    </div>
  );
}

function Detalhes({ appt }: { appt: AgendamentoPublico }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const { data, hora } = useMemo(() => {
    const d = new Date(appt.dataHora);
    return {
      data: d.toLocaleDateString(lang, { weekday: 'long', day: '2-digit', month: 'long' }),
      hora: d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
    };
  }, [appt.dataHora, lang]);

  return (
    <div className="mb-6 space-y-3 rounded-2xl bg-bg p-4">
      <Linha Icon={Sparkles} texto={appt.servicoNome ?? t('common.atendimento')} />
      {appt.profissionalNome && <Linha Icon={UserRound} texto={appt.profissionalNome} />}
      <Linha Icon={CalendarDays} texto={data} />
      <Linha Icon={Clock} texto={`${hora}`} />
    </div>
  );
}

function Linha({ Icon, texto }: { Icon: typeof Clock; texto: string }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="h-4 w-4 shrink-0" style={{ color: COLOR_ACCENT }} />
      <span className="text-sm font-medium capitalize text-ink">{texto}</span>
    </div>
  );
}

function Pronto({
  appt,
  enviando,
  onAgir,
}: {
  appt: AgendamentoPublico;
  enviando: AcaoLembrete | null;
  onAgir: (a: AcaoLembrete) => void;
}) {
  const t = useT();
  const jaConfirmado = appt.status === 'confirmado';
  const whatsappLink = waLink(appt.clinicaWhatsapp);

  return (
    <>
      <p className="mb-4 text-center text-sm text-ink-muted">
        {jaConfirmado
          ? t('remind.alreadyConfirmed')
          : t('remind.confirmPrompt')}
      </p>
      <Detalhes appt={appt} />

      <div className="space-y-2.5">
        <button
          onClick={() => onAgir('confirmar')}
          disabled={!!enviando}
          className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold text-white shadow-card transition-opacity hover:opacity-90 disabled:opacity-60"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          {enviando === 'confirmar' ? <Spinner /> : <Check className="h-4 w-4" />}
          {jaConfirmado ? t('remind.keepConfirmed') : t('remind.confirmAppt')}
        </button>

        {whatsappLink && (
          <a
            href={whatsappLink}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-xl border py-3.5 text-sm font-bold transition-colors hover:bg-bg"
            style={{ borderColor: COLOR_PRIMARY, color: COLOR_PRIMARY }}
          >
            <MessageCircle className="h-4 w-4" />
            {t('remind.talkAgent')}
          </a>
        )}

        <button
          onClick={() => onAgir('cancelar')}
          disabled={!!enviando}
          className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-bold transition-colors hover:bg-accent/10 disabled:opacity-60"
          style={{ color: COLOR_ACCENT_INK }}
        >
          {enviando === 'cancelar' ? <Spinner accent /> : <XCircle className="h-4 w-4" />}
          {t('remind.cancelAppt')}
        </button>
      </div>
    </>
  );
}

function Feito({ appt, acao }: { appt: AgendamentoPublico; acao: AcaoLembrete }) {
  const t = useT();
  const confirmou = acao === 'confirmar';
  const whatsappLink = waLink(appt.clinicaWhatsapp);
  return (
    <div className="py-4 text-center">
      <span
        className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full"
        style={{ backgroundColor: confirmou ? `${COLOR_PRIMARY}15` : `${COLOR_ACCENT}1A` }}
      >
        {confirmou ? (
          <CheckCircle2 className="h-9 w-9" style={{ color: COLOR_PRIMARY }} />
        ) : (
          <XCircle className="h-9 w-9" style={{ color: COLOR_ACCENT }} />
        )}
      </span>
      <h2 className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
        {confirmou ? t('remind.doneConfirmedTitle') : t('remind.doneCanceledTitle')}
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        {confirmou
          ? t('remind.doneConfirmedMsg')
          : t('remind.doneCanceledMsg')}
      </p>
      {!confirmou && whatsappLink && (
        <a
          href={whatsappLink}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold transition-colors hover:bg-bg"
          style={{ borderColor: COLOR_PRIMARY, color: COLOR_PRIMARY }}
        >
          <MessageCircle className="h-4 w-4" />
          {t('remind.rescheduleClinic')}
        </a>
      )}
    </div>
  );
}

function Carregando() {
  return (
    <div className="flex justify-center py-10">
      <div
        className="h-9 w-9 animate-spin rounded-full border-4 border-t-transparent"
        style={{ borderColor: `${COLOR_PRIMARY} transparent ${COLOR_PRIMARY} ${COLOR_PRIMARY}` }}
      />
    </div>
  );
}

function Erro({ msg }: { msg: string }) {
  return (
    <div className="py-6 text-center">
      <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-status-error-light">
        <XCircle className="h-8 w-8 text-status-error" />
      </span>
      <p className="text-sm text-ink">{msg}</p>
    </div>
  );
}

function Spinner({ accent }: { accent?: boolean }) {
  return (
    <span
      className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{ color: accent ? COLOR_ACCENT : '#fff' }}
    />
  );
}

/** Monta o link wa.me a partir de um número (qualquer formato). '' se vazio. */
function waLink(raw: string | null): string {
  if (!raw) return '';
  const d = raw.replace(/\D/g, '');
  if (!d) return '';
  const num = d.length === 10 || d.length === 11 ? `55${d}` : d;
  return `https://wa.me/${num}`;
}
