// Aba Orçamentos da ficha da cliente: o histórico com a situação, o valor e
// os produtos a entregar. Cada um abre a página do orçamento. "Novo orçamento"
// já leva a cliente escolhida.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { orcamentosRepo, type OrcamentoResumo } from '@/repositories/orcamentos';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useFeature } from '@/features/flags/useFeature';
import { dataBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { TOM_STATUS } from './orcamentos';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

const VAZIO: OrcamentoResumo[] = [];

export function OrcamentosCliente({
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
  const { enabled: podeCriar } = useFeature('pacotes_produtos');
  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['orcamentos', 'cliente', clinicaId, clienteId],
    queryFn: () => orcamentosRepo.daCliente(clinicaId, clienteId),
  });

  const novo = () => navigate(`${base}/orcamentos/novo?cliente=${clienteId}`, { state: { clienteNome } });

  return (
    <div className="flex flex-col gap-4">
      {podeCriar && (
        <div className="flex justify-end">
          <Button leftIcon={<Adicionar />} onClick={novo}>
            {t('orcamento.novo')}
          </Button>
        </div>
      )}
      {isLoading ? (
        <Loading variant="lista" />
      ) : lista.length === 0 ? (
        <EmptyState icon={<FileText className="h-6 w-6" />} title={t('orcamento.fichaVazio')} />
      ) : (
        <ItemGrid>
          {lista.map((o) => (
            <ItemCard
              key={o.id}
              titulo={moeda(o.total)}
              onAbrir={() => navigate(`${base}/orcamentos/${o.id}`)}
              rotuloAbrir={t('orcamento.abrirDe', { data: dataBR(o.criadoEm, lang) })}
              apagado={o.status === 'cancelado' || o.status === 'vencido'}
              selos={
                <>
                  <Badge tone={TOM_STATUS[o.status]}>{t(`orcamento.status.${o.status}`)}</Badge>
                  {o.aEntregar > 0 && (
                    <Badge tone="warning">
                      {t(o.aEntregar === 1 ? 'orcamento.aEntregarUm' : 'orcamento.aEntregarN', { n: o.aEntregar })}
                    </Badge>
                  )}
                </>
              }
              rodape={
                <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
                  <ItemDado rotulo={t('orcamento.criado')} valor={dataBR(o.criadoEm, lang)} />
                  <ItemDado rotulo={t('orcamento.validade')} valor={dataBR(o.validade, lang)} />
                </div>
              }
            >
              {o.profissionalNome && <p className="truncate">{t('orcamento.feitoPor', { nome: o.profissionalNome })}</p>}
            </ItemCard>
          ))}
        </ItemGrid>
      )}
    </div>
  );
}
