// Aba "Linha do tempo" da ficha da cliente (item 11.3, PR C): anamnese, termos,
// evoluções e fotos em ordem de data, com filtro por tipo. Cada item abre a sua página.
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { ChevronRight, FileSignature, FileText, History } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import type { FichaAnamneseModel, FotoSessaoModel, TermoAssinadoModel } from '@/types/models';
import { evolucoesRepo } from '@/repositories';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { FiltroChips } from '@/components/common/ItemCard';
import { EmptyState } from '@/components/common/EmptyState';
import { Loading } from '@/components/common/Loading';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import { dose } from '@/features/evolucao/evolucao';
import {
  agruparPorMes,
  contarPorTipo,
  filtrarLinha,
  montarLinhaDoTempo,
  nomeDoMes,
  TIPOS,
  type FiltroLinha,
  type ItemLinha,
  type TipoItem,
} from './linhaTempo';

const Evolucao = iconeSistema('minha-evolucao');
const VazioFotos = iconeSistema('vazio-fotos');

interface Props {
  clinicaId: string;
  clienteId: string;
  basePath: string;
  fichas: FichaAnamneseModel[];
  termos: TermoAssinadoModel[];
  fotos: FotoSessaoModel[];
}

const ICONE: Record<TipoItem, ReactNode> = {
  evolucao: <Evolucao className="h-4 w-4" />,
  foto: <VazioFotos className="h-4 w-4" />,
  anamnese: <FileText className="h-4 w-4" />,
  termo: <FileSignature className="h-4 w-4" />,
};

export function LinhaDoTempo({ clinicaId, clienteId, basePath, fichas, termos, fotos }: Props) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const [filtro, setFiltro] = useState<FiltroLinha>('todos');
  // Mesma consulta da aba Evoluções: trocar de aba não busca de novo.
  const q = useQuery({
    ...DE_APOIO,
    queryKey: ['evolucao', 'cliente', clinicaId, clienteId],
    queryFn: () => evolucoesRepo.daCliente(clinicaId, clienteId),
  });

  const itens = useMemo(
    () => montarLinhaDoTempo({ fichas, termos, fotos, evolucoes: q.data ?? [] }),
    [fichas, termos, fotos, q.data],
  );

  if (q.isLoading) return <Loading variant="lista" linhas={4} />;
  if (!itens.length) {
    return (
      <EmptyState
        icon={<History />}
        title={q.isError ? humanizeError(q.error, t('evolucao.loadError')) : t('linhaTempo.vazio')}
        description={q.isError ? undefined : t('linhaTempo.vazioDesc')}
      />
    );
  }

  const n = contarPorTipo(itens);
  const opcoes = [
    { key: 'todos' as const, label: t('linhaTempo.todos') },
    // Só os tipos que a cliente tem.
    ...TIPOS.filter((tipo) => n[tipo] > 0).map((tipo) => ({ key: tipo, label: `${t(`linhaTempo.filtro.${tipo}`)} · ${n[tipo]}` })),
  ];
  const grupos = agruparPorMes(filtrarLinha(itens, filtro));

  const abrir = (item: ItemLinha) => {
    if (item.tipo === 'evolucao') {
      if (item.evolucao.agendamentoId) navigate(`${basePath}/evolucao/${item.evolucao.agendamentoId}`);
    } else if (item.tipo === 'foto') navigate(`${basePath}/foto/${item.id}`);
    else if (item.tipo === 'anamnese') navigate(`${basePath}/anamnese/${item.id}`);
    else navigate(`${basePath}/termo/${item.id}`);
  };

  return (
    <div className="space-y-6">
      {q.isError && <p className="text-sm text-status-error">{humanizeError(q.error, t('evolucao.loadError'))}</p>}
      <FiltroChips opcoes={opcoes} valor={filtro} onChange={setFiltro} />

      {grupos.map((g) => (
        <section key={g.mes || 'sem-data'}>
          <p className="eyebrow mb-3">{g.mes ? nomeDoMes(g.mes, lang) : t('linhaTempo.semData')}</p>
          <ol className="relative space-y-3 border-l border-divider pl-6">
            {g.itens.map((item) => (
              <li key={`${item.tipo}-${item.id}`} className="relative">
                <span
                  aria-hidden
                  className="absolute -left-[2.3rem] top-4 flex h-7 w-7 items-center justify-center rounded-full border border-divider bg-bg-card text-primary"
                >
                  {ICONE[item.tipo]}
                </span>
                <button type="button" onClick={() => abrir(item)} className="w-full text-left">
                  <Card className="flex items-start gap-3 transition-colors hover:bg-bg">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-accent">{t(`linhaTempo.rotulo.${item.tipo}`)}</p>
                      <Conteudo item={item} />
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-ink-muted" aria-hidden />
                  </Card>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

const quando = (data: string) => (/^\d{4}-\d{2}-\d{2}$/.test(data) ? dataBR(data) : dataHoraBR(data));

function Linha({ titulo, detalhe, selo }: { titulo: string; detalhe: string; selo?: ReactNode }) {
  return (
    <>
      <div className="flex items-center gap-2">
        <p className="min-w-0 truncate font-semibold text-ink">{titulo}</p>
        {selo}
      </div>
      <p className="text-sm text-ink-muted">{detalhe}</p>
    </>
  );
}

function Conteudo({ item }: { item: ItemLinha }) {
  const t = useT();
  switch (item.tipo) {
    case 'evolucao': {
      const ev = item.evolucao;
      return (
        <>
          <Linha
            titulo={ev.servicoNome ?? t('comum.atendimento')}
            detalhe={[quando(item.data), ev.profissionalNome].filter(Boolean).join(' · ')}
          />
          {ev.procedimento && <p className="mt-1 line-clamp-2 text-sm text-ink">{ev.procedimento}</p>}
          {ev.produtos.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-sm text-ink">
              {ev.produtos.map((p, i) => (
                <li key={i} className="break-words">
                  <span className="font-semibold">{p.produto}</span>
                  {[p.lote && `${t('evolucao.lote')} ${p.lote}`, dose(p)].filter(Boolean).map((x) => ` · ${x}`).join('')}
                </li>
              ))}
            </ul>
          )}
          {ev.adendos.map((a) => (
            <div key={a.id} className="mt-2 border-l-2 border-accent pl-3">
              <p className="line-clamp-3 whitespace-pre-line text-sm text-ink">{a.texto}</p>
              <p className="text-xs text-ink-muted">
                {[t('linhaTempo.adendo'), a.autorNome, dataHoraBR(a.criadoEm)].filter(Boolean).join(' · ')}
              </p>
            </div>
          ))}
        </>
      );
    }
    case 'foto': {
      const s = item.sessao;
      const arquivos = s.arquivos ?? [];
      const comUrl = arquivos.filter((a) => a.url);
      return (
        <>
          <Linha
            titulo={s.titulo}
            detalhe={[
              quando(item.data),
              s.regiao,
              t('linhaTempo.fotosResumo', {
                antes: arquivos.filter((a) => a.momento === 'antes').length,
                depois: arquivos.filter((a) => a.momento === 'depois').length,
              }),
            ]
              .filter(Boolean)
              .join(' · ')}
          />
          {comUrl.length > 0 && (
            <div className="mt-2 flex gap-2">
              {comUrl.slice(0, 4).map((a) => (
                <img
                  key={a.id}
                  src={a.url as string}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-14 w-14 rounded-xl object-cover"
                />
              ))}
              {comUrl.length > 4 && (
                <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-soft-green text-sm font-semibold text-primary">
                  +{comUrl.length - 4}
                </span>
              )}
            </div>
          )}
        </>
      );
    }
    case 'anamnese': {
      const f = item.ficha;
      return (
        <Linha
          titulo={f.modeloNome ?? f.tipo}
          detalhe={[quando(item.data), f.servicoNome, f.profissionalNome].filter(Boolean).join(' · ')}
        />
      );
    }
    case 'termo': {
      const tm = item.termo;
      return (
        <Linha
          titulo={tm.titulo}
          detalhe={[quando(item.data), tm.assinanteNome].filter(Boolean).join(' · ')}
          selo={
            tm.invalidadoEm ? (
              <Badge tone="error" className="shrink-0">
                {t('linhaTempo.invalidado')}
              </Badge>
            ) : undefined
          }
        />
      );
    }
  }
}
