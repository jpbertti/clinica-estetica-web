// Orientações de um atendimento (14.4): o que a cliente já recebeu (sozinho, na
// conclusão, ou à mão) e "Enviar orientações", com outro modelo ou o texto
// ajustado. Envia a profissional do atendimento ou o admin, depois de concluído.
import { useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCheck, Printer, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import { appointmentsRepo } from '@/repositories/appointments';
import { orientacoesRepo } from '@/repositories/orientacoes';
import { productsRepo } from '@/repositories/products';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { SecaoForm } from '@/components/common/SecaoForm';
import { Loading } from '@/components/common/Loading';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { LeituraOrientacao } from '@/features/orientacoes/LeituraOrientacao';
import { OrientacaoPrint } from '@/features/orientacoes/OrientacaoPrint';
import { ProdutosCasaEditor } from '@/features/orientacoes/ProdutosCasaEditor';
import {
  LIMITES,
  modeloDoServico,
  type ModeloOrientacao,
  type OrientacaoEnviada,
  type ProdutoCasa,
} from '@/features/orientacoes/orientacoes';
import type { AppointmentModel } from '@/types/models';
import { useT, useI18n } from '@/i18n';
import { humanizeError } from '@/lib/errors';

export default function OrientacoesAtendimentoPage() {
  const { id: clienteId = '', agendamentoId = '' } = useParams<{ id: string; agendamentoId: string }>();
  const t = useT();
  const base = useLocation().pathname.startsWith('/profissional') ? '/profissional' : '/admin';
  const clinicaId = useAuth((s) => s.clinicaAtivaId);
  const voltar = `${base}/clientes/${clienteId}?tab=orientacoes`;

  const { data, isLoading } = useQuery({
    queryKey: ['orientacoes', 'atendimento', agendamentoId],
    enabled: !!clinicaId && !!agendamentoId,
    queryFn: async () => {
      const cId = clinicaId as string;
      const [appt, enviadas, modelos, produtos] = await Promise.all([
        appointmentsRepo.getById(agendamentoId),
        orientacoesRepo.doAgendamento(agendamentoId),
        orientacoesRepo.modelos(cId),
        productsRepo.list(cId, true).catch(() => []),
      ]);
      return { appt, enviadas, modelos, catalogo: produtos.map((p) => ({ id: p.id, nome: p.nome })) };
    },
  });

  if (isLoading || !data) return <Loading variant="formulario" linhas={3} />;
  if (!data.appt) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <PageHeader back={voltar} title={t('orientacoes.atendimentoTitulo')} />
        <p className="text-ink-muted">{t('orientacoes.atendimentoNaoEncontrado')}</p>
      </div>
    );
  }
  return <Conteudo appt={data.appt} enviadas={data.enviadas} modelos={data.modelos} catalogo={data.catalogo} voltar={voltar} />;
}

function Conteudo({
  appt,
  enviadas,
  modelos,
  catalogo,
  voltar,
}: {
  appt: AppointmentModel;
  enviadas: OrientacaoEnviada[];
  modelos: ModeloOrientacao[];
  catalogo: { id: string; nome: string }[];
  voltar: string;
}) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const userId = useAuth((s) => s.userId);
  const isAdmin = useAuth((s) => s.isAdmin());
  const [imprimir, setImprimir] = useState<OrientacaoEnviada | null>(null);
  const podeEnviar = isAdmin || appt.profissionalId === userId;
  const concluido = appt.status === 'concluido';
  const quando = (iso: string) =>
    new Date(iso).toLocaleString(lang, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const dia = new Date(appt.dataHora).toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' });

  const imprimirAgora = (o: OrientacaoEnviada) => {
    setImprimir(o);
    requestAnimationFrame(() => window.print());
  };

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHeader
        back={voltar}
        title={t('orientacoes.atendimentoTitulo')}
        subtitle={[appt.clienteNome, appt.servicoNome, dia].filter(Boolean).join(' · ')}
      />

      <div className="flex flex-col gap-8">
        <SecaoForm eyebrow={t('orientacoes.eyebrowEnviadas')} titulo={t('orientacoes.enviadasTitulo')}>
          {enviadas.length === 0 ? (
            <p className="rounded-2xl bg-bg-card p-4 text-ink-muted shadow-card">
              {concluido ? t('orientacoes.nenhumaEnviada') : t('orientacoes.aindaNaoConcluido')}
            </p>
          ) : (
            <ul className="flex flex-col gap-4">
              {enviadas.map((o) => (
                <li key={o.id} className="rounded-2xl bg-bg-card p-4 shadow-card sm:p-6">
                  <LeituraOrientacao
                    como="h3"
                    titulo={o.titulo}
                    meta={[
                      t(o.origem === 'manual' ? 'orientacoes.origemManual' : 'orientacoes.origemAutomatico', { quando: quando(o.criadoEm) }),
                      o.email ? t('orientacoes.comEmail') : null,
                    ].filter(Boolean).join(' · ')}
                    texto={o.texto}
                    produtos={o.produtos}
                  />
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-divider pt-4">
                    <span className="inline-flex items-center gap-1 text-sm text-ink-muted">
                      {o.lidaEm ? (
                        <>
                          <CheckCheck className="h-4 w-4 text-primary" aria-hidden />
                          {t('orientacoes.lidaEm', { quando: quando(o.lidaEm) })}
                        </>
                      ) : (
                        t('orientacoes.naoLida')
                      )}
                    </span>
                    <Button variant="outline" leftIcon={<Printer className="h-4 w-4" />} onClick={() => imprimirAgora(o)}>
                      {t('orientacoes.imprimir')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </SecaoForm>

        {concluido && podeEnviar && (
          <EnviarOrientacoes appt={appt} modelos={modelos} catalogo={catalogo} jaEnviou={enviadas.length > 0} />
        )}
        {!concluido && <p className="text-sm text-ink-muted">{t('orientacoes.aindaNaoConcluidoEnviar')}</p>}
      </div>

      {imprimir && <OrientacaoPrint o={imprimir} clienteNome={appt.clienteNome} />}
    </div>
  );
}

function EnviarOrientacoes({
  appt,
  modelos,
  catalogo,
  jaEnviou,
}: {
  appt: AppointmentModel;
  modelos: ModeloOrientacao[];
  catalogo: { id: string; nome: string }[];
  jaEnviou: boolean;
}) {
  const t = useT();
  const qc = useQueryClient();
  const ativos = modelos.filter((m) => m.ativo);
  const sugerido = modeloDoServico(ativos, appt.servicoId) ?? ativos[0] ?? null;
  const [modeloId, setModeloId] = useState<string>(sugerido?.id ?? '');
  const [titulo, setTitulo] = useState(sugerido?.titulo ?? '');
  const [texto, setTexto] = useState(sugerido?.texto ?? '');
  const [produtos, setProdutos] = useState<ProdutoCasa[]>(sugerido?.produtos ?? []);
  const [enviando, setEnviando] = useState(false);

  const escolher = (id: string) => {
    setModeloId(id);
    const m = ativos.find((x) => x.id === id);
    if (m) {
      setTitulo(m.titulo);
      setTexto(m.texto);
      setProdutos(m.produtos);
    }
  };

  const enviar = async () => {
    if (!titulo.trim()) { toast.error(t('orientacoes.erro.titulo')); return; }
    if (!texto.trim()) { toast.error(t('orientacoes.erro.texto')); return; }
    setEnviando(true);
    try {
      await orientacoesRepo.enviar(appt.id, modeloId || null, titulo, texto, produtos);
      toast.success(t('orientacoes.enviadas'));
      await qc.invalidateQueries({ queryKey: ['orientacoes'] });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      toast.error(humanizeError(e, t('orientacoes.erroEnviar')));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <SecaoForm
      eyebrow={t('orientacoes.eyebrowEnviar')}
      titulo={jaEnviou ? t('orientacoes.enviarDeNovo') : t('orientacoes.enviarTitulo')}
      apoio={t('orientacoes.enviarDica')}
    >
      <div className="flex flex-col gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
        {ativos.length > 0 && (
          <label className="block">
            <span className="label">{t('orientacoes.modeloLabel')}</span>
            <select className="input-field" value={modeloId} onChange={(e) => escolher(e.target.value)}>
              <option value="">{t('orientacoes.semModelo')}</option>
              {ativos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.titulo}
                </option>
              ))}
            </select>
          </label>
        )}
        <Input label={t('orientacoes.tituloLabel')} value={titulo} maxLength={LIMITES.titulo} onChange={(e) => setTitulo(e.target.value)} />
        <label className="block">
          <span className="label">{t('orientacoes.textoLabel')}</span>
          <textarea
            rows={10}
            className="input-field leading-relaxed"
            value={texto}
            maxLength={LIMITES.texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
        <div>
          <p className="label">{t('orientacoes.paraCasa')}</p>
          <ProdutosCasaEditor produtos={produtos} onChange={setProdutos} catalogo={catalogo} />
        </div>
        <div className="flex justify-end">
          <Button leftIcon={<Send className="h-4 w-4" />} loading={enviando} onClick={enviar}>
            {t('orientacoes.enviarBotao')}
          </Button>
        </div>
      </div>
    </SecaoForm>
  );
}
