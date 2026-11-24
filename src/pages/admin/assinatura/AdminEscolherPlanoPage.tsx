import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { ArrowRight, Check, Clock, CreditCard, FileText, Lock, QrCode, ShieldCheck } from 'lucide-react';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { useAuth } from '@/stores/auth';
import { currency } from '@/utils/format';
import { useT } from '@/i18n';
import { PageHeader } from '@/components/common/PageHeader';
import type { AssinaturaModel, CicloCobranca, PlanoModel, PlanoPrecoCicloModel } from '@/types/models';
import { ESCOLHER_PLANO_CSS } from './escolherPlanoStyles';

const CICLOS: CicloCobranca[] = ['mensal', 'semestral', 'anual'];
const MESES: Record<CicloCobranca, number> = { mensal: 1, semestral: 6, anual: 12 };
const cycleName = (c: CicloCobranca) => ({ mensal: 'Mensal', semestral: 'Semestral', anual: 'Anual' }[c]);

const PAY_CARDS = [
  {
    icon: <CreditCard />, title: 'Cartão de crédito', badge: 'Recomendado', gold: false,
    desc: 'Renovação automática, sem se preocupar com vencimentos. Aceitamos as principais bandeiras.',
    items: ['Cobrança automática a cada ciclo', 'Visa, Mastercard, Elo e Amex', 'Acesso liberado na hora'],
  },
  {
    icon: <QrCode />, title: 'PIX', badge: 'Confirmação na hora', gold: false,
    desc: 'Pague com o QR Code ou copia e cola. Ideal para quem prefere não usar cartão.',
    items: ['Aprovação imediata', 'QR Code ou copia e cola', 'Aviso de renovação por WhatsApp'],
  },
  {
    icon: <FileText />, title: 'Boleto bancário', badge: 'Vence em 3 dias', gold: true,
    desc: 'Gere um boleto e pague em qualquer banco ou app. Recebido por e-mail e no painel.',
    items: ['Sem precisar de cartão', 'Compensação em até 2 dias úteis', 'Lembrete antes do vencimento'],
  },
];

const STEPS = [
  { n: 1, h: 'Escolha o plano', p: 'Selecione o plano e o ciclo que combinam com a sua clínica.' },
  { n: 2, h: 'Informe os dados', p: 'Preencha o CPF/CNPJ da clínica e escolha como prefere pagar.' },
  { n: 3, h: 'Confirme o pagamento', p: 'Pague por cartão, PIX ou boleto com segurança em poucos segundos.' },
  { n: 4, h: 'Pronto!', p: 'Acesso liberado na hora. Gerencie tudo na tela de assinatura quando quiser.' },
];

export default function AdminEscolherPlanoPage() {
  const t = useT();
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);

  const [planos, setPlanos] = useState<PlanoModel[]>([]);
  const [precos, setPrecos] = useState<PlanoPrecoCicloModel[]>([]);
  const [assinatura, setAssinatura] = useState<AssinaturaModel | null>(null);
  const [ciclo, setCiclo] = useState<CicloCobranca>('anual');
  const [selected, setSelected] = useState('');
  const ctaRef = useRef<HTMLDivElement>(null);

  /** Seleciona o plano e leva o usuário direto para a barra de pagamento. */
  const selecionarEir = (pid: string) => {
    setSelected(pid);
    requestAnimationFrame(() => ctaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  useEffect(() => {
    if (!clinicaId) return;
    Promise.all([
      subscriptionsRepo.listAtivos(),
      subscriptionsRepo.listPrecosCiclo(),
      subscriptionsRepo.getByClinica(clinicaId).catch(() => null),
    ])
      .then(([ps, pc, a]) => {
        setPlanos(ps);
        setPrecos(pc);
        setAssinatura(a);
        // pré-seleciona o plano do meio (popular) ou o atual
        setSelected(a?.planoId || ps[Math.min(1, ps.length - 1)]?.id || ps[0]?.id || '');
      })
      .catch((e) => toast.error(e?.message ?? t('common.loadError')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicaId]);

  const precoDe = (pid: string, c: CicloCobranca) => precos.find((p) => p.planoId === pid && p.ciclo === c)?.precoMensal ?? null;

  const trialDias = useMemo(() => {
    if (assinatura?.status !== 'trial' || !assinatura.trialAte) return null;
    return Math.max(0, Math.ceil((new Date(assinatura.trialAte).getTime() - Date.now()) / 86400000));
  }, [assinatura]);

  const selPlano = planos.find((p) => p.id === selected);
  const selPreco = precoDe(selected, ciclo);
  const selTotal = selPreco != null ? Math.round(selPreco * MESES[ciclo] * 100) / 100 : null;

  const continuar = () => navigate('/admin/assinatura', { state: { planoId: selected, ciclo } });

  if (!clinicaId) return null;

  return (
    <div className="vep">
      <style>{ESCOLHER_PLANO_CSS}</style>
      <PageHeader
        back="/admin/assinatura"
        eyebrow="Planos e pagamento"
        title="Escolha o plano ideal para a sua clínica"
        subtitle="Comece pequeno e cresça sem trocar de sistema. Preços por clínica, sem fidelidade e sem taxa de adesão."
      />

      {trialDias != null && (
        <div className="trial">
          <div className="ic"><Clock /></div>
          <div className="t">
            <b>Seu teste grátis está ativo.</b>
            <div className="s">Escolha um plano para continuar com a Vellora sem interrupções. Sem cobrança durante o período de teste.</div>
          </div>
          <div className="days">{trialDias}<small>dias restantes</small></div>
        </div>
      )}


      {/* ciclo */}
      <div className="price-toggle">
        <div className="seg">
          {CICLOS.map((c) => (
            <button key={c} className={ciclo === c ? 'on' : ''} onClick={() => setCiclo(c)}>
              {cycleName(c)}{c === 'anual' && <span className="save">2 meses grátis</span>}
            </button>
          ))}
        </div>
      </div>

      {/* planos */}
      <div className="price-grid">
        {planos.map((p, i) => {
          const featured = i === 1;
          const sel = selected === p.id;
          const pm = precoDe(p.id, ciclo);
          const total = pm != null ? Math.round(pm * MESES[ciclo] * 100) / 100 : null;
          return (
            <div key={p.id} className={`plan${featured ? ' featured' : ''}${sel ? ' sel' : ''}`} onClick={() => setSelected(p.id)}>
              {/* clique no card seleciona; o botão abaixo seleciona e rola até o pagamento */}
              {featured && <div className="plan-badge">Mais popular</div>}
              <div className="ptop">
                <div className="pname">{p.nome}</div>
                <div className="pcheck"><Check /></div>
              </div>
              <div className="pdesc">{p.descricao ?? ''}</div>
              <div className="pprice"><span className="cur">R$</span><span className="amt">{pm != null ? pm.toLocaleString('pt-BR', { minimumFractionDigits: 2 }) : 'sob consulta'}</span><span className="per">/mês</span></div>
              <div className="pannual">
                {ciclo === 'mensal' ? 'Cobrado mensalmente' : <><b>{total != null ? currency(total) : 'Sob consulta'}</b> {ciclo === 'anual' ? 'ao ano · economize 2 meses' : 'no semestre'}</>}
              </div>
              <button className="select-btn" onClick={(e) => { e.stopPropagation(); selecionarEir(p.id); }}>{sel ? 'Plano selecionado' : 'Selecionar plano'}</button>
              <ul>
                {p.recursos.map((r, j) => (
                  <li key={j}><span className="tk"><Check /></span>{r}</li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <p className="price-note">Todos os planos incluem teste grátis. Você pode trocar de plano ou cancelar quando quiser.</p>

      {/* como vai pagar */}
      <section className="sec">
        <div className="sec-head">
          <span className="eyebrow">Pagamento</span>
          <h2>Como você vai pagar</h2>
          <p>Escolha a forma de pagamento na próxima etapa. Aceitamos as três opções, com renovação automática.</p>
        </div>

        <div className="pay-grid">
          {PAY_CARDS.map((c) => (
            <div key={c.title} className="pay-card">
              <div className="ph">
                <span className="ic">{c.icon}</span>
                <div><h3>{c.title}</h3><span className={`badge-fast${c.gold ? ' gold' : ''}`}>{c.badge}</span></div>
              </div>
              <p>{c.desc}</p>
              <ul>{c.items.map((it) => <li key={it}><Check />{it}</li>)}</ul>
            </div>
          ))}
        </div>

        <div className="steps">
          {STEPS.map((s) => (
            <div key={s.n} className="step">
              <div className="num">{s.n}</div>
              <h4>{s.h}</h4>
              <p>{s.p}</p>
              {s.n < 4 && <div className="arrow"><ArrowRight /></div>}
            </div>
          ))}
        </div>

        <div className="secure-strip">
          <div className="item"><Lock /> Pagamento criptografado</div>
          <div className="div" />
          <div className="item"><ShieldCheck /> Conforme a LGPD</div>
          <div className="div" />
          <div className="item"><CreditCard /> Sem fidelidade · cancele quando quiser</div>
          <div className="div" />
          <div className="item"><Clock /> Processado pelo Asaas</div>
        </div>
      </section>

      {/* CTA */}
      <div className="cta-bar" ref={ctaRef}>
        <div className="info">
          <div className="lbl">Plano selecionado</div>
          <div className="val">{selPlano?.nome ?? 'Nenhum plano'} {cycleName(ciclo)} {selPreco != null && <span>· {currency(selPreco)}/mês</span>}</div>
          <div className="note">{ciclo !== 'mensal' && selTotal != null ? `${currency(selTotal)} no ${ciclo === 'anual' ? 'ano' : 'semestre'} · ` : ''}{trialDias != null ? `${trialDias} dias grátis antes da 1ª cobrança` : 'renovação automática'}</div>
        </div>
        <button className="btn" onClick={continuar} disabled={!selected}>Continuar para pagamento <ArrowRight /></button>
      </div>
    </div>
  );
}
