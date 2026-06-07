import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  HelpCircle,
  Mail,
  MessageCircle,
  Wallet,
  X,
  Stethoscope,
} from 'lucide-react';
import { useAppConfig } from '@/stores/appConfig';
import { useClinicSelection } from '@/stores/clinicSelection';
import { professionalsRepo } from '@/repositories/professionals';
import { BackButton } from '@/components/common/BackButton';
import { useT } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';
const COLOR_SOFT_GREEN = '#6E8F7B';

interface FAQ {
  p: string;
  r: string;
}

export default function AjudaSuportePage() {
  const t = useT();
  const {
    endereco,
    whatsapp,
    emailContato: emailGlobal,
    formasPagamento,
    clinicaId: configClinicaId,
  } = useAppConfig();
  const selectedClinicaId = useClinicSelection((s) => s.id);
  // Pelo Perfil pode não haver clínica "selecionada"; cai pro id da config carregada.
  const clinicaId = selectedClinicaId ?? configClinicaId;

  const [horarios, setHorarios] = useState(t('cli.help.loadingHours'));
  const emailContato = emailGlobal ?? 'suporte@clinicapremium.com';
  // Guarda só o título da categoria aberta; as perguntas são lidas "ao vivo"
  // de `categorias` no render, pra refletir horários/pagamentos que chegam
  // do banco depois do clique (evita snapshot defasado "Carregando...").
  const [activeTitle, setActiveTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicaId) {
      setHorarios(t('cli.help.noHours'));
      return;
    }
    setHorarios(t('cli.help.loadingHours'));
    professionalsRepo
      .getClinicHours(clinicaId)
      .then((map) => {
        const lines: string[] = [];
        for (let idx = 0; idx < 7; idx++) {
          const h = map[idx];
          if (!h) continue;
          const dia = t(`day.short.${idx}`);
          if (h.fechado) {
            lines.push(`${dia}: ${t('cli.help.closed')}`);
          } else {
            const ini = (h.hora_inicio as string)?.slice(0, 5) ?? '';
            const fim = (h.hora_fim as string)?.slice(0, 5) ?? '';
            lines.push(`${dia}: ${ini} ${t('apd.to')} ${fim}`);
          }
        }
        setHorarios(lines.length > 0 ? lines.join('\n') : t('cli.help.noHours'));
      })
      .catch(() => setHorarios(t('cli.help.noHours')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  // Resposta de formas de pagamento montada a partir das ativas nas configurações.
  const pagamentoLabels: Record<string, string> = {
    pix: t('cli.help.payPix'),
    debito: t('cli.help.payDebit'),
    credito: t('cli.help.payCredit'),
    dinheiro: t('cli.help.payCash'),
  };
  const pagamentosAtivos = (Object.keys(pagamentoLabels) as Array<keyof typeof pagamentoLabels>)
    .filter((k) => formasPagamento?.[k as keyof typeof formasPagamento])
    .map((k) => pagamentoLabels[k]);
  const respostaPagamento = (() => {
    if (pagamentosAtivos.length === 0) {
      return t('cli.help.payContact');
    }
    const lista =
      pagamentosAtivos.length === 1
        ? pagamentosAtivos[0]
        : `${pagamentosAtivos.slice(0, -1).join(', ')}${t('cli.help.payAnd')}${pagamentosAtivos[pagamentosAtivos.length - 1]}`;
    const frase = `${t('cli.help.payAcceptPrefix')}${lista}${t('cli.help.payAcceptSuffix')}`;
    return frase.charAt(0).toUpperCase() + frase.slice(1);
  })();

  const abrirWhatsApp = () => {
    const phone = (whatsapp ?? '').replace(/\D/g, '');
    if (!phone) return;
    const message = t('cli.help.waMsg');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  const abrirEmail = () => {
    window.location.href = `mailto:${emailContato}?subject=${encodeURIComponent(t('cli.help.emailSubject'))}`;
  };

  const categorias: { title: string; icon: React.ReactNode; questions: FAQ[] }[] = [
    {
      title: t('cli.help.cat.faq'),
      icon: <HelpCircle className="h-7 w-7" />,
      questions: [
        { p: t('cli.help.q.howApp'), r: t('cli.help.a.howApp') },
        { p: t('cli.help.q.where'), r: `${t('cli.help.a.wherePrefix')}${endereco ?? t('cli.help.awaitingConfig')}.` },
        { p: t('cli.help.q.hours'), r: horarios },
      ],
    },
    {
      title: t('cli.help.cat.payments'),
      icon: <Wallet className="h-7 w-7" />,
      questions: [
        { p: t('cli.help.q.payMethods'), r: respostaPagamento },
        { p: t('cli.help.q.installments'), r: t('cli.help.a.installments') },
        { p: t('cli.help.q.safe'), r: t('cli.help.a.safe') },
      ],
    },
    {
      title: t('cli.help.cat.procedures'),
      icon: <Stethoscope className="h-7 w-7" />,
      questions: [
        { p: t('cli.help.q.chooseService'), r: t('cli.help.a.chooseService') },
        { p: t('cli.help.q.needAssessment'), r: t('cli.help.a.needAssessment') },
        { p: t('cli.help.q.contraindications'), r: t('cli.help.a.contraindications') },
      ],
    },
    {
      title: t('cli.help.cat.appointments'),
      icon: <CalendarDays className="h-7 w-7" />,
      questions: [
        { p: t('cli.help.q.cancel'), r: t('cli.help.a.cancel') },
        { p: t('cli.help.q.reschedule'), r: t('cli.help.a.reschedule') },
        { p: t('cli.help.q.late'), r: t('cli.help.a.late') },
      ],
    },
  ];

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl pb-10">
        <header className="px-6 pt-6">
          <div className="relative flex items-center">
            <BackButton />
            <h1
              className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.help.title')}
            </h1>
          </div>
          <div
            className="mt-4 border-t"
            style={{ borderColor: `${COLOR_ACCENT}33` }}
          />
        </header>

        {/* Category grid */}
        <div className="px-6 py-8">
          <div className="grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-4">
            {categorias.map((c) => (
              <button
                key={c.title}
                onClick={() => setActiveTitle(c.title)}
                className="flex flex-col items-center justify-center rounded-[16px] p-5 transition hover:shadow-elev"
                style={{
                  backgroundColor: '#FAF9F6',
                  border: `1px solid ${COLOR_PRIMARY}0D`,
                  aspectRatio: '1.4 / 1',
                }}
              >
                <div style={{ color: COLOR_PRIMARY }}>{c.icon}</div>
                <span
                  className="mt-2 text-center font-display text-xs font-bold leading-tight"
                  style={{ color: COLOR_PRIMARY }}
                >
                  {c.title}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Contact channels */}
        <div className="px-6">
          <h2
            className="font-display text-lg font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('cli.help.channels')}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <ContactItem
              icon={<MessageCircle className="h-5 w-5" />}
              title={t('cli.help.waTitle')}
              subtitle={t('cli.help.waSubtitle')}
              onClick={abrirWhatsApp}
            />
            <ContactItem
              icon={<Mail className="h-5 w-5" />}
              title={t('cli.help.emailTitle')}
              subtitle={t('cli.help.emailSubtitle')}
              onClick={abrirEmail}
            />
          </div>
        </div>

        <p
          className="mt-12 text-center text-xs"
          style={{ color: `${COLOR_SOFT_GREEN}99` }}
        >
          {t('cli.help.version')} 2.4.0 - Aesthetic Clinic Premium
        </p>
      </div>

      {activeTitle && (() => {
        const cat = categorias.find((c) => c.title === activeTitle);
        if (!cat) return null;
        return (
          <FAQSheet
            title={cat.title}
            questions={cat.questions}
            onClose={() => setActiveTitle(null)}
          />
        );
      })()}
    </div>
  );
}

function ContactItem({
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
      className="flex w-full items-center gap-4 rounded-[16px] bg-white p-4 text-left transition hover:shadow-elev"
      style={{ border: `1px solid ${COLOR_PRIMARY}0D` }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: '#E9F0EC', color: COLOR_PRIMARY }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="font-display text-sm font-bold"
          style={{ color: COLOR_PRIMARY }}
        >
          {title}
        </p>
        <p className="text-xs" style={{ color: COLOR_SOFT_GREEN }}>
          {subtitle}
        </p>
      </div>
      <ChevronRight className="h-5 w-5" style={{ color: COLOR_ACCENT }} />
    </button>
  );
}

function FAQSheet({
  title,
  questions,
  onClose,
}: {
  title: string;
  questions: FAQ[];
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 md:items-center"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[80vh] w-full max-w-2xl flex-col rounded-t-[32px] md:rounded-[28px]"
        style={{ backgroundColor: COLOR_BG }}
      >
        <div className="p-6 pb-4">
          <div
            className="mx-auto h-1 w-10 rounded-full"
            style={{ backgroundColor: `${COLOR_PRIMARY}33` }}
          />
          <div className="mt-4 flex items-center justify-between">
            <h3
              className="font-display text-2xl font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              {title}
            </h3>
            <button onClick={onClose}>
              <X className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
            </button>
          </div>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 pb-8">
          {questions.map((q, i) => (
            <div
              key={i}
              className="rounded-[16px] bg-white p-4"
              style={{ border: `1px solid ${COLOR_PRIMARY}0D` }}
            >
              <p
                className="font-display text-sm font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                {q.p}
              </p>
              <p
                className="mt-2 whitespace-pre-line text-[13px] leading-relaxed"
                style={{ color: COLOR_SOFT_GREEN }}
              >
                {q.r}
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
