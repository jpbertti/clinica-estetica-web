// Cupom no caixa (item 12.8), dentro do PaymentDialog: a cliente fala o código
// no balcão. "Aplicar" só confere (validar_cupom_clinica); o cupom é gravado
// ao confirmar o pagamento. Cupom já gravado (a cliente usou ao agendar)
// aparece com "Tirar cupom", que tira na hora.
import { TicketPercent, X } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { CODIGO_MAX, normalizarCodigo } from './cupons';

const CupomIlustrado = iconeSistema('cupom');

export function CupomNoCaixa({
  cupom,
  codigo,
  onCodigo,
  erro,
  ocupado,
  onAplicar,
  onTirar,
}: {
  /** Cupom no agendamento ou conferido para gravar ao confirmar. */
  cupom: { codigo: string; desconto: number; pendente: boolean } | null;
  codigo: string;
  onCodigo: (c: string) => void;
  erro: string | null;
  ocupado: boolean;
  onAplicar: () => void;
  onTirar: () => void;
}) {
  const t = useT();
  if (cupom) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-soft-green px-4 py-3" role="status">
        <CupomIlustrado className="h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1 text-sm">
          <p className="text-ink">
            {t('cupomClinica.noAgendamento', { codigo: cupom.codigo })}{' '}
            <span className="num whitespace-nowrap font-semibold text-primary">-{moeda(cupom.desconto)}</span>
          </p>
          {cupom.pendente && <p className="text-xs text-ink-muted">{t('cupomClinica.caixaAoConfirmar')}</p>}
        </div>
        <Button size="sm" variant="text" leftIcon={<X className="h-4 w-4" />} loading={ocupado} onClick={onTirar}>
          {t('cupomClinica.tirar')}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2">
      <div className="min-w-0 flex-1">
        <Input
          label={t('cupomClinica.campoCaixa')}
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={CODIGO_MAX}
          className="num"
          leftIcon={<TicketPercent className="h-4 w-4" />}
          value={codigo}
          error={erro ?? undefined}
          onChange={(e) => onCodigo(normalizarCodigo(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onAplicar();
            }
          }}
        />
      </div>
      <Button variant="outline" className="mt-6" loading={ocupado} disabled={!codigo} onClick={onAplicar}>
        {t('cupomClinica.aplicar')}
      </Button>
    </div>
  );
}
