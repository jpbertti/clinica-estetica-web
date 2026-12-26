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
import { capitalizar, moeda } from '@/utils/format';
import { faltasRepo } from '@/repositories/faltas';
import { caminhoCancelamento, type CaminhoCancelamento, type PreviaCancelamento } from '@/features/faltas/cliente';
import { AvisoDevolucao, ResumoTaxaCancelamento } from '@/features/faltas/AvisosReserva';
import { Spinner as UiSpinner } from '@/components/ui/Spinner';
import { COLOR_ACCENT, COLOR_PRIMARY, COLOR_WHITE } from '@/theme/tokens';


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
  // Política de faltas (13.2): o que o cancelamento faz agora (prazo e taxa).
  const [previa, setPrevia] = useState<PreviaCancelamento | null>(null);

  useEffect(() => {
    if (!token) {
      setEstado({ fase: 'erro', msg: t('lembreteAcao.invalidLink') });
      return;
    }
    let cancel = false;
    remindersRepo
      .getByToken(token)
      .then((appt) => {
        if (cancel) return;
        if (!appt) {
          setEstado({ fase: 'erro', msg: t('lembreteAcao.notFound') });
          return;
        }
        setEstado({ fase: 'pronto', appt });
        // Sem a prévia, o cancelamento segue como antes e o banco decide.
        faltasRepo
          .previaCancelamentoToken(token)
          .then((p) => !cancel && setPrevia(p))
          .catch(() => !cancel && setPrevia(null));
      })
      .catch(() => {
        if (!cancel) setEstado({ fase: 'erro', msg: t('lembreteAcao.loadError') });
      });
    return () => {
      cancel = true;
    };
  }, [token, t]);

  async function agir(acao: AcaoLembrete) {
    if (!token || estado.fase !== 'pronto') return;
    setEnviando(acao);
    try {
      const res = await remindersRepo.acaoByToken(token, acao);
      if (res.ok) {
        setEstado({ fase: 'feito', appt: estado.appt, acao });
      } else {
        // O cancelamento fora do prazo devolve o texto do banco (ex.: prazo passou).
        const textoDoBanco = typeof res.erro === 'string' && res.erro.includes(' ') ? res.erro : null;
        const msg =
          res.erro === 'status_invalido'
            ? t('lembreteAcao.cannotChange')
            : (textoDoBanco ?? t('lembreteAcao.tryAgain'));
        setEstado({ fase: 'erro', msg });
      }
    } catch {
      setEstado({ fase: 'erro', msg: t('lembreteAcao.tryAgain') });
    } finally {
      setEnviando(null);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-4 py-8">
      <div className="w-full max-w-md overflow-hidden rounded-3xl bg-bg-card shadow-elev">
        {/* Cabeçalho */}
        <div
          className="surface-dark px-6 py-5 text-center"
        >
          <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-white">
            <CalendarDays className="h-6 w-6" />
          </span>
          <h1 className="font-display text-xl font-bold text-white">
            {estado.fase === 'pronto' || estado.fase === 'feito'
              ? estado.appt.clinicaNome
              : t('lembreteAcao.yourAppt')}
          </h1>
        </div>

        <div className="p-6">
          {estado.fase === 'carregando' && <Carregando />}
          {estado.fase === 'erro' && <Erro msg={estado.msg} />}
          {estado.fase === 'pronto' && (
            <Pronto appt={estado.appt} enviando={enviando} onAgir={agir} previa={previa} />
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
      data: capitalizar(d.toLocaleDateString(lang, { weekday: 'long', day: '2-digit', month: 'long' })),
      hora: d.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' }),
    };
  }, [appt.dataHora, lang]);

  return (
    <div className="mb-6 space-y-3 rounded-2xl bg-bg p-4">
      <Linha Icon={Sparkles} texto={appt.servicoNome ?? t('comum.atendimento')} />
      {appt.profissionalNome && <Linha Icon={UserRound} texto={appt.profissionalNome} />}
      <Linha Icon={CalendarDays} texto={data} />
      <Linha Icon={Clock} texto={`${hora}`} />
    </div>
  );
}

function Linha({ Icon, texto }: { Icon: typeof Clock; texto: string }) {
  return (
    <div className="flex items-center gap-3">
      <Icon className="h-4 w-4 shrink-0 text-accent-bright" />
      <span className="text-sm font-medium text-ink">{texto}</span>
    </div>
  );
}

function Pronto({
  appt,
  enviando,
  onAgir,
  previa,
}: {
  appt: AgendamentoPublico;
  enviando: AcaoLembrete | null;
  onAgir: (a: AcaoLembrete) => void;
  previa: PreviaCancelamento | null;
}) {
  const t = useT();
  const jaConfirmado = appt.status === 'confirmado';
  const whatsappLink = waLink(appt.clinicaWhatsapp);
  const caminho: CaminhoCancelamento = caminhoCancelamento(previa);
  // Com taxa, o primeiro toque mostra o valor; o segundo cancela.
  const [conferindoTaxa, setConferindoTaxa] = useState(false);
  const cancelando = enviando === 'cancelar' || enviando === 'cancelar_com_taxa';

  return (
    <>
      <p className="mb-4 text-center text-sm text-ink-muted">
        {jaConfirmado
          ? t('lembreteAcao.alreadyConfirmed')
          : t('lembreteAcao.confirmPrompt')}
      </p>
      <Detalhes appt={appt} />

      <div className="space-y-2">
        <button type="button"
          onClick={() => onAgir('confirmar')}
          disabled={!!enviando}
          className="flex w-full items-center justify-center gap-2 rounded-xl h-12 text-base font-semibold text-white shadow-card transition-opacity hover:opacity-90 disabled:opacity-60 bg-primary"
        >
          {enviando === 'confirmar' ? <Spinner /> : <Check className="h-4 w-4" />}
          {jaConfirmado ? t('lembreteAcao.keepConfirmed') : t('lembreteAcao.confirmAppt')}
        </button>

        {whatsappLink && (
          <a
            href={whatsappLink}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-2 rounded-xl border py-3 text-sm font-bold transition-colors hover:bg-bg border-primary text-primary"
          >
            <MessageCircle className="h-4 w-4" />
            {t('lembreteAcao.talkAgent')}
          </a>
        )}

        {caminho === 'falar_com_clinica' ? (
          <p className="pt-2 text-center text-sm text-ink-muted">{t('faltas.cliente.prazoPassou')}</p>
        ) : (
          <>
            {caminho === 'normal' && previa && previa.devolver > 0 && <AvisoDevolucao valor={previa.devolver} />}
            {caminho === 'com_taxa' && previa && conferindoTaxa && <ResumoTaxaCancelamento previa={previa} />}
            <button type="button"
              onClick={() => {
                if (caminho !== 'com_taxa') return onAgir('cancelar');
                if (!conferindoTaxa) return setConferindoTaxa(true);
                onAgir('cancelar_com_taxa');
              }}
              disabled={!!enviando}
              className="flex w-full items-center justify-center gap-2 rounded-xl h-12 text-base font-semibold transition-colors hover:bg-accent/10 disabled:opacity-60 text-accent"
            >
              {cancelando ? <Spinner accent /> : <XCircle className="h-4 w-4" />}
              {caminho === 'com_taxa' && previa
                ? conferindoTaxa
                  ? t('faltas.cliente.confirmarCancelamentoTaxa')
                  : t('faltas.cliente.cancelarComTaxa', { valor: moeda(previa.taxa) })
                : t('lembreteAcao.cancelAppt')}
            </button>
          </>
        )}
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
          <CheckCircle2 className="h-9 w-9 text-primary" />
        ) : (
          <XCircle className="h-9 w-9 text-accent-bright" />
        )}
      </span>
      <h2 className="font-display text-lg font-bold text-primary">
        {confirmou ? t('lembreteAcao.doneConfirmedTitle') : t('lembreteAcao.doneCanceledTitle')}
      </h2>
      <p className="mt-1 text-sm text-ink-muted">
        {confirmou
          ? t('lembreteAcao.doneConfirmedMsg')
          : t('lembreteAcao.doneCanceledMsg')}
      </p>
      {!confirmou && whatsappLink && (
        <a
          href={whatsappLink}
          target="_blank"
          rel="noreferrer"
          className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-3 text-sm font-bold transition-colors hover:bg-bg border-primary text-primary"
        >
          <MessageCircle className="h-4 w-4" />
          {t('lembreteAcao.rescheduleClinic')}
        </a>
      )}
    </div>
  );
}

function Carregando() {
  return (
    <div className="flex justify-center py-10">
      <UiSpinner className="text-primary" size="lg" />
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
    <UiSpinner size="sm" style={{ color: accent ? COLOR_ACCENT : COLOR_WHITE }} />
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
