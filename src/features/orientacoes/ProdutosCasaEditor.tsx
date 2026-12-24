// A lista "Para usar em casa" (o receituário, 14.4): cada linha tem o produto
// e como usar. O produto vem do catálogo da clínica ou é escrito à mão.
import { Trash2 } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useT } from '@/i18n';
import { LIMITES, type ProdutoCasa } from './orientacoes';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Adicionar = iconeSistema('adicionar');

export function ProdutosCasaEditor({
  produtos,
  onChange,
  catalogo,
}: {
  produtos: ProdutoCasa[];
  onChange: (p: ProdutoCasa[]) => void;
  /** Produtos ativos da clínica, para escolher sem digitar. */
  catalogo: { id: string; nome: string }[];
}) {
  const t = useT();
  const cheio = produtos.length >= LIMITES.produtos;
  const muda = (i: number, campo: 'nome' | 'uso', valor: string) =>
    onChange(produtos.map((p, j) => (j === i ? { ...p, [campo]: valor, ...(campo === 'nome' ? { produtoId: undefined } : {}) } : p)));

  return (
    <div className="flex flex-col gap-4">
      {produtos.length === 0 && <p className="text-sm text-ink-muted">{t('orientacoes.semProdutos')}</p>}
      {produtos.map((p, i) => (
        <div key={i} className="flex items-start gap-2">
          <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
            <Input
              label={t('orientacoes.produtoNome')}
              value={p.nome}
              maxLength={LIMITES.nomeProduto}
              onChange={(e) => muda(i, 'nome', e.target.value)}
            />
            <Input
              label={t('orientacoes.produtoUso')}
              placeholder={t('orientacoes.produtoUsoExemplo')}
              value={p.uso}
              maxLength={LIMITES.uso}
              onChange={(e) => muda(i, 'uso', e.target.value)}
            />
          </div>
          <button
            type="button"
            className="icon-btn mt-6 text-status-error hover:text-status-error"
            onClick={() => onChange(produtos.filter((_, j) => j !== i))}
            aria-label={`${t('orientacoes.tirarProduto')}: ${p.nome || i + 1}`}
            title={t('orientacoes.tirarProduto')}
          >
            <Trash2 className="h-5 w-5" />
          </button>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          leftIcon={<Adicionar />}
          disabled={cheio}
          onClick={() => onChange([...produtos, { nome: '', uso: '' }])}
        >
          {t('orientacoes.adicionarProduto')}
        </Button>
        {catalogo.length > 0 && (
          <select
            className="input-field w-auto"
            value=""
            disabled={cheio}
            aria-label={t('orientacoes.doCatalogo')}
            onChange={(e) => {
              const item = catalogo.find((c) => c.id === e.target.value);
              if (item) onChange([...produtos, { nome: item.nome, uso: '', produtoId: item.id }]);
            }}
          >
            <option value="">{t('orientacoes.doCatalogo')}</option>
            {catalogo.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
}
