// Taxa de falta pendente no caixa do próximo atendimento (13.2): aviso com o
// valor e "Receber agora", separado do pagamento do serviço (vira outra conta).
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { faltasRepo } from '@/repositories/faltas';
import { CLASSES_TOM } from '@/utils/statusAgendamento';
import { cn } from '@/lib/cn';
import { dataBR, moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { ReceberTaxa } from './ReceberTaxa';
import { acoesDaTaxa, taxaEmAberto, type OcorrenciaFalta } from './faltas';

export function TaxaPendenteNoCaixa({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const [aberta, setAberta] = useState<string | null>(null);
  // Sem react-query aqui: o caixa abre em telas e testes sem o provedor (como o cupom).
  const [pendentes, setPendentes] = useState<OcorrenciaFalta[]>([]);
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let cancel = false;
    Promise.resolve()
      .then(() => faltasRepo.ocorrencias(clinicaId, clienteId))
      .then((l) => {
        if (!cancel) setPendentes(l.filter((o) => acoesDaTaxa(o).receber));
      })
      // Sem o aviso o caixa segue normal; a taxa continua na ficha.
      .catch(() => undefined);
    return () => {
      cancel = true;
    };
  }, [clinicaId, clienteId, versao]);
  if (!pendentes.length) return null;

  return (
    <div className={cn('flex flex-col gap-3 rounded-2xl p-4', CLASSES_TOM.warning)}>
      {pendentes.map((o) => (
        <div key={o.id} className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm">
              <span className="font-bold">{t(o.tipo === 'falta' ? 'faltas.caixaFalta' : 'faltas.caixaTardio', { data: dataBR(o.dataHora) })}</span>{' '}
              <span className="num">{moeda(taxaEmAberto(o))}</span>
            </p>
            {aberta !== o.id && (
              <Button size="sm" variant="outline" onClick={() => setAberta(o.id)}>
                {t('faltas.receberAgora')}
              </Button>
            )}
          </div>
          {aberta === o.id && (
            <div className="rounded-xl bg-bg-card p-3 text-ink">
              <ReceberTaxa ocorrenciaId={o.id} valor={taxaEmAberto(o)} onRecebida={() => { setAberta(null); setVersao((v) => v + 1); }} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
