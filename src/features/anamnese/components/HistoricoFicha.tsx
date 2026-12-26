import { useQuery } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { anamneseRepo } from '@/repositories';
import { SecaoForm } from '@/components/common/SecaoForm';
import { dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import type { FichaSchema } from '../schema/types';
import { mudancasDaFicha } from '../utils/formatarResposta';

/** O que a ficha dizia antes de cada alteração (P-09). Sem alteração, nada aparece. */
export function HistoricoFicha({
  fichaId,
  schema,
  atuais,
}: {
  fichaId: string;
  schema: FichaSchema;
  /** Respostas salvas hoje: o "depois" da alteração mais recente. */
  atuais: Record<string, unknown>;
}) {
  const t = useT();
  const { data: versoes = [], isError } = useQuery({
    ...DE_APOIO,
    // As respostas de hoje entram na chave: salvar de novo busca a versão nova.
    queryKey: ['anamnese', 'versoes', fichaId, atuais],
    queryFn: () => anamneseRepo.listarVersoes(fichaId),
  });

  if (isError) return <p className="text-sm text-status-error">{t('anamnese.historicoErro')}</p>;
  if (!versoes.length) return null;

  return (
    <SecaoForm eyebrow={t('anamnese.historicoEyebrow')} titulo={t('anamnese.historicoTitulo')} apoio={t('anamnese.historicoApoio')}>
      <ol className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        {versoes.map((v, i) => {
          const depois = i === 0 ? atuais : versoes[i - 1].respostas;
          return (
            <li key={v.id} className="p-4">
              <p className="text-sm font-semibold text-ink">
                {dataHoraBR(v.alteradoEm)} · {v.alteradoPorNome ?? t('comum.naoInformado')}
              </p>
              <ul className="mt-2 space-y-1 text-sm text-ink">
                {mudancasDaFicha(schema, v.respostas, depois).map((m, j) => (
                  <li key={j}>
                    <span className="font-medium">{m.campo}</span>: {t('anamnese.historicoDe')} “{m.antes}” {t('anamnese.historicoPara')} “{m.depois}”
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </SecaoForm>
  );
}
