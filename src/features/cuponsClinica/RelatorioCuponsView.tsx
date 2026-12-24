// Relatório "Cupons" (12.8): usos no período em destaque, os serviços e
// pacotes que mais saíram com cupom, o resultado de cada cupom e a lista de
// quem usou, com a data do uso e a do atendimento.
import { EmptyState } from '@/components/common/EmptyState';
import { Destaque, Secao, Taxa } from '@/features/relatorios/RelatorioUI';
import { dataCurta, dataHoraCurta, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';
import type { RelatorioCupons } from './relatorio';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Cupom = iconeSistema('cupom');

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

export function RelatorioCuponsView({ relatorio }: { relatorio: RelatorioCupons | null }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  if (!relatorio || relatorio.usos === 0) return <EmptyState icon={<Cupom />} title={t('cupomClinica.rel.vazio')} />;
  const r = relatorio;
  const nUsos = (n: number) => t(n === 1 ? 'cupomClinica.rel.usoUm' : 'cupomClinica.rel.usosN', { n });

  return (
    <div className="flex flex-col gap-8">
      <Destaque
        label={t('cupomClinica.rel.usos')}
        value={String(r.usos)}
        partes={[
          { label: t('cupomClinica.rel.clientes'), value: String(r.clientes) },
          { label: t('cupomClinica.descontoDado'), value: moeda(r.desconto) },
          { label: t('cupomClinica.rel.vendido'), value: moeda(r.vendido) },
        ]}
      />

      <Secao eyebrow={t('cupomClinica.rel.maisEyebrow')} titulo={t('cupomClinica.rel.maisTitulo')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {r.maisAgendados.map((i) => (
            <Taxa
              key={`${i.tipo}:${i.nome}`}
              nome={i.tipo === 'pacote' ? t('cupomClinica.usoPacote', { nome: i.nome }) : i.nome}
              detalhe={`${nUsos(i.usos)} · ${t('cupomClinica.descontoDe', { desconto: moeda(i.desconto) })}`}
              pct={pct(i.usos, r.usos)}
              cor="bg-primary"
            />
          ))}
        </ul>
      </Secao>

      <Secao eyebrow={t('cupomClinica.rel.porCupomEyebrow')} titulo={t('cupomClinica.rel.porCupomTitulo')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {r.porCupom.map((c) => (
            <Taxa
              key={c.codigo}
              nome={c.codigo}
              detalhe={t('cupomClinica.rel.linhaCupom', { usos: nUsos(c.usos), clientes: t(c.clientes === 1 ? 'cupomClinica.rel.clienteUm' : 'cupomClinica.rel.clientesN', { n: c.clientes }), desconto: moeda(c.desconto) })}
              pct={pct(c.usos, r.usos)}
              cor="bg-accent"
            />
          ))}
        </ul>
      </Secao>

      <Secao eyebrow={t('cupomClinica.rel.quemEyebrow')} titulo={t('cupomClinica.rel.quemTitulo')}>
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
          {r.quemUsou.map((u) => (
            <li key={u.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-display text-lg font-bold leading-snug text-primary">{u.clienteNome}</span>
                  <span className="block text-sm text-ink-muted">
                    {u.codigo} · {u.pacoteContratadoId ? t('cupomClinica.usoPacote', { nome: u.servicoNome }) : u.servicoNome}
                  </span>
                  <span className="block text-sm text-ink-muted">
                    {t('cupomClinica.rel.usadoEm', { data: dataCurta(u.criadoEm, lang) })}
                    {u.agendamentoId && u.dataHora && ` · ${t('cupomClinica.rel.atendimento', { data: dataHoraCurta(u.dataHora, lang) })}`}
                  </span>
                </span>
                <span className="num shrink-0 text-base font-semibold text-ink">−{moeda(u.desconto)}</span>
              </div>
            </li>
          ))}
        </ul>
        {r.devolvidos > 0 && (
          <p className="mt-2 text-sm text-ink-muted">
            {t(r.devolvidos === 1 ? 'cupomClinica.rel.devolvidoUm' : 'cupomClinica.rel.devolvidosN', { n: r.devolvidos })}
          </p>
        )}
      </Secao>
    </div>
  );
}
