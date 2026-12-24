// Cartão "Política de faltas" em Configurações › Taxas (item 13.2). Controlado:
// a página guarda o rascunho e salva junto com as taxas.
import { Link } from 'react-router-dom';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { SecaoForm } from '@/components/common/SecaoForm';
import { LinhaValor } from '@/components/common/LinhaValor';
import { LinhaInterruptor } from '@/components/common/LinhaInterruptor';
import { FiltroChips } from '@/components/common/ItemCard';
import { useT } from '@/i18n';
import type { PoliticaFaltas, TipoTaxa } from './faltas';

const Dinheiro = iconeSistema('dinheiro');
const Bloqueio = iconeSistema('calendario-cancelado');
const Taxa = iconeSistema('valor-livre');
const Relogio = iconeSistema('relogio');

export function PoliticaFaltasSecao({
  valor,
  onChange,
  prazoHoras,
  pagamentoOnline,
}: {
  valor: PoliticaFaltas;
  onChange: (p: PoliticaFaltas) => void;
  /** Prazo de cancelamento da seção acima, para o texto da taxa. */
  prazoHoras: number;
  /** Sem pagamento online o sinal não é pedido (o banco confere de novo). */
  pagamentoOnline: boolean;
}) {
  const t = useT();
  const mudar = (m: Partial<PoliticaFaltas>) => onChange({ ...valor, ...m });
  const lista = 'divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card';
  const inteiro = (v: number) => Math.trunc(v);

  return (
    <SecaoForm eyebrow={t('faltas.eyebrow')} titulo={t('faltas.titulo')} apoio={t('faltas.apoio')}>
      <ul className={lista}>
        <li>
          <LinhaInterruptor
            icone={<Dinheiro />}
            titulo={t('faltas.sinal')}
            descricao={t('faltas.sinalApoio')}
            ligado={valor.sinalAtivo}
            onToggle={() => mudar({ sinalAtivo: !valor.sinalAtivo })}
          />
          {valor.sinalAtivo && !pagamentoOnline && (
            <p className="px-4 pb-3 text-sm text-status-warning">
              {t('faltas.sinalSemOnline')}{' '}
              <Link to="/admin/configuracoes/pagamentos" className="font-semibold underline">
                {t('faltas.ligarOnline')}
              </Link>
            </p>
          )}
        </li>
        {valor.sinalAtivo && (
          <li>
            <LinhaValor
              titulo={t('faltas.aPartirDe')}
              apoio={t('faltas.aPartirDeSinal')}
              min={1}
              max={10}
              value={valor.sinalFaltas}
              onChange={(v) => mudar({ sinalFaltas: inteiro(v) })}
            />
          </li>
        )}
        <li>
          <LinhaInterruptor
            icone={<Bloqueio />}
            titulo={t('faltas.bloqueio')}
            descricao={t('faltas.bloqueioApoio')}
            ligado={valor.bloqueioAtivo}
            onToggle={() => mudar({ bloqueioAtivo: !valor.bloqueioAtivo })}
          />
        </li>
        {valor.bloqueioAtivo && (
          <li>
            <LinhaValor
              titulo={t('faltas.aPartirDe')}
              apoio={t('faltas.aPartirDeBloqueio')}
              min={1}
              max={10}
              value={valor.bloqueioFaltas}
              onChange={(v) => mudar({ bloqueioFaltas: inteiro(v) })}
            />
          </li>
        )}
        <li>
          <LinhaInterruptor
            icone={<Taxa />}
            titulo={t('faltas.taxa')}
            descricao={t('faltas.taxaApoio', { h: prazoHoras })}
            ligado={valor.taxaAtiva}
            onToggle={() => mudar({ taxaAtiva: !valor.taxaAtiva })}
          />
        </li>
        {valor.taxaAtiva && (
          <>
            <li className="flex flex-col gap-3 px-4 py-3 md:flex-row md:items-center">
              <span className="min-w-0 flex-1 font-semibold text-primary">{t('faltas.comoCobrar')}</span>
              <FiltroChips<TipoTaxa>
                opcoes={[
                  { key: 'percentual', label: t('faltas.percentual') },
                  { key: 'fixo', label: t('faltas.fixo') },
                ]}
                valor={valor.taxaTipo}
                onChange={(taxaTipo) => mudar({ taxaTipo })}
              />
            </li>
            <li>
              <LinhaValor
                titulo={t('faltas.valorTaxa')}
                apoio={t(valor.taxaTipo === 'percentual' ? 'faltas.valorTaxaPct' : 'faltas.valorTaxaFixo')}
                sufixo={valor.taxaTipo === 'percentual' ? '%' : 'R$'}
                min={0}
                max={valor.taxaTipo === 'percentual' ? 100 : 10000}
                step={valor.taxaTipo === 'percentual' ? 1 : 0.01}
                value={valor.taxaValor}
                onChange={(taxaValor) => mudar({ taxaValor })}
              />
            </li>
            <li>
              <LinhaInterruptor
                icone={<Relogio />}
                titulo={t('faltas.naFalta')}
                descricao={t('faltas.naFaltaApoio')}
                ligado={valor.taxaNaFalta}
                onToggle={() => mudar({ taxaNaFalta: !valor.taxaNaFalta })}
              />
            </li>
          </>
        )}
      </ul>
    </SecaoForm>
  );
}
