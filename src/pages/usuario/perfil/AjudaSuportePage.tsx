import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAppConfig } from '@/stores/appConfig';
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

const Bussola = iconeSistema('bussula');
const Informacoes = iconeSistema('informacoes');
const Calendario = iconeSistema('calendario');
const PlanosCobrancas = iconeSistema('planos-cobrancas');
const VendaServico = iconeSistema('venda-servico');
const Email = iconeSistema('email');

/** Assuntos e perguntas: valem para qualquer clínica (o que muda de uma para outra fica na página dela). */
const ASSUNTOS: { id: string; icon: React.ReactNode; perguntas: string[] }[] = [
  { id: 'app', icon: <Informacoes />, perguntas: ['howApp', 'manyClinics', 'clinicInfo', 'myData'] },
  { id: 'appointments', icon: <Calendario />, perguntas: ['book', 'cancel', 'reschedule', 'late'] },
  { id: 'payments', icon: <PlanosCobrancas />, perguntas: ['payMethods', 'safe', 'installments'] },
  { id: 'packages', icon: <VendaServico />, perguntas: ['howPackages', 'needAssessment', 'contraindications'] },
];

export default function AjudaSuportePage() {
  const t = useT();
  const navigate = useNavigate();
  const { whatsapp, emailContato: emailGlobal } = useAppConfig();
  const emailContato = emailGlobal ?? 'suporte@clinicapremium.com';
  const [activeTitle, setActiveTitle] = useState<string | null>(null);

  const abrirWhatsApp = () => {
    const phone = (whatsapp ?? '').replace(/\D/g, '');
    if (!phone) return;
    const message = t('appCliente.help.waMsg');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  const abrirEmail = () => {
    window.location.href = `mailto:${emailContato}?subject=${encodeURIComponent(t('appCliente.help.emailSubject'))}`;
  };

  const categorias: { title: string; icon: React.ReactNode; questions: FAQ[] }[] = ASSUNTOS.map((a) => ({
    title: t(`appCliente.help.cat.${a.id}`),
    icon: a.icon,
    questions: a.perguntas.map((q) => ({ p: t(`appCliente.help.q.${q}`), r: t(`appCliente.help.a.${q}`) })),
  }));

  const aberta = activeTitle ? categorias.find((c) => c.title === activeTitle) : null;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={t('appCliente.help.title')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Perguntas frequentes por assunto */}
          <section>
            <p className="eyebrow">{t('appCliente.help.faqEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.help.faqTitle')}</h2>
            <MenuList className="mt-4">
              <MenuItem
                icone={<Bussola />}
                titulo={t('appCliente.help.tourTitle')}
                descricao={t('appCliente.help.tourSubtitle')}
                onClick={() => navigate('/clinicas?guia=1')}
              />
              {categorias.map((c) => (
                <MenuItem
                  key={c.title}
                  icone={c.icon}
                  titulo={c.title}
                  descricao={t('appCliente.help.nQuestions', { n: c.questions.length })}
                  onClick={() => setActiveTitle(c.title)}
                />
              ))}
            </MenuList>
          </section>

          {/* Canais de atendimento */}
          <section>
            <p className="eyebrow">{t('appCliente.help.contactEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.help.channels')}</h2>
            <MenuList className="mt-4">
              <MenuItem
                icone={<WhatsAppIcon />}
                titulo={t('appCliente.help.waTitle')}
                descricao={t('appCliente.help.waSubtitle')}
                onClick={abrirWhatsApp}
              />
              <MenuItem
                icone={<Email />}
                titulo={t('appCliente.help.emailTitle')}
                descricao={
                  <>
                    {t('appCliente.help.emailSubtitle')}
                    {/* Só mostra o endereço quando a clínica configurou um (o padrão é fictício). */}
                    {emailGlobal && <span className="block select-all text-ink">{emailGlobal}</span>}
                  </>
                }
                onClick={abrirEmail}
              />
            </MenuList>
          </section>

          <p className="text-center text-xs text-ink-muted">
            Lembrê{env.appVersion ? ` · ${t('appCliente.help.version')} ${env.appVersion}` : ''}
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
            {t('comum.fechar')}
          </Button>
        }
      >
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {aberta?.questions.map((q) => (
            <li key={q.p} className="px-4 py-4">
              <p className="font-display text-base font-bold text-primary">{q.p}</p>
              <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-muted">{q.r}</p>
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}
