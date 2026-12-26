import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { CalendarDays, ClipboardList, Info, Sparkles, UserRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { anamneseRepo } from '@/repositories';
import { useAppConfig } from '@/stores/appConfig';
import { useAuth } from '@/stores/auth';
import { PageHeader } from '@/components/common/PageHeader';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { LinhaResumo } from '@/components/common/LinhaResumo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Spinner';
import { EmptyState } from '@/components/common/EmptyState';
import { getSchema, type FichaAudience } from '@/features/anamnese/schema';
import type { FichaSchema } from '@/features/anamnese/schema/types';
import { normalizeSchema, emptySchema } from '@/features/anamnese/schema/validate';
import { AnamneseForm } from '@/features/anamnese/components/AnamneseForm';
import { FichaPrint } from '@/features/anamnese/components/FichaPrint';
import { useAnamneseValues } from '@/features/anamnese/components/useAnamneseValues';
import { mergeRespostas, splitRespostas } from '@/features/anamnese/utils/audience';
import type { FichaAnamneseModel } from '@/types/models';
import { dataHoraCurta } from '@/utils/format';
import { useT, useI18n } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';
import { CuidarDoRascunho } from '@/components/common/CuidarDoRascunho';
import { useRascunho } from '@/hooks/useRascunho';

// O cliente só edita as seções de auto-relato.
const CLIENTE_AUDIENCES = new Set<FichaAudience>(['cliente']);
const NENHUMA = new Set<FichaAudience>();

export default function ClienteFichaPage() {
  const { fichaId = '' } = useParams<{ fichaId: string }>();
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const lang = useI18n((s) => s.lang);
  const { nomeComercial, logoUrl } = useAppConfig();
  const userNome = useAuth((s) => s.userNome);

  const [ficha, setFicha] = useState<FichaAnamneseModel | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  // Depois do atendimento a cliente só lê (P-09); o banco também recusa.
  const [fechada, setFechada] = useState(false);

  const [schema, setSchema] = useState<FichaSchema>(emptySchema());
  const { values, setField, reset } = useAnamneseValues(schema, {});

  const carregar = useEvento(() => {
    let cancel = false;
    (async () => {
      setLoading(true);
      try {
        const [f, jaFechada] = await Promise.all([
          anamneseRepo.getById(fichaId),
          anamneseRepo.fechada(fichaId).catch(() => false),
        ]);
        if (cancel) return;
        setFicha(f);
        setFechada(jaFechada);
        if (f) {
          const sc = f.schemaSnapshot
            ? normalizeSchema(f.schemaSnapshot, f.modeloNome ?? f.tipo)
            : getSchema(f.tipo === 'corporal' ? 'corporal' : 'facial');
          setSchema(sc);
          reset(mergeRespostas(f.respostasCliente, f.respostasProfissional));
        }
      } catch (e) {
        if (!cancel) falhou(e);
      } finally {
        if (!cancel) setLoading(false);
      }
    })();
    return () => { cancel = true; };
  });
  useEffect(() => carregar(), [fichaId, carregar]);

  const rascunho = useRascunho({
    tela: ficha && editing && !loading ? `minhaFicha:${fichaId}` : null,
    base: ficha ? mergeRespostas(ficha.respostasCliente, ficha.respostasProfissional) : {},
    valor: values,
    aplicar: reset,
  });

  const handleSave = async () => {
    if (!ficha) return;
    setSaving(true);
    try {
      // O cliente só pode gravar respostas_cliente (o banco também garante isso).
      const { cliente } = splitRespostas(schema, values);
      await anamneseRepo.update(fichaId, { respostasCliente: cliente });
      setFicha({ ...ficha, respostasCliente: cliente });
      toast.success(t('anamnese.saved'));
      rascunho.concluir();
      setEditing(false);
    } catch (e) {
      toast.error(humanizeError(e, t('modelos.saveError')));
    } finally {
      setSaving(false);
    }
  };

  // Desfaz o que foi digitado e volta ao modo leitura.
  const handleCancel = () => {
    rascunho.concluir();
    if (ficha) reset(mergeRespostas(ficha.respostasCliente, ficha.respostasProfissional));
    setEditing(false);
  };

  const titulo = ficha ? `${t('agendamentoDetalhe.formPrefix')}${ficha.modeloNome ?? ficha.tipo}` : t('appCliente.fichas.title');
  const quando = ficha ? ficha.dataHora ?? ficha.criadoEm : null;

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={titulo} className="mb-0" />

        {loading ? (
          <div className="space-y-4 py-6">
            <Skeleton className="h-48 w-full rounded-2xl" />
            <Skeleton className="h-64 w-full rounded-2xl" />
          </div>
        ) : !ficha ? (
          <div className="py-6">
            <EmptyState icon={<ClipboardList />} title={t('anamnese.notFound')} />
          </div>
        ) : (
          <div className="space-y-8 py-6">
            <CuidarDoRascunho rascunho={rascunho} />
            {(ficha.servicoNome || ficha.profissionalNome || quando) && (
              <div className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
                {ficha.servicoNome && (
                  <LinhaResumo icone={<Sparkles />} label={t('comum.atendimento')} valor={ficha.servicoNome} destaque />
                )}
                {ficha.profissionalNome && (
                  <LinhaResumo icone={<UserRound />} label={t('comum.profissional')} valor={ficha.profissionalNome} destaque />
                )}
                {quando && (
                  <LinhaResumo icone={<CalendarDays />} label={t('confirmacao.dateLabel')} valor={dataHoraCurta(quando, lang)} num />
                )}
              </div>
            )}

            <section className="space-y-4">
              <p className="flex items-start gap-3 rounded-2xl bg-accent/10 px-4 py-3 text-sm text-ink">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent-bright" aria-hidden />
                {editing
                  ? t('appCliente.fichaView.editInfo')
                  : t(fechada ? 'appCliente.fichaView.closedInfo' : 'appCliente.fichaView.readInfo')}
              </p>

              <AnamneseForm
                schema={schema}
                values={values}
                setField={setField}
                editableAudiences={editing ? CLIENTE_AUDIENCES : NENHUMA}
              />
            </section>
          </div>
        )}
      </div>

      {ficha && !loading && (
        <StickyActionBar stack>
          {/* Mesma largura da coluna do conteúdo. */}
          <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
            {editing ? (
              <>
                <Button size="lg" className="w-full" loading={saving} onClick={handleSave}>
                  {t('comum.salvar')}
                </Button>
                <Button variant="cancel" size="lg" className="w-full" disabled={saving} onClick={handleCancel}>
                  {t('comum.cancelar')}
                </Button>
              </>
            ) : (
              <>
                {!fechada && (
                  <Button size="lg" className="w-full" onClick={() => setEditing(true)}>
                    {t('appCliente.fichaView.fillMyData')}
                  </Button>
                )}
                <Button variant="outline" size="lg" className="w-full" onClick={() => window.print()}>
                  {t('agendamentoDetalhe.print')}
                </Button>
              </>
            )}
          </div>
        </StickyActionBar>
      )}

      {ficha && (
        <FichaPrint
          schema={schema}
          values={values}
          clinicaNome={nomeComercial}
          logoUrl={logoUrl}
          clienteNome={userNome}
          criadoEm={ficha.criadoEm}
        />
      )}
    </div>
  );
}
