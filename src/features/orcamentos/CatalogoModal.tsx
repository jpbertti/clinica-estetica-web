// Escolher o item do orçamento no catálogo da clínica, com o preço que vale
// hoje (com a promoção). O preço pode ser trocado depois, no item. Dois
// modos: "Adicionar procedimentos" (serviços e pacotes, em abas) e
// "Adicionar produtos" (só os produtos).
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Modal } from '@/components/dialogs/Modal';
import { Input } from '@/components/ui/Input';
import { Tabs } from '@/components/ui/Tabs';
import { moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import {
  isPromoVigente,
  isServicePromo,
  precoVigenteProduto,
  type PacoteTemplateModel,
  type ProductModel,
  type ServiceModel,
} from '@/types/models';
import { IconeItem } from './ItensOrcamento';
import type { ItemRascunho, TipoItem } from './orcamentos';

export type ItemCatalogo = Omit<ItemRascunho, 'chave' | 'quantidade'>;
export type ModoCatalogo = 'procedimentos' | 'produtos';

export const precoServico = (s: ServiceModel) => (isServicePromo(s) ? Number(s.precoPromocional) : s.preco);
export const precoPacote = (p: PacoteTemplateModel) =>
  isPromoVigente(p.valorTotal, p.precoPromocional, p.dataInicioPromocao, p.dataFimPromocao)
    ? Number(p.precoPromocional)
    : p.valorTotal;

export function CatalogoModal({
  open,
  modo,
  onClose,
  onEscolher,
  servicos,
  pacotes,
  produtos,
}: {
  open: boolean;
  modo: ModoCatalogo;
  onClose: () => void;
  onEscolher: (item: ItemCatalogo) => void;
  servicos: ServiceModel[];
  pacotes: PacoteTemplateModel[];
  produtos: ProductModel[];
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [abaProcedimento, setAba] = useState<Exclude<TipoItem, 'produto'>>('servico');
  const aba: TipoItem = modo === 'produtos' ? 'produto' : abaProcedimento;
  const [busca, setBusca] = useState('');
  const termo = busca.trim().toLocaleLowerCase(lang);
  const casa = (nome: string) => !termo || nome.toLocaleLowerCase(lang).includes(termo);

  const opcoes: (ItemCatalogo & { apoio?: string })[] =
    aba === 'servico'
      ? servicos.filter((s) => casa(s.nome)).map((s) => ({ tipo: 'servico', refId: s.id, nome: s.nome, valorUnitario: precoServico(s), sessoesPorUnidade: 1 }))
      : aba === 'pacote'
        ? pacotes
            .filter((p) => casa(p.titulo) && p.servicos.length > 0)
            .map((p) => ({
              tipo: 'pacote',
              refId: p.id,
              nome: p.titulo,
              valorUnitario: precoPacote(p),
              sessoesPorUnidade: p.servicos.reduce((n, s) => n + s.quantidade, 0),
              apoio: p.servicos.map((s) => `${s.nome ?? ''} (${s.quantidade})`).join(', '),
            }))
        : produtos
            .filter((p) => casa(p.nome))
            .map((p) => ({
              tipo: 'produto',
              refId: p.id,
              nome: p.nome,
              valorUnitario: precoVigenteProduto(p),
              apoio: t('orcamento.estoque', { n: p.estoqueAtual }),
            }));

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={modo === 'produtos' ? t('orcamento.adicionarProdutos') : t('orcamento.adicionarItem')}
    >
      <div className="flex flex-col gap-4">
        {modo === 'procedimentos' && (
          <Tabs<Exclude<TipoItem, 'produto'>>
            value={abaProcedimento}
            onChange={setAba}
            items={[
              { id: 'servico', label: t('orcamento.tipo.servico') },
              { id: 'pacote', label: t('orcamento.tipo.pacote') },
            ]}
          />
        )}
        <Input
          aria-label={t('orcamento.buscarItem')}
          placeholder={t('orcamento.buscarItem')}
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          leftIcon={<Search className="h-4 w-4" />}
        />
        {opcoes.length === 0 ? (
          <p className="py-6 text-center text-sm text-ink-muted">{t('orcamento.catalogoVazio')}</p>
        ) : (
          <ul className="-mx-2 max-h-[50dvh] overflow-y-auto">
            {opcoes.map((o) => (
              <li key={o.refId}>
                <button
                  type="button"
                  onClick={() => {
                    const { apoio: _apoio, ...item } = o;
                    onEscolher(item);
                  }}
                  className="press flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-bg"
                >
                  <IconeItem tipo={o.tipo} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{o.nome}</span>
                    {o.apoio && <span className="block truncate text-sm text-ink-muted">{o.apoio}</span>}
                  </span>
                  <span className="num shrink-0 font-semibold text-ink">{moeda(o.valorUnitario)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
