import { useEffect, useState } from 'react';
import { CalendarDays, HelpCircle, Mail, MessageCircle, Stethoscope, Wallet } from 'lucide-react';
import { useAppConfig } from '@/stores/appConfig';
import { useClinicSelection } from '@/stores/clinicSelection';
import { professionalsRepo } from '@/repositories/professionals';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import { Button } from '@/components/ui/Button';
import { MenuList, MenuItem } from '@/components/ui/MenuList';
import { Modal } from '@/components/dialogs/Modal';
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
      icon: <HelpCircle />,
      questions: [
        { p: t('cli.help.q.howApp'), r: t('cli.help.a.howApp') },
        { p: t('cli.help.q.where'), r: `${t('cli.help.a.wherePrefix')}${endereco ?? t('cli.help.awaitingConfig')}.` },
        { p: t('cli.help.q.hours'), r: horarios },
      ],
    },
    {
      title: t('cli.help.cat.payments'),
      icon: <Wallet />,
      questions: [
        { p: t('cli.help.q.payMethods'), r: respostaPagamento },
        { p: t('cli.help.q.installments'), r: t('cli.help.a.installments') },
        { p: t('cli.help.q.safe'), r: t('cli.help.a.safe') },
      ],
    },
    {
      title: t('cli.help.cat.procedures'),
      icon: <Stethoscope />,
      questions: [
        { p: t('cli.help.q.chooseService'), r: t('cli.help.a.chooseService') },
        { p: t('cli.help.q.needAssessment'), r: t('cli.help.a.needAssessment') },
        { p: t('cli.help.q.contraindications'), r: t('cli.help.a.contraindications') },
      ],
    },
    {
      title: t('cli.help.cat.appointments'),
      icon: <CalendarDays />,
      questions: [
        { p: t('cli.help.q.cancel'), r: t('cli.help.a.cancel') },
        { p: t('cli.help.q.reschedule'), r: t('cli.help.a.reschedule') },
        { p: t('cli.help.q.late'), r: t('cli.help.a.late') },
      ],
    },
  ];

  const aberta = activeTitle ? categorias.find((c) => c.title === activeTitle) : null;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-3xl flex-1 pt-6">
        <PageHeader back title={t('cli.help.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Perguntas frequentes por assunto */}
          <section>
            <p className="eyebrow">{t('cli.help.faqEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cli.help.faqTitle')}</h2>
            <MenuList className="mt-4">
              {categorias.map((c) => (
                <MenuItem
                  key={c.title}
                  icone={c.icon}
                  titulo={c.title}
                  descricao={t('cli.help.nQuestions', { n: c.questions.length })}
                  onClick={() => setActiveTitle(c.title)}
                />
              ))}
            </MenuList>
          </section>

          {/* Canais de atendimento */}
          <section>
            <p className="eyebrow">{t('cli.help.contactEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('cli.help.channels')}</h2>
            <MenuList className="mt-4">
              <MenuItem
                icone={<MessageCircle />}
                titulo={t('cli.help.waTitle')}
                descricao={t('cli.help.waSubtitle')}
                onClick={abrirWhatsApp}
              />
              <MenuItem
                icone={<Mail />}
                titulo={t('cli.help.emailTitle')}
                descricao={
                  <>
                    {t('cli.help.emailSubtitle')}
                    {/* Só mostra o endereço quando a clínica configurou um (o padrão é fictício). */}
                    {emailGlobal && <span className="block select-all text-ink">{emailGlobal}</span>}
                  </>
                }
                onClick={abrirEmail}
              />
            </MenuList>
          </section>

          <p className="text-center text-xs text-ink-muted">
            Vellora{env.appVersion ? ` · ${t('cli.help.version')} ${env.appVersion}` : ''}
          </p>
        </div>
      </div>

      <Modal
        open={!!aberta}
        onClose={() => setActiveTitle(null)}
        title={aberta?.title ?? ''}
        icon={aberta?.icon}
        size="md"
        footer={
          <Button variant="cancel" className="w-full" onClick={() => setActiveTitle(null)}>
            {t('common.fechar')}
          </Button>
        }
      >
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {aberta?.questions.map((q) => (
            <li key={q.p} className="px-4 py-4">
              <p className="text-base font-semibold text-primary">{q.p}</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{q.r}</p>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
