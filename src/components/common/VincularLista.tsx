import { useMemo, useState, type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { ItemMiniatura } from '@/components/common/ItemCard';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { ToggleTrack } from '@/components/ui/Toggle';
import { useT } from '@/i18n';

export interface ItemVinculo {
  id: string;
  nome: string;
  apoio: string;
  imagemUrl?: string | null;
}

/**
 * Tela de vincular itens a um profissional (serviços ou pacotes).
 * Busca solta, cartão único com uma linha por item e interruptor no fim; salvar na barra fixa.
 */
export function VincularLista({
  titulo,
  profNome,
  loading,
  itens,
  icone,
  selecionados,
  onChange,
  buscaPlaceholder,
  semItens,
  semResultado,
  nomeUm,
  nomeVarios,
  saving,
  onSave,
  onCancel,
}: {
  titulo: string;
  profNome: string;
  loading: boolean;
  itens: ItemVinculo[];
  icone: ReactNode;
  selecionados: Set<string>;
  onChange: (next: Set<string>) => void;
  buscaPlaceholder: string;
  semItens: string;
  semResultado: string;
  nomeUm: string;
  nomeVarios: string;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  const [busca, setBusca] = useState('');

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return q ? itens.filter((i) => i.nome.toLowerCase().includes(q)) : itens;
  }, [itens, busca]);

  const todosMarcados = filtrados.length > 0 && filtrados.every((i) => selecionados.has(i.id));

  const alternar = (id: string) => {
    const next = new Set(selecionados);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const alternarTodos = () => {
    const next = new Set(selecionados);
    for (const i of filtrados) {
      if (todosMarcados) next.delete(i.id);
      else next.add(i.id);
    }
    onChange(next);
  };

  const marcados = itens.filter((i) => selecionados.has(i.id)).length;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <PageHeader back={onCancel} title={titulo} subtitle={profNome} />

      {loading ? (
        <Loading />
      ) : itens.length === 0 ? (
        <EmptyState icon={icone} title={semItens} />
      ) : (
        <>
          <Input
            leftIcon={<Search className="h-4 w-4" />}
            placeholder={buscaPlaceholder}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            aria-label={buscaPlaceholder}
          />

          <section className="mt-8">
            <div className="mb-4 flex items-end gap-3">
              <div className="min-w-0 flex-1">
                <p className="eyebrow">{t('vincular.eyebrow')}</p>
                <h2 className="font-display text-xl font-bold text-primary md:text-2xl">
                  {marcados} {t('vincular.of')} {itens.length} {itens.length === 1 ? nomeUm : nomeVarios}
                </h2>
              </div>
              {filtrados.length > 0 && (
                <button
                  type="button"
                  onClick={alternarTodos}
                  className="shrink-0 pb-1 text-sm font-semibold text-accent hover:underline"
                >
                  {todosMarcados ? t('vincular.clearAll') : t('vincular.selectAll')}
                </button>
              )}
            </div>

            {filtrados.length === 0 ? (
              <p className="text-sm text-ink-muted">{semResultado}</p>
            ) : (
              <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {filtrados.map((i) => {
                  const ligado = selecionados.has(i.id);
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={ligado}
                        onClick={() => alternar(i.id)}
                        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-fast hover:bg-bg focus-visible:bg-bg focus-visible:outline-none"
                      >
                        <ItemMiniatura src={i.imagemUrl} icone={icone} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-display text-lg font-bold text-primary">{i.nome}</span>
                          <span className="block text-sm text-ink-muted">{i.apoio}</span>
                        </span>
                        <ToggleTrack checked={ligado} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <StickyActionBar>
        <Button variant="cancel" onClick={onCancel} disabled={saving}>
          {t('comum.cancelar')}
        </Button>
        <Button onClick={onSave} loading={saving} disabled={loading}>
          {t('vincular.saveLinks')}
        </Button>
      </StickyActionBar>
    </div>
  );
}
