// Busca da cliente do orçamento: só as clientes da clínica (quem é de fora
// precisa aceitar o pedido de vínculo antes). Depois de escolher, mostra o
// nome com "Trocar".
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Search, UserRound } from 'lucide-react';
import { clientsRepo } from '@/repositories/clients';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { mascaraTelefone } from '@/utils/format';
import { useT } from '@/i18n';

export interface ClienteEscolhida {
  id: string;
  nome: string;
}

export function EscolherCliente({
  clinicaId,
  valor,
  onChange,
  travada,
  erro,
}: {
  clinicaId: string;
  valor: ClienteEscolhida | null;
  onChange: (c: ClienteEscolhida | null) => void;
  /** Editando o rascunho: a cliente não muda. */
  travada?: boolean;
  erro?: string;
}) {
  const t = useT();
  const [busca, setBusca] = useState('');
  const [termo, setTermo] = useState('');
  useEffect(() => {
    const id = window.setTimeout(() => setTermo(busca.trim()), 300);
    return () => window.clearTimeout(id);
  }, [busca]);

  const { data: achadas = [], isFetching } = useQuery({
    queryKey: ['orcamentos', 'clientes', clinicaId, termo],
    enabled: !valor && termo.length >= 2,
    queryFn: async () => (await clientsRepo.list(termo, clinicaId)).filter((c) => c.vinculado).slice(0, 20),
  });

  if (valor) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-bg p-3">
        <UserRound className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0 flex-1 truncate font-semibold text-ink">{valor.nome}</span>
        {!travada && (
          <Button size="sm" variant="text" onClick={() => onChange(null)}>
            {t('orcamento.trocarCliente')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div>
      <Input
        label={t('orcamento.cliente')}
        placeholder={t('orcamento.buscarCliente')}
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        leftIcon={<Search className="h-4 w-4" />}
        error={erro}
        hint={termo.length < 2 ? t('orcamento.buscarClienteDica') : undefined}
      />
      {termo.length >= 2 && (
        <ul className="mt-2 divide-y divide-divider rounded-xl border border-divider">
          {achadas.length === 0 ? (
            <li className="p-3 text-sm text-ink-muted">{isFetching ? t('comum.loading') : t('orcamento.clienteNaoAchada')}</li>
          ) : (
            achadas.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className="press flex w-full flex-col px-3 py-2 text-left hover:bg-bg"
                  onClick={() => onChange({ id: c.id, nome: c.nomeCompleto })}
                >
                  <span className="font-semibold text-ink">{c.nomeCompleto}</span>
                  {(c.telefone || c.email) && (
                    <span className="num text-sm text-ink-muted">{c.telefone ? mascaraTelefone(c.telefone) : c.email}</span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
