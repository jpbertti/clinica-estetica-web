// Estoque de insumos (item 11.4): a lista. Abas Ativos e Inativos, busca pelo
// nome e um cartão por insumo com os selos (falta, estoque baixo, lote
// vencido, lote vencendo), o saldo, o mínimo e o custo da próxima unidade.
// Fica no menu Produtos › Insumos, separado da venda de produtos. Quem chega:
// admin e profissional com a permissão Estoque.
import { useMemo, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { insumosRepo } from '@/repositories/insumos';
import { PageHeader } from '@/components/common/PageHeader';
import { useProfBack } from '@/components/common/ProfBackButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemCard, ItemDado, ItemGrid } from '@/components/common/ItemCard';
import { Loading } from '@/components/common/Loading';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Tabs } from '@/components/ui/Tabs';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { TOM_SELO, custoUnitario, quantidade, selosInsumo, type InsumoResumo } from '@/features/insumos/insumos';
import { dataBR } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Insumos = iconeSistema('insumos');
const VAZIO: InsumoResumo[] = [];
type Aba = 'ativos' | 'inativos';

export default function AdminInsumosPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const profBack = useProfBack();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const clinicaAtivaId = useAuth((s) => s.clinicaAtivaId);
  const [params, setParams] = useSearchParams();
  const aba: Aba = params.get('aba') === 'inativos' ? 'inativos' : 'ativos';
  const [busca, setBusca] = useState('');

  const { data: lista = VAZIO, isLoading } = useQuery({
    queryKey: ['insumos', 'lista', clinicaAtivaId],
    enabled: !!clinicaAtivaId,
    queryFn: () => insumosRepo.listar(clinicaAtivaId as string),
  });

  const contagem = useMemo(
    () => ({ ativos: lista.filter((i) => i.ativo).length, inativos: lista.filter((i) => !i.ativo).length }),
    [lista],
  );
  const termo = busca.trim().toLocaleLowerCase(lang);
  const visiveis = lista.filter(
    (i) => i.ativo === (aba === 'ativos') && (!termo || i.nome.toLocaleLowerCase(lang).includes(termo)),
  );

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={profBack}
        title={t('insumos.titulo')}
        subtitle={t('insumos.subtitulo')}
        actions={
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => navigate(`${base}/insumos/novo`)} aria-label={t('insumos.novo')}>
            <span className="hidden sm:inline">{t('insumos.novo')}</span>
          </Button>
        }
      />

      <Tabs<Aba>
        className="mb-4"
        value={aba}
        onChange={(a) => setParams(a === 'ativos' ? {} : { aba: a }, { replace: true })}
        items={(['ativos', 'inativos'] as const).map((a) => ({ id: a, label: `${t(`insumos.aba.${a}`)} (${contagem[a]})` }))}
      />

      <CampoBusca className="mb-4" aria-label={t('insumos.buscar')} placeholder={t('insumos.buscar')} value={busca} onChange={setBusca} />

      {isLoading ? (
        <Loading variant="lista" />
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<Insumos />}
          title={t(termo ? 'insumos.vazioBusca' : `insumos.vazio.${aba}`)}
          description={aba === 'ativos' && !termo ? t('insumos.vazioTexto') : undefined}
        />
      ) : (
        <ItemGrid>
          {visiveis.map((i) => {
            const selos = selosInsumo(i);
            return (
              <ItemCard
                key={i.id}
                titulo={i.nome}
                onAbrir={() => navigate(`${base}/insumos/${i.id}`)}
                rotuloAbrir={t('insumos.abrir', { nome: i.nome })}
                apagado={!i.ativo}
                selos={
                  selos.length > 0 ? (
                    <>
                      {selos.map((s) => (
                        <Badge key={s} tone={TOM_SELO[s]}>
                          {t(`insumos.selo.${s}`)}
                        </Badge>
                      ))}
                    </>
                  ) : undefined
                }
                rodape={
                  <div className="grid min-w-0 flex-1 grid-cols-3 gap-3">
                    <ItemDado rotulo={t('insumos.saldo')} valor={quantidade(i.saldo, i.unidade, lang)} />
                    <ItemDado rotulo={t('insumos.minimo')} valor={quantidade(i.estoqueMinimo, i.unidade, lang)} />
                    <ItemDado rotulo={t('insumos.custoUn')} valor={custoUnitario(i.custoAtual, lang)} />
                  </div>
                }
              >
                {i.embalagem && (
                  <p className="truncate">
                    {t('insumos.embalagemDe', { embalagem: i.embalagem, conteudo: quantidade(i.conteudoEmbalagem, i.unidade, lang) })}
                  </p>
                )}
                {i.proximaValidade && <p className="num">{t('insumos.proximaValidade', { data: dataBR(i.proximaValidade, lang) })}</p>}
              </ItemCard>
            );
          })}
        </ItemGrid>
      )}
    </div>
  );
}
