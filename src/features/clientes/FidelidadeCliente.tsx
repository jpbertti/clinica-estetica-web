import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { fidelidadeRepo } from '@/repositories/fidelidade';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { cn } from '@/lib/cn';
import { dataHoraBR } from '@/utils/format';
import { useT } from '@/i18n';
import { humanizeError } from '@/lib/errors';
import { useEvento } from '@/hooks/useEvento';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useFalhaAoCarregar } from '@/hooks/useFalhaAoCarregar';

const VazioFidelidade = iconeSistema('vazio-fidelidade');

/** Aba de Fidelidade: saldo, extrato e ajuste manual de pontos. */
export function ClientLoyaltyTab({ clinicaId, clienteId }: { clinicaId: string; clienteId: string }) {
  const t = useT();
  const falhou = useFalhaAoCarregar();
  const [saldo, setSaldo] = useState(0);
  const [trans, setTrans] = useState<{ id: string; pontos: number; tipo: string; origem: string; descricao: string | null; criadoEm: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [pts, setPts] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useEvento(async () => {
    setLoading(true);
    try {
      const [s, tr] = await Promise.all([
        fidelidadeRepo.getSaldo(clinicaId, clienteId),
        fidelidadeRepo.listTransacoes(clinicaId, clienteId),
      ]);
      setSaldo(s);
      setTrans(tr);
    } catch (e) {
      falhou(e);
    } finally {
      setLoading(false);
    }
  });

  useEffect(() => {
    load();
  }, [clinicaId, clienteId, load]);

  const adjust = async (sign: 1 | -1) => {
    const n = Math.abs(parseInt(pts, 10) || 0);
    if (n <= 0) return;
    setBusy(true);
    try {
      await fidelidadeRepo.ajustar(clinicaId, clienteId, sign * n, motivo.trim() || undefined);
      toast.success(t('fidelidade.adjustDone'));
      setPts('');
      setMotivo('');
      await load();
    } catch (e) {
      toast.error(humanizeError(e, t('comum.saveError')));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Loading />;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <p className="text-xs font-semibold text-ink-muted">{t('fidelidade.balance')}</p>
        <p className="num mt-1 text-4xl font-bold text-ink">
          {saldo} <span className="text-base font-semibold text-ink-muted">{t('appCliente.fid.points')}</span>
        </p>
        <div className="mt-5 border-t border-divider pt-4">
          <p className="mb-2 text-sm font-bold text-primary">{t('fidelidade.adjust')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min={0}
              value={pts}
              onChange={(e) => setPts(e.target.value)}
              placeholder="0"
              className="input-field !py-2 w-24"
            />
            <input
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder={t('fidelidade.adjustReason')}
              className="input-field !py-2 flex-1 min-w-[140px]"
            />
          </div>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => adjust(1)} loading={busy}>{t('fidelidade.adjustAdd')}</Button>
            <Button size="sm" variant="outline" onClick={() => adjust(-1)} loading={busy}>{t('fidelidade.adjustRemove')}</Button>
          </div>
        </div>
      </Card>

      <Card className="!p-0">
        <p className="px-4 pt-4 text-sm font-bold text-primary">{t('fidelidade.history')}</p>
        {trans.length === 0 ? (
          <EmptyState variant="compact" icon={<VazioFidelidade />} title={t('appCliente.fid.empty')} />
        ) : (
          <ul className="mt-2 divide-y divide-divider">
            {trans.map((tr) => (
              <li key={tr.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">{tr.descricao ?? t(`fidelidade.origem.${tr.origem}`)}</p>
                  <p className="text-xs text-ink-muted">{dataHoraBR(tr.criadoEm)}</p>
                </div>
                <span className={cn('shrink-0 text-sm font-bold', tr.pontos >= 0 ? 'text-status-success' : 'text-status-error')}>
                  {tr.pontos >= 0 ? '+' : ''}{tr.pontos}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
