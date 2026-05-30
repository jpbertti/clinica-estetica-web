import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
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

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';
const COLOR_SOFT_GREEN = '#6E8F7B';

const DIAS_ABBR = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

interface FAQ {
  p: string;
  r: string;
}

export default function AjudaSuportePage() {
  const navigate = useNavigate();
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

  const [horarios, setHorarios] = useState('Carregando horários...');
  const emailContato = emailGlobal ?? 'suporte@clinicapremium.com';
  // Guarda só o título da categoria aberta; as perguntas são lidas "ao vivo"
  // de `categorias` no render, pra refletir horários/pagamentos que chegam
  // do banco depois do clique (evita snapshot defasado "Carregando...").
  const [activeTitle, setActiveTitle] = useState<string | null>(null);

  useEffect(() => {
    if (!clinicaId) {
      setHorarios('Horários não informados');
      return;
    }
    setHorarios('Carregando horários...');
    professionalsRepo
      .getClinicHours(clinicaId)
      .then((map) => {
        const lines: string[] = [];
        for (let idx = 0; idx < 7; idx++) {
          const h = map[idx];
          if (!h) continue;
          if (h.fechado) {
            lines.push(`${DIAS_ABBR[idx]}: Fechado`);
          } else {
            const ini = (h.hora_inicio as string)?.slice(0, 5) ?? '';
            const fim = (h.hora_fim as string)?.slice(0, 5) ?? '';
            lines.push(`${DIAS_ABBR[idx]}: ${ini} às ${fim}`);
          }
        }
        setHorarios(lines.length > 0 ? lines.join('\n') : 'Horários não informados');
      })
      .catch(() => setHorarios('Horários não informados'));
  }, [clinicaId]);

  // Resposta de formas de pagamento montada a partir das ativas nas configurações.
  const pagamentoLabels: Record<string, string> = {
    pix: 'PIX',
    debito: 'cartão de débito',
    credito: 'cartão de crédito',
    dinheiro: 'dinheiro',
  };
  const pagamentosAtivos = (Object.keys(pagamentoLabels) as Array<keyof typeof pagamentoLabels>)
    .filter((k) => formasPagamento?.[k as keyof typeof formasPagamento])
    .map((k) => pagamentoLabels[k]);
  const respostaPagamento = (() => {
    if (pagamentosAtivos.length === 0) {
      return 'Entre em contato com a clínica para confirmar as formas de pagamento aceitas.';
    }
    const lista =
      pagamentosAtivos.length === 1
        ? pagamentosAtivos[0]
        : `${pagamentosAtivos.slice(0, -1).join(', ')} e ${pagamentosAtivos[pagamentosAtivos.length - 1]}`;
    const frase = `aceitamos ${lista} diretamente na clínica.`;
    return frase.charAt(0).toUpperCase() + frase.slice(1);
  })();

  const abrirWhatsApp = () => {
    const phone = (whatsapp ?? '').replace(/\D/g, '');
    if (!phone) return;
    const message = 'Olá! Gostaria de tirar uma dúvida sobre os serviços da clínica.';
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank');
  };

  const abrirEmail = () => {
    window.location.href = `mailto:${emailContato}?subject=${encodeURIComponent('Suporte App - Clínica Estética')}`;
  };

  const categorias: { title: string; icon: React.ReactNode; questions: FAQ[] }[] = [
    {
      title: 'Dúvidas Frequentes',
      icon: <HelpCircle className="h-7 w-7" />,
      questions: [
        { p: 'Como funciona o app?', r: 'O app permite agendar procedimentos, gerenciar seus horários e receber avisos sobre sua beleza.' },
        { p: 'Onde fica a clínica?', r: `Estamos localizados em: ${endereco ?? 'aguardando configuração'}.` },
        { p: 'Horário de funcionamento', r: horarios },
      ],
    },
    {
      title: 'Pagamentos',
      icon: <Wallet className="h-7 w-7" />,
      questions: [
        { p: 'Quais as formas de pagamento?', r: respostaPagamento },
        { p: 'Posso parcelar?', r: 'Sim, parcelamos em até 6x sem juros em procedimentos acima de R$ 500,00.' },
        { p: 'É seguro pagar pelo app?', r: 'No momento, os pagamentos são realizados presencialmente na clínica.' },
      ],
    },
    {
      title: 'Procedimentos',
      icon: <Stethoscope className="h-7 w-7" />,
      questions: [
        { p: 'Como escolher o serviço?', r: 'Você pode ver todos os detalhes na aba "Serviços" e escolher o que melhor se adapta a você.' },
        { p: 'Preciso de avaliação?', r: 'Alguns procedimentos exigem avaliação prévia. Nossos profissionais informarão no primeiro contato.' },
        { p: 'Tem contraindicações?', r: 'Cada serviço tem suas especificações. Consulte a descrição detalhada.' },
      ],
    },
    {
      title: 'Agendamentos',
      icon: <CalendarDays className="h-7 w-7" />,
      questions: [
        { p: 'Como desmarcar?', r: 'Acesse "Minha Agenda", selecione o horário e clique em cancelar (mínimo 24h de antecedência).' },
        { p: 'Posso reagendar?', r: 'Sim, dentro do prazo de 24h você pode trocar o horário diretamente no app.' },
        { p: 'E se eu me atrasar?', r: 'Tolerância de 15 minutos. Após isso, o atendimento pode ser reagendado.' },
      ],
    },
  ];

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-4xl pb-10">
        <header className="px-6 pt-6">
          <div className="relative flex items-center">
            <button
              onClick={() => navigate(-1)}
              className="rounded-full p-1.5 transition hover:bg-black/5"
              aria-label="Voltar"
            >
              <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
            </button>
            <h1
              className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl"
              style={{ color: COLOR_PRIMARY }}
            >
              Ajuda &amp; Suporte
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
            Canais de Atendimento
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <ContactItem
              icon={<MessageCircle className="h-5 w-5" />}
              title="Falar com Atendimento"
              subtitle="Inicie uma conversa no WhatsApp"
              onClick={abrirWhatsApp}
            />
            <ContactItem
              icon={<Mail className="h-5 w-5" />}
              title="Enviar E-mail"
              subtitle="Retornamos em até 24 horas"
              onClick={abrirEmail}
            />
          </div>
        </div>

        <p
          className="mt-12 text-center text-xs"
          style={{ color: `${COLOR_SOFT_GREEN}99` }}
        >
          Versão 2.4.0 - Aesthetic Clinic Premium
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
