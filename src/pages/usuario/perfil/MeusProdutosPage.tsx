import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Badge,
  Calendar,
  Clock,
  CreditCard,
  Package as PackageIcon,
  ShoppingBag,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { productsRepo } from '@/repositories/products';
import { currency } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

interface Purchase {
  id: string;
  criado_em: string;
  quantidade: number;
  valor_total: number;
  forma_pagamento?: string | null;
  produtos?: { id: string; nome: string; imagem_url?: string | null } | null;
  profissional?: { id: string; nome_completo: string } | null;
}

export default function MeusProdutosPage() {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<Purchase | null>(null);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const data = (await productsRepo.getPurchasesByClient(userId)) as Purchase[];
        setPurchases(data);
      } finally {
        setLoading(false);
      }
    })();
  }, [userId]);

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-5xl pb-10">
        <header className="relative flex items-center px-4 py-4 md:px-6 lg:px-8">
          <button
            onClick={() => navigate(-1)}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-xl font-bold md:text-2xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Produtos Comprados
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <div className="flex justify-center py-20">
              <div
                className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }}
              />
            </div>
          ) : purchases.length === 0 ? (
            <div className="flex flex-col items-center py-20 text-center">
              <ShoppingBag
                className="h-20 w-20"
                style={{ color: `${COLOR_PRIMARY}1A` }}
              />
              <p
                className="mt-6 font-display text-xl font-bold"
                style={{ color: `${COLOR_PRIMARY}80` }}
              >
                Nenhuma compra encontrada
              </p>
              <p className="mt-2 text-sm" style={{ color: `${COLOR_PRIMARY}66` }}>
                Seus produtos aparecerão aqui após a compra.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {purchases.map((p) => (
                <PurchaseCard
                  key={p.id}
                  purchase={p}
                  onClick={() => setDetail(p)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {detail && <PurchaseDetailDialog purchase={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function PurchaseCard({
  purchase,
  onClick,
}: {
  purchase: Purchase;
  onClick: () => void;
}) {
  const date = new Date(purchase.criado_em);
  const formatted = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return (
    <button
      onClick={onClick}
      className="w-full rounded-[20px] bg-white p-5 text-left transition hover:shadow-elev"
      style={{ boxShadow: '0 4px 10px rgba(0,0,0,0.03)' }}
    >
      <div className="flex items-start gap-4">
        <div
          className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-[12px] overflow-hidden"
          style={{ backgroundColor: `${COLOR_PRIMARY}0D` }}
        >
          {purchase.produtos?.imagem_url ? (
            <img
              src={purchase.produtos.imagem_url}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <PackageIcon className="h-6 w-6" style={{ color: COLOR_PRIMARY }} />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <p
            className="font-display text-lg font-bold leading-tight"
            style={{ color: COLOR_PRIMARY }}
          >
            {purchase.produtos?.nome ?? 'Produto'}
          </p>
          <p className="mt-1 text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
            Quantidade: {purchase.quantidade}
          </p>
          {purchase.profissional && (
            <p className="mt-0.5 text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
              Vendedor: {purchase.profissional.nome_completo}
            </p>
          )}
          {purchase.forma_pagamento && (
            <p className="mt-0.5 text-[13px]" style={{ color: 'rgba(0,0,0,0.55)' }}>
              Pagamento: {(purchase.forma_pagamento ?? '').replace(/_/g, ' ').toUpperCase()}
            </p>
          )}
        </div>
        <p className="text-sm font-extrabold" style={{ color: COLOR_ACCENT }}>
          {currency(purchase.valor_total ?? 0)}
        </p>
      </div>
      <div className="my-4 border-t border-gray-100" />
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Calendar className="h-3.5 w-3.5" style={{ color: '#9CA3AF' }} />
          <span className="text-xs text-gray-500">{formatted}</span>
        </div>
        <span
          className="rounded-full px-2.5 py-0.5 text-[10px] font-extrabold"
          style={{
            backgroundColor: 'rgba(34,197,94,0.1)',
            color: '#15803D',
          }}
        >
          PAGO
        </span>
      </div>
    </button>
  );
}

function PurchaseDetailDialog({
  purchase,
  onClose,
}: {
  purchase: Purchase;
  onClose: () => void;
}) {
  const date = new Date(purchase.criado_em);
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-[28px] bg-white shadow-elev"
      >
        {/* Header */}
        <div
          className="px-6 py-8 text-center"
          style={{ backgroundColor: `${COLOR_PRIMARY}0A` }}
        >
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white shadow">
            <ShoppingBag className="h-7 w-7" style={{ color: COLOR_ACCENT }} />
          </div>
          <h3
            className="mt-5 font-display text-2xl font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            Detalhes da Compra
          </h3>
          <p className="mt-2 text-xs font-bold tracking-[0.5px] text-gray-500">
            ID da Transação: #{purchase.id.slice(0, 8).toUpperCase()}
          </p>
          <button
            onClick={onClose}
            className="absolute right-3 top-3 rounded-full p-1.5 hover:bg-black/5"
            aria-label="Fechar"
          >
            <X className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
        </div>
        {/* Body */}
        <div className="space-y-6 p-6">
          <Row
            icon={<PackageIcon className="h-4 w-4" />}
            label="Produto"
            value={purchase.produtos?.nome ?? 'Indefinido'}
          />
          <div className="grid grid-cols-2 gap-4">
            <Row
              icon={<Tag className="h-4 w-4" />}
              label="Quantidade"
              value={`${purchase.quantidade} un`}
            />
            <Row
              icon={<Wallet className="h-4 w-4" />}
              label="Valor Total"
              value={currency(purchase.valor_total ?? 0)}
            />
          </div>
          <Row
            icon={<Badge className="h-4 w-4" />}
            label="Vendedor"
            value={purchase.profissional?.nome_completo ?? 'Não informado'}
          />
          <Row
            icon={<CreditCard className="h-4 w-4" />}
            label="Forma de Pagamento"
            value={(purchase.forma_pagamento ?? 'Não informada').replace(/_/g, ' ').toUpperCase()}
          />
          <div className="grid grid-cols-2 gap-4">
            <Row
              icon={<Calendar className="h-4 w-4" />}
              label="Data"
              value={`${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`}
            />
            <Row
              icon={<Clock className="h-4 w-4" />}
              label="Hora"
              value={`${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`}
            />
          </div>
        </div>
        {/* Footer */}
        <div className="bg-gray-50 p-5">
          <button
            onClick={onClose}
            className="w-full rounded-[14px] py-3 text-sm font-bold text-gray-500"
            style={{ border: '1px solid #E5E7EB' }}
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-start gap-4">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px]"
        style={{ backgroundColor: `${COLOR_PRIMARY}0D`, color: COLOR_PRIMARY }}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-gray-500">{label}</p>
        <p
          className="text-[15px] font-bold"
          style={{ color: COLOR_PRIMARY }}
        >
          {value}
        </p>
      </div>
    </div>
  );
}
