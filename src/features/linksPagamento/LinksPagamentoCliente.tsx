// Aba Links de pagamento da ficha da cliente: os links dela com a situação,
// o valor e os produtos a entregar. Cada um abre a página do link. "Novo link"
// já leva a cliente escolhida. Só aparece para quem tem Financeiro.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Link2 } from 'lucide-react';
import { linksPagamentoRepo, type LinkResumo } from '@/repositories/linksPagamento';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { hojeLocal } from '@/features/financeiro/despesas';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { TOM_STATUS_LINK, statusEfetivo } from './linksPagamento';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');
const LinkPagamento = iconeSistema('link-pagamento');

export { Link2 as IconeLinks };

const VAZIO: LinkResumo[] = [];

export function LinksPagamentoCliente({
  clinicaId,
  clienteId,
  clienteNome,
  base,
}: {
  clinicaId: string;
  clienteId: string;
  clienteNome: string;
  /** '/admin' ou '/profissional'. */
  base: string;
}) {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const hoje = hojeLocal();
  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['linksPagamento', 'cliente', clinicaId, clienteId],
    queryFn: () => linksPagamentoRepo.daCliente(clinicaId, clienteId),
  });

  const novo = () => navigate(`${base}/links-pagamento/novo?cliente=${clienteId}`, { state: { clienteNome } });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button leftIcon={<Adicionar />} onClick={novo}>
          {t('link.novo')}
        </Button>
      </div>
      {isLoading ? (
        <Loading variant="lista" />
      ) : lista.length === 0 ? (
        <EmptyState icon={<LinkPagamento />} title={t('link.fichaVazio')} />
      ) : (
        <ItemGrid>
          {lista.map((l) => {
            const status = statusEfetivo(l.status, l.validade, hoje);
            return (
              <ItemCard
                key={l.id}
                titulo={moeda(l.total)}
                onAbrir={() => navigate(`${base}/links-pagamento/${l.id}`)}
                rotuloAbrir={t('link.abrirDe', { data: dataBR(l.criadoEm, lang) })}
                apagado={status === 'cancelada' || status === 'vencida'}
                selos={
                  <>
                    <Badge tone={TOM_STATUS_LINK[status]}>{t(`link.status.${status}`)}</Badge>
                    {l.aEntregar > 0 && (
                      <Badge tone="warning">{t(l.aEntregar === 1 ? 'link.aEntregarUm' : 'link.aEntregarN', { n: l.aEntregar })}</Badge>
                    )}
                  </>
                }
                rodape={
                  <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                    <ItemDado rotulo={t('link.criadoRotulo')} valor={dataBR(l.criadoEm, lang)} />
                    {l.pagoEm ? (
                      <ItemDado rotulo={t('link.pagoEm')} valor={dataBR(l.pagoEm, lang)} />
                    ) : (
                      <ItemDado rotulo={t('link.validade')} valor={dataBR(l.validade, lang)} />
                    )}
                  </div>
                }
              >
                {l.profissionalNome && <p className="truncate">{t('link.responsavelNome', { nome: l.profissionalNome })}</p>}
              </ItemCard>
            );
          })}
        </ItemGrid>
      )}
    </div>
  );
}
