import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { fotosAntesDepoisRepo } from '@/repositories/fotosAntesDepois';
import { useAuth } from '@/stores/auth';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Card } from '@/components/ui/Card';
import { CampoBusca } from '@/components/ui/CampoBusca';
import { dataBR } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Fotos = iconeSistema('antes-depois-fotos');

/**
 * Fotos antes/depois (atalho das Configurações): as sessões de fotos de todos os
 * clientes da clínica ativa, das mais recentes. Tocar abre a sessão no perfil do
 * cliente, e o voltar da sessão traz de volta para cá.
 */
export default function AdminFotosPage() {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const [busca, setBusca] = useState('');

  const { data: sessoes = [], isLoading } = useQuery({
    queryKey: ['fotos-clinica', clinicaId],
    queryFn: () => fotosAntesDepoisRepo.listByClinic(clinicaId as string),
    enabled: !!clinicaId,
  });

  const termo = busca.trim().toLocaleLowerCase(lang);
  const lista = termo
    ? sessoes.filter((s) => (s.clienteNome ?? '').toLocaleLowerCase(lang).includes(termo))
    : sessoes;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader back="/admin/configuracoes" title={t('foto.todasTitulo')} subtitle={t('foto.todasSub')} />

      {isLoading ? (
        <Loading />
      ) : sessoes.length === 0 ? (
        <EmptyState icon={<Fotos />} title={t('foto.todasVazioTitulo')} description={t('foto.todasVazioDesc')} />
      ) : (
        <>
          <CampoBusca className="mb-4" placeholder={t('foto.buscarCliente')} value={busca} onChange={setBusca} />
          {lista.length === 0 ? (
            <p className="text-sm text-ink-muted">{t('foto.nenhumaBusca')}</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {lista.map((s) => {
                const arquivos = s.arquivos ?? [];
                const capa = arquivos.find((a) => a.url)?.url ?? null;
                const antes = arquivos.filter((a) => a.momento === 'antes').length;
                const depois = arquivos.filter((a) => a.momento === 'depois').length;
                return (
                  <Card key={s.id} className="p-0">
                    <button
                      type="button"
                      onClick={() => navigate(`/admin/clientes/${s.clienteId}/foto/${s.id}`, { state: { voltar: '/admin/fotos' } })}
                      className="flex w-full min-w-0 items-center gap-3 p-4 text-left"
                    >
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-soft-green">
                        {capa ? <img loading="lazy" decoding="async" src={capa} alt="" className="h-full w-full object-cover" /> : <Fotos />}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-display text-base font-bold text-primary">{s.clienteNome ?? t('foto.semCliente')}</span>
                        <span className="block truncate text-sm font-semibold text-ink">{s.titulo}</span>
                        <span className="block text-xs text-ink-muted">
                          {s.regiao ? `${s.regiao} · ` : ''}
                          {t('foto.antesDepoisContagem', { antes, depois })} · {dataBR(s.dataSessao ?? s.criadoEm, lang)}
                        </span>
                      </span>
                    </button>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
