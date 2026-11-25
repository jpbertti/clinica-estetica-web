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
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { env } from '@/lib/env';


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
      className="-mx-4 -mt-6 min-h-[calc(100dvh-80px)] md:-mx-6 lg:-mx-8 bg-bg"
    >
      <div className="mx-auto w-full max-w-6xl pb-10">
        <div className="gutter pt-6">
          <PageHeader back title={t('cli.help.title')} className="mb-0" />
        </div>

        {/* Category grid */}
        <div className="py-8 px-4 md:px-6 lg:px-8">
          <div className="grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-4">
            {categorias.map((c) => (
              <button type="button"
                key={c.title}
                onClick={() => setActiveTitle(c.title)}
                className="flex flex-col items-center justify-center rounded-[16px] p-5 transition hover:shadow-elev bg-bg-card border border-primary/5" style={{ aspectRatio: '1.4 / 1' }}
              >
                <div className="text-primary">{c.icon}</div>
                <span
                  className="mt-2 text-center font-display text-xs font-bold leading-tight text-primary"
                >
                  {c.title}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Contact channels */}
        <div className="px-4 md:px-6 lg:px-8">
          <h2
            className="font-display text-lg font-bold text-primary"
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
          className="mt-12 text-center text-xs text-ink-muted/60"
        >
          Vellora{env.appVersion ? ` · ${t('cli.help.version')} ${env.appVersion}` : ''}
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
    <button type="button"
      onClick={onClick}
      className="flex w-full items-center gap-4 rounded-[16px] bg-bg-card p-4 text-left transition hover:shadow-elev border border-primary/5"
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-soft-green text-primary"
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p
          className="font-display text-sm font-bold text-primary"
        >
          {title}
        </p>
        <p className="text-xs text-ink-muted">
          {subtitle}
        </p>
      </div>
      <ChevronRight className="h-5 w-5 text-accent-bright" />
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
    <div role="presentation"
      className="modal-overlay"
      onClick={onClose}
    >
      <div role="presentation"
        onClick={(e) => e.stopPropagation()}
        className="modal-panel max-w-2xl bg-bg"
      >
        <div className="p-6 pb-4">
          <div className="flex items-center justify-between">
            <h3
              className="font-display text-2xl font-bold text-primary"
            >
              {title}
            </h3>
            <button type="button" onClick={onClose}>
              <X className="h-5 w-5 text-primary" />
            </button>
          </div>
        </div>
        <div className="space-y-4 overflow-y-auto px-6 pb-8">
          {questions.map((q, i) => (
            <div
              key={i}
              className="rounded-[16px] bg-bg-card p-4 border border-primary/5"
            >
              <p
                className="font-display text-sm font-bold text-primary"
              >
                {q.p}
              </p>
              <p
                className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-muted"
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
