import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CalendarClock,
  ChartColumn,
  ClipboardList,
  FileSignature,
  Hourglass,
  ShoppingBag,
  Users,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { appointmentsRepo } from '@/repositories/appointments';
import { Card } from '@/components/ui/Card';
import { Loading } from '@/components/common/Loading';
import type { AppointmentModel } from '@/types/models';

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export default function ProfissionalHomePage() {
  const navigate = useNavigate();
  const userId = useAuth((s) => s.userId);
  const userNome = useAuth((s) => s.userNome);
  const hasPermissao = useAuth((s) => s.hasPermissao);

  const [upcoming, setUpcoming] = useState<AppointmentModel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) return;
    let cancel = false;
    setLoading(true);
    appointmentsRepo
      .getUpcoming(userId)
      .then((list) => { if (!cancel) setUpcoming(list); })
      .catch(() => {})
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [userId]);

  const { hoje, proximos } = useMemo(() => {
    const now = new Date();
    const ativos = upcoming.filter((a) => a.status !== 'cancelado');
    return {
      hoje: ativos.filter((a) => isSameDay(new Date(a.dataHora), now)).length,
      proximos: ativos.length,
    };
  }, [upcoming]);

  const cards = [
    { key: 'caixa', label: 'Caixa', desc: 'Abrir, fechar, sangria e entradas', icon: Wallet, to: '/profissional/caixa', perm: 'caixa' },
    { key: 'clientes', label: 'Clientes', desc: 'Cadastrar e gerenciar clientes', icon: Users, to: '/profissional/clientes', perm: 'clientes' },
    { key: 'lista', label: 'Lista de espera', desc: 'Ver e encaixar clientes', icon: Hourglass, to: '/profissional/lista-espera', perm: 'lista_espera' },
    { key: 'produtos', label: 'Vender produtos', desc: 'Registrar venda de produtos', icon: ShoppingBag, to: '/profissional/produtos', perm: 'vender_produtos' },
    { key: 'fichas', label: 'Modelos de Ficha', desc: 'Suas fichas de avaliação', icon: ClipboardList, to: '/profissional/modelos-ficha', perm: null },
    { key: 'termos', label: 'Modelos de Termo', desc: 'Seus termos de consentimento', icon: FileSignature, to: '/profissional/modelos-termo', perm: null },
  ].filter((c) => c.perm == null || hasPermissao(c.perm));

  if (loading) return <Loading />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-primary md:text-3xl">
          Olá, {userNome?.split(' ')[0] ?? 'Profissional'} 👋
        </h1>
        <p className="text-sm text-ink-muted">Seu resumo e atalhos rápidos</p>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Kpi icon={<CalendarDays className="h-5 w-5" />} label="Atendimentos hoje" value={hoje} />
        <Kpi icon={<CalendarClock className="h-5 w-5" />} label="Próximos agendados" value={proximos} />
        <button
          onClick={() => navigate('/profissional/relatorios')}
          className="text-left"
        >
          <Kpi icon={<ChartColumn className="h-5 w-5" />} label="Ver relatórios" value="→" />
        </button>
      </div>

      {/* Hub de acessos */}
      <div>
        <h2 className="mb-2 text-[11px] font-bold uppercase tracking-widest text-ink-muted">Acessos</h2>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {cards.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.key}
                onClick={() => navigate(c.to)}
                className="flex items-center gap-3 rounded-2xl bg-white p-4 text-left shadow-card hover:bg-bg"
              >
                <span className="rounded-md bg-primary/10 p-2 text-primary">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="flex-1">
                  <p className="font-display text-base font-bold text-primary">{c.label}</p>
                  <p className="text-xs text-ink-muted">{c.desc}</p>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Kpi({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <Card className="flex items-center gap-3">
      <span className="rounded-md bg-soft-green p-2 text-primary">{icon}</span>
      <div>
        <p className="font-display text-xl font-bold text-primary">{value}</p>
        <p className="text-[11px] text-ink-muted">{label}</p>
      </div>
    </Card>
  );
}
