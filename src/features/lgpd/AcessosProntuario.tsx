// Aba "Acessos" na ficha da cliente (admin): quem da equipe abriu ou mudou o
// prontuário, e quando. LGPD, fase 4, item 4.3.
import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { auditoriaAcessoRepo, type AcessoProntuario } from '@/repositories/auditoriaAcesso';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { dataHoraBR } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const VazioFichasAdmin = iconeSistema('vazio-fichas-admin');

export function AcessosProntuario({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const [lista, setLista] = useState<AcessoProntuario[] | null>(null);
  const [erro, setErro] = useState<unknown>(null);

  useEffect(() => {
    let vivo = true;
    setLista(null);
    setErro(null);
    auditoriaAcessoRepo
      .listar(clinicaId, clienteId)
      .then((l) => vivo && setLista(l))
      .catch((e) => vivo && setErro(e ?? new Error('erro')));
    return () => {
      vivo = false;
    };
  }, [clinicaId, clienteId]);

  if (erro) return <p className="text-sm text-status-error">{humanizeError(erro, t('acessos.erro'))}</p>;
  if (!lista) return <Loading />;

  return (
    <section>
      <p className="mb-4 flex items-start gap-2 text-sm text-ink-muted">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        {t('acessos.aviso')}
      </p>
      {lista.length === 0 ? (
        <EmptyState icon={<VazioFichasAdmin />} title={t('acessos.vazio')} />
      ) : (
        <ul className="divide-y divide-divider rounded-2xl bg-bg-card px-4 shadow-card">
          {lista.map((a, i) => (
            <li key={`${a.criadoEm}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-3 text-sm">
              <span className="num w-36 shrink-0 text-ink-muted">{dataHoraBR(a.criadoEm)}</span>
              <span className="font-semibold text-ink">{a.usuarioNome ?? t('acessos.desconhecido')}</span>
              <span className="text-ink">
                {t(`acessos.acao.${a.acao}`)} {t(`acessos.recurso.${a.recurso}`)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
