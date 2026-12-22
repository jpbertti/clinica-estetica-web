// O cupom (item 12.8): situação, regras, os totais (usos, desconto dado e
// faturado com o cupom), a divulgação (copiar código, copiar link da clínica
// com o código e enviar no WhatsApp) e a lista de usos. Desativar e ativar
// mantêm o histórico; excluir só sem uso.
import { useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Power, TicketPercent, Trash2 } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useAuth } from '@/stores/auth';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { servicesRepo } from '@/repositories/services';
import { packagesRepo } from '@/repositories/packages';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { ConfirmDialog } from '@/components/dialogs/ConfirmDialog';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { hojeLocal } from '@/features/financeiro/despesas';
import {
  TOM_SITUACAO_CUPOM,
  abaDoCupom,
  contagemUsos,
  linkDoCupom,
  preencher,
  situacaoCupom,
  textoDesconto,
} from '@/features/cuponsClinica/cupons';
import { humanizeError } from '@/lib/errors';
import { dataBR, dataHoraBR, moeda } from '@/utils/format';
import { useI18n, useT } from '@/i18n';

const Copiar = iconeSistema('copiar');
const CopiarLink = iconeSistema('copiar-link');
const Lapis = iconeSistema('lapis');

export default function AdminCupomPage() {
  const navigate = useNavigate();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const { id = '' } = useParams<{ id: string }>();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const qc = useQueryClient();
  const clinica = useAuth((s) => s.clinicasAcessiveis.find((c) => c.clinicaId === s.clinicaAtivaId));
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [perguntaExcluir, setPerguntaExcluir] = useState(false);
  const hoje = hojeLocal();

  const { data: c, isLoading } = useQuery({
    queryKey: ['cuponsClinica', 'detalhe', id],
    enabled: !!id,
    queryFn: () => cuponsClinicaRepo.obter(id),
  });
  const { data: usos = [] } = useQuery({
    queryKey: ['cuponsClinica', 'usos', id],
    enabled: !!id,
    queryFn: () => cuponsClinicaRepo.usos(id),
  });
  const { data: servicos = [] } = useQuery({
    queryKey: ['cuponsClinica', 'servicos', c?.clinicaId],
    enabled: !!c?.servicosIds,
    queryFn: () => servicesRepo.listAll(c?.clinicaId as string),
  });
  const { data: pacotes = [] } = useQuery({
    queryKey: ['cuponsClinica', 'pacotes', c?.clinicaId],
    enabled: !!c?.pacotesIds,
    queryFn: () => packagesRepo.listTemplates(c?.clinicaId as string, false),
  });

  if (isLoading) return <Loading variant="detalhe" linhas={4} />;
  if (!c) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={() => navigate(`${base}/cupons`)} title={t('cupomClinica.titulo')} />
        <EmptyState icon={<TicketPercent className="h-6 w-6" />} title={t('cupomClinica.naoEncontrado')} />
      </div>
    );
  }

  const situacao = situacaoCupom(c, c.usos, hoje);
  const divulga = abaDoCupom(situacao) === 'ativos';
  const link = clinica?.slug ? linkDoCupom(window.location.origin, clinica.slug, c.codigo) : null;
  const nomesServicos = c.servicosIds
    ? c.servicosIds.map((sid) => servicos.find((s) => s.id === sid)?.nome).filter(Boolean).join(', ')
    : t('cupomClinica.todosServicos');
  const nomesPacotes = c.pacotesIds
    ? c.pacotesIds.map((pid) => pacotes.find((p) => p.id === pid)?.titulo).filter(Boolean).join(', ')
    : t('cupomClinica.todosPacotes');

  // Controle de usos: onde foram usados, devolvidos e quanto resta do limite.
  const contagem = contagemUsos(usos, c.maxUsos);
  const detalheUsos = [
    t('cupomClinica.usosOnde', { avulso: contagem.avulso, pacote: contagem.pacote }),
    contagem.restam != null && t(contagem.restam === 1 ? 'cupomClinica.restaUm' : 'cupomClinica.restamN', { n: contagem.restam }),
    contagem.devolvidos > 0 &&
      t(contagem.devolvidos === 1 ? 'cupomClinica.devolvidoUm' : 'cupomClinica.devolvidosN', { n: contagem.devolvidos }),
  ].filter(Boolean);

  const recarregar = () => qc.invalidateQueries({ queryKey: ['cuponsClinica'] });

  const copiar = async (texto: string, aviso: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success(aviso);
    } catch {
      toast.error(t('checkout.copyError'));
    }
  };

  const enviarWhatsApp = () => {
    const texto = preencher(t('cupomClinica.whatsTexto'), {
      clinica: clinica?.nome ?? '',
      codigo: c.codigo,
      desconto: textoDesconto(c.tipo, c.valor),
      validade: c.fim ? ` ${t('cupomClinica.ate', { data: dataBR(c.fim, lang) })}` : '',
      link: link ?? '',
    });
    window.open(`https://wa.me/?text=${encodeURIComponent(texto)}`, '_blank', 'noopener,noreferrer');
  };

  const alternarAtivo = async () => {
    setOcupado('ativo');
    try {
      await cuponsClinicaRepo.definirAtivo(c, !c.ativo);
      toast.success(t(c.ativo ? 'cupomClinica.desativado' : 'cupomClinica.ativado'));
      await recarregar();
    } catch (e) {
      toast.error(humanizeError(e, t('cupomClinica.erroSalvar')));
    } finally {
      setOcupado(null);
    }
  };

  const excluir = async () => {
    setOcupado('excluir');
    try {
      await cuponsClinicaRepo.excluir(c.id);
      toast.success(t('cupomClinica.excluido'));
      await recarregar();
      navigate(`${base}/cupons`, { replace: true });
    } catch (e) {
      toast.error(humanizeError(e, t('cupomClinica.erroExcluir')));
      setOcupado(null);
      setPerguntaExcluir(false);
    }
  };

  const limite = (n: number | null, um: string, varios: string, sem: string) =>
    n == null ? t(sem) : t(n === 1 ? um : varios, { n });

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={() => navigate(`${base}/cupons`)}
        title={t('cupomClinica.tituloDe', { codigo: c.codigo })}
        actions={
          <Button
            variant="outline"
            leftIcon={<Lapis />}
            onClick={() => navigate(`${base}/cupons/${c.id}/editar`)}
            aria-label={t('cupomClinica.editar')}
          >
            <span className="hidden sm:inline">{t('cupomClinica.editar')}</span>
          </Button>
        }
      />

      <div className="flex flex-col gap-6">
        <section className="rounded-2xl bg-bg-card p-4 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TOM_SITUACAO_CUPOM[situacao]}>{t(`cupomClinica.situacao.${situacao}`)}</Badge>
            <span className="num font-display text-xl font-bold text-primary">
              {t('cupomClinica.descontoDe', { desconto: textoDesconto(c.tipo, c.valor) })}
            </span>
          </div>
          {c.descricao && <p className="mt-2 text-sm text-ink-muted">{c.descricao}</p>}
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="eyebrow-sm">{t('cupomClinica.validade')}</dt>
              <dd className="num text-ink">
                {c.fim
                  ? t('cupomClinica.periodo', { de: dataBR(c.inicio, lang), ate: dataBR(c.fim, lang) })
                  : t('cupomClinica.aPartirDe', { data: dataBR(c.inicio, lang) })}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('cupomClinica.limites')}</dt>
              <dd className="text-ink">
                {limite(c.maxUsos, 'cupomClinica.limiteTotalUm', 'cupomClinica.limiteTotalN', 'cupomClinica.semLimiteTotal')}
                {' · '}
                {limite(c.maxPorCliente, 'cupomClinica.limiteClienteUm', 'cupomClinica.limiteClienteN', 'cupomClinica.semLimiteCliente')}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('cupomClinica.onde')}</dt>
              <dd className="text-ink">
                {c.valeAvulso && <span className="block">{nomesServicos}</span>}
                {c.valePacote && <span className="block">{nomesPacotes}</span>}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('cupomClinica.quem')}</dt>
              <dd className="text-ink">
                {c.clienteNome ?? t('cupomClinica.todasClientes')}
                {c.primeiraVisita && <span className="text-ink-muted"> · {t('cupomClinica.soPrimeiraVisita')}</span>}
              </dd>
            </div>
            <div>
              <dt className="eyebrow-sm">{t('cupomClinica.criadoRotulo')}</dt>
              <dd className="num text-ink">
                {dataHoraBR(c.criadoEm)}
                {c.criadoPorNome && <span className="text-ink-muted"> · {c.criadoPorNome}</span>}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2 border-t border-divider pt-4">
            {divulga && (
              <Button leftIcon={<WhatsAppIcon className="h-4 w-4" />} onClick={enviarWhatsApp}>
                {t('cupomClinica.enviarWhatsapp')}
              </Button>
            )}
            {divulga && (
              <Button variant="outline" leftIcon={<Copiar />} onClick={() => copiar(c.codigo, t('cupomClinica.codigoCopiado'))}>
                {t('cupomClinica.copiarCodigo')}
              </Button>
            )}
            {divulga && link && (
              <Button variant="outline" leftIcon={<CopiarLink />} onClick={() => copiar(link, t('cupomClinica.linkCopiado'))}>
                {t('cupomClinica.copiarLink')}
              </Button>
            )}
            <Button variant="text" leftIcon={<Power className="h-4 w-4" />} loading={ocupado === 'ativo'} onClick={alternarAtivo}>
              {t(c.ativo ? 'cupomClinica.desativar' : 'cupomClinica.ativar')}
            </Button>
            {c.usos === 0 && (
              <Button variant="text" className="text-status-error" leftIcon={<Trash2 className="h-4 w-4" />} onClick={() => setPerguntaExcluir(true)}>
                {t('cupomClinica.excluir')}
              </Button>
            )}
          </div>
        </section>

        <section aria-label={t('cupomClinica.resultado')} className="grid grid-cols-3 gap-3">
          {[
            {
              rotulo: t('cupomClinica.usos'),
              valor: c.maxUsos != null ? t('cupomClinica.usosDe', { n: c.usos, max: c.maxUsos }) : String(c.usos),
              detalhe: detalheUsos,
            },
            { rotulo: t('cupomClinica.descontoDado'), valor: moeda(c.descontoDado), detalhe: [] },
            { rotulo: t('cupomClinica.faturado'), valor: moeda(c.faturado), detalhe: [] },
          ].map((k) => (
            <div key={k.rotulo} className="rounded-2xl bg-bg-card p-4 shadow-card">
              <p className="eyebrow-sm">{k.rotulo}</p>
              <p className="num mt-1 font-display text-xl font-bold text-primary">{k.valor}</p>
              {k.detalhe.map((d) => (
                <p key={String(d)} className="num mt-1 text-xs text-ink-muted">
                  {d}
                </p>
              ))}
            </div>
          ))}
        </section>

        <section>
          <h2 className="mb-3 font-display text-xl font-bold text-primary">{t('cupomClinica.historico')}</h2>
          <div className="rounded-2xl bg-bg-card p-4 shadow-card">
            {usos.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-muted">{t('cupomClinica.semUsos')}</p>
            ) : (
              <ul className="divide-y divide-divider">
                {usos.map((u) => (
                  <li key={u.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{u.clienteNome}</p>
                      <p className="num truncate text-sm text-ink-muted">
                        {u.pacoteContratadoId ? t('cupomClinica.usoPacote', { nome: u.servicoNome }) : u.servicoNome}
                        {u.dataHora && ` · ${dataHoraBR(u.dataHora)}`}
                      </p>
                      {u.devolvidoMotivo && (
                        <Badge tone="neutral" className="mt-1">
                          {t(`cupomClinica.devolvido.${u.devolvidoMotivo}`)}
                        </Badge>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <p className={u.devolvidoMotivo ? 'num text-sm text-ink-muted line-through' : 'num font-semibold text-ink'}>
                        -{moeda(u.desconto)}
                      </p>
                      <p className="num text-xs text-ink-muted">{t('cupomClinica.de', { valor: moeda(u.valorOriginal) })}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={perguntaExcluir}
        variant="danger"
        title={t('cupomClinica.excluirTitulo')}
        message={t('cupomClinica.excluirTexto', { codigo: c.codigo })}
        confirmLabel={t('cupomClinica.excluir')}
        loading={ocupado === 'excluir'}
        onConfirm={excluir}
        onCancel={() => setPerguntaExcluir(false)}
      />
    </div>
  );
}
