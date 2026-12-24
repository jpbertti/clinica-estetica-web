import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BadgeCheck, CalendarDays, CreditCard, Package as PackageIcon, ShoppingBag, Sparkles, Tag, UserRound, Wallet } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { productsRepo } from '@/repositories/products';
import { moeda, dataCurta, horaMin } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { TopoFolhas } from '@/components/common/TopoFolhas';
import { EmptyState } from '@/components/common/EmptyState';
import { Modal } from '@/components/dialogs/Modal';
import { formaPagamentoLabel } from '@/utils/formaPagamento';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioProdutos = iconeSistema('vazio-produtos');

interface Purchase {
  id: string;
  criado_em: string;
  quantidade: number;
  valor_total: number;
  forma_pagamento?: string | null;
  produtos?: { id: string; nome: string; imagem_url?: string | null } | null;
  profissional?: { id: string; nome_completo: string } | null;
}

const EMPTY: Purchase[] = [];

export default function MeusProdutosPage() {
  const { userId } = useAuth();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [detail, setDetail] = useState<Purchase | null>(null);

  const { data: purchases = EMPTY, isLoading: loading } = useQuery({
    queryKey: ['cliente', 'produtos', userId],
    enabled: !!userId,
    queryFn: () => productsRepo.getMyPurchases() as Promise<Purchase[]>,
  });

  const dataCurta = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' }).replace(/\./g, '');

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="mx-auto w-full max-w-6xl flex-1">
        <TopoFolhas titulo={t('appCliente.prod.title')} />
        <div className="gutter">

        <div className="py-6">
          {loading ? (
            <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-4 px-5 py-4">
                  <Skeleton className="h-12 w-12 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-40 rounded-full" />
                    <Skeleton className="h-3 w-28 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          ) : purchases.length === 0 ? (
            <EmptyState icon={<VazioProdutos />} title={t('appCliente.prod.emptyTitle')} description={t('appCliente.prod.emptyDesc')} />
          ) : (
            <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
              {purchases.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => setDetail(p)}
                    className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors duration-fast hover:bg-bg"
                  >
                    {p.produtos?.imagem_url ? (
                      <img
                        loading="lazy"
                        decoding="async"
                        src={p.produtos.imagem_url}
                        alt=""
                        className="h-12 w-12 shrink-0 rounded-xl object-cover"
                      />
                    ) : (
                      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent-bright">
                        <Sparkles className="h-5 w-5" />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-lg font-bold leading-snug text-primary">
                        {p.produtos?.nome ?? t('appCliente.prod.product')}
                      </span>
                      <span className="block text-sm text-ink-muted">
                        <span className="num">{dataCurta(p.criado_em)}</span>
                        {p.quantidade > 1 && (
                          <>
                            {' · '}
                            <span className="num whitespace-nowrap">
                              {p.quantidade} {t('appCliente.prod.units')}
                            </span>
                          </>
                        )}
                        {p.forma_pagamento && ` · ${formaPagamentoLabel(p.forma_pagamento)}`}
                      </span>
                    </span>
                    <span className="num shrink-0 text-base font-semibold text-ink">{moeda(p.valor_total ?? 0)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        </div>
      </div>

      {detail && <PurchaseDetail purchase={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function PurchaseDetail({ purchase, onClose }: { purchase: Purchase; onClose: () => void }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const d = new Date(purchase.criado_em);
  const quando = `${dataCurta(d, lang)} · ${horaMin(d)}`;

  return (
    <Modal
      open
      onClose={onClose}
      title={t('appCliente.prod.detailTitle')}
      subtitle={`${t('appCliente.prod.transactionId')}: #${purchase.id.slice(0, 8).toUpperCase()}`}
      icon={<ShoppingBag className="h-5 w-5" />}
      size="sm"
      footer={
        <Button variant="cancel" className="w-full" onClick={onClose}>
          {t('comum.fechar')}
        </Button>
      }
    >
      <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        <Linha icone={<PackageIcon />} label={t('appCliente.prod.product')} valor={purchase.produtos?.nome ?? t('appCliente.prod.undefined')} destaque />
        <Linha
          icone={<Tag />}
          label={t('appCliente.prod.quantity')}
          valor={
            <>
              <span className="num">{purchase.quantidade}</span> {t('appCliente.prod.units')}
            </>
          }
        />
        <Linha icone={<Wallet />} label={t('appCliente.prod.totalValue')} valor={<span className="num">{moeda(purchase.valor_total ?? 0)}</span>} />
        <Linha
          icone={<CreditCard />}
          label={t('appCliente.prod.paymentMethod')}
          valor={purchase.forma_pagamento ? formaPagamentoLabel(purchase.forma_pagamento) : t('appCliente.prod.notInformedF')}
          apoio={
            <span className="inline-flex items-center gap-1 text-primary">
              <BadgeCheck className="h-4 w-4" /> {t('appCliente.prod.paidBadge')}
            </span>
          }
        />
        <Linha icone={<UserRound />} label={t('appCliente.prod.seller')} valor={purchase.profissional?.nome_completo ?? t('appCliente.prod.notInformed')} />
        <Linha icone={<CalendarDays />} label={t('appCliente.prod.dateTime')} valor={<span className="num">{quando}</span>} />
      </div>
    </Modal>
  );
}

/** Linha do resumo: ícone redondo, rótulo e valor. Verde no que é (produto), tinta no dado. */
function Linha({
  icone,
  label,
  valor,
  apoio,
  destaque,
}: {
  icone: React.ReactNode;
  label: string;
  valor: React.ReactNode;
  apoio?: React.ReactNode;
  destaque?: boolean;
}) {
  return (
    <div className="flex items-center gap-4 px-4 py-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary [&>svg]:h-5 [&>svg]:w-5">
        {icone}
      </span>
      <div className="min-w-0 flex-1">
        <p className="eyebrow-sm">{label}</p>
        <p className={destaque ? 'font-display text-lg font-bold text-primary' : 'text-base font-semibold text-ink'}>{valor}</p>
        {apoio && <p className="text-sm">{apoio}</p>}
      </div>
    </div>
  );
}
