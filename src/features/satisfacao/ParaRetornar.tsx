// "Para retornar" (12.5): avaliações de 1 a 3 estrelas que a clínica ainda não
// retornou. WhatsApp da cliente e "Marcar como resolvida", que pede uma
// observação curta. Some quando não há nada para retornar. Só o admin abre.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DE_APOIO } from '@/lib/falhaAoCarregar';
import { Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { satisfacaoRepo, type AvaliacaoParaRetornar } from '@/repositories/satisfacao';
import { Secao } from '@/features/relatorios/RelatorioUI';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { Modal } from '@/components/dialogs/Modal';
import { WhatsAppIcon } from '@/components/icons/WhatsAppIcon';
import { linkWhatsApp } from '@/utils/links';
import { dataCurta } from '@/utils/format';
import { humanizeError } from '@/lib/errors';
import { useI18n, useT } from '@/i18n';
import { iconeSistema } from '@/components/icons/IconeSistema';

const Correto = iconeSistema('correto');

const SEM_LINHAS: AvaliacaoParaRetornar[] = [];

export function ParaRetornar({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const [resolvendo, setResolvendo] = useState<AvaliacaoParaRetornar | null>(null);
  const { data: linhas = SEM_LINHAS } = useQuery({
    ...DE_APOIO,
    queryKey: ['satisfacao', 'para-retornar', clinicaId],
    queryFn: () => satisfacaoRepo.paraRetornar(clinicaId),
  });

  if (linhas.length === 0) return null;

  return (
    <Secao eyebrow={t('satisfacao.retornar.eyebrow')} titulo={t('satisfacao.retornar.titulo')}>
      <ul className="divide-y divide-divider overflow-hidden rounded-2xl bg-bg-card shadow-card">
        {linhas.map((l) => {
          const whats = linkWhatsApp(l.clienteTelefone);
          return (
            <li key={l.avaliacaoId} className="flex flex-col gap-3 px-4 py-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-lg font-bold leading-snug text-primary">
                    {l.clienteNome ?? t('comum.cliente')}
                  </p>
                  <p className="truncate text-sm text-ink-muted">
                    {[l.servicoNome, l.profissionalNome].filter(Boolean).join(' · ')}
                  </p>
                  {l.comentario && <p className="line-clamp-2 text-sm text-ink">{`"${l.comentario}"`}</p>}
                  <p className="num text-sm text-ink-muted">{dataCurta(l.criadoEm, lang)}</p>
                </div>
                <span
                  className="num inline-flex shrink-0 items-center gap-1 text-base font-semibold text-status-error"
                  aria-label={t('satisfacao.retornar.estrelas', { nota: l.nota })}
                >
                  {l.nota} <Star className="h-4 w-4 fill-current" aria-hidden />
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {whats && (
                  <a
                    href={whats}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-primary px-4 text-sm font-semibold text-primary transition duration-fast hover:bg-primary-50"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                    WhatsApp
                  </a>
                )}
                <Button size="sm" variant="outline" leftIcon={<Correto />} onClick={() => setResolvendo(l)}>
                  {t('satisfacao.retornar.resolver')}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
      {resolvendo && <ResolverModal linha={resolvendo} clinicaId={clinicaId} onClose={() => setResolvendo(null)} />}
    </Secao>
  );
}

function ResolverModal({
  linha,
  clinicaId,
  onClose,
}: {
  linha: AvaliacaoParaRetornar;
  clinicaId: string;
  onClose: () => void;
}) {
  const t = useT();
  const qc = useQueryClient();
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const salvar = useMutation({
    mutationFn: () => satisfacaoRepo.resolver(linha.avaliacaoId, obs.trim()),
    onSuccess: () => {
      toast.success(t('satisfacao.retornar.resolvida'));
      void qc.invalidateQueries({ queryKey: ['satisfacao', 'para-retornar', clinicaId] });
      onClose();
    },
    onError: (e) => setErro(humanizeError(e, t('comum.saveError'))),
  });

  const confirmar = () => {
    if (!obs.trim()) {
      setErro(t('satisfacao.retornar.obsObrigatoria'));
      return;
    }
    setErro(null);
    salvar.mutate();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={t('satisfacao.retornar.resolver')}
      subtitle={t('satisfacao.retornar.modalSub')}
      icon={<Correto />}
      footer={
        <>
          <Button variant="cancel" onClick={onClose} disabled={salvar.isPending}>
            {t('comum.cancelar')}
          </Button>
          <Button onClick={confirmar} loading={salvar.isPending}>
            {t('comum.salvar')}
          </Button>
        </>
      }
    >
      <Textarea
        label={t('satisfacao.retornar.obsLabel')}
        value={obs}
        onChange={(e) => setObs(e.target.value.slice(0, 500))}
        rows={3}
        maxLength={500}
        placeholder={t('satisfacao.retornar.obsPlaceholder')}
        error={erro ?? undefined}
      />
    </Modal>
  );
}
