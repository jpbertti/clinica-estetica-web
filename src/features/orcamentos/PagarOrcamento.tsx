// Pagar online o orçamento aprovado (item 11.2, PR C2). Só a cliente dona do
// orçamento, logada, paga (o servidor confere o mesmo). Deslogada, entra e
// volta ao link. A cobrança é a do checkout (process-payment com
// orcamentoId): o sinal do orçamento ou o valor total, por Pix ou cartão.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { CreditCard, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { clinicasRepo } from '@/repositories/clinicas';
import { useAuth } from '@/stores/auth';
import { humanizeError } from '@/lib/errors';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import type { EstadoLogin, EstadoPagamento } from '@/types/navegacao';
import type { OrcamentoPublico } from './orcamentos';

export function PagarOrcamento({ orc, token }: { orc: OrcamentoPublico; token: string }) {
  const t = useT();
  const navigate = useNavigate();
  const logada = useAuth((s) => s.isAuthenticated);
  const [abrindo, setAbrindo] = useState(false);
  const voltar = `/orcamento/${token}`;

  if (!orc.pagamentoOnline) {
    return <p className="text-sm text-ink-muted">{t('orcamento.pagarSemOnline', { clinica: orc.clinica.nome })}</p>;
  }

  if (!orc.souACliente) {
    return logada ? (
      <p className="text-sm text-ink-muted">{t('orcamento.pagarOutraConta')}</p>
    ) : (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-ink-muted">{t('orcamento.pagarEntrarTexto')}</p>
        <Button
          size="lg"
          leftIcon={<LogIn className="h-4 w-4" />}
          onClick={() =>
            navigate('/login', { state: { from: voltar, aviso: t('orcamento.pagarEntrarAviso') } satisfies EstadoLogin })
          }
        >
          {t('orcamento.pagarEntrar')}
        </Button>
      </div>
    );
  }

  const pagar = async () => {
    setAbrindo(true);
    try {
      const clinica = orc.clinica.slug ? await clinicasRepo.getBySlug(orc.clinica.slug) : null;
      const estado: EstadoPagamento = {
        bookingData: {
          serviceName: t('orcamento.checkoutNome', { clinica: orc.clinica.nome }),
          price: moeda(orc.total),
          priceValue: orc.total,
        },
        orcamentoId: orc.id,
        orcamentoSinalPct: orc.sinalPercentual,
        clinicaId: clinica?.id,
        successTo: voltar,
      };
      navigate('/checkout', { state: estado });
    } catch (e) {
      toast.error(humanizeError(e));
      setAbrindo(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-ink-muted">
        {orc.sinalPercentual != null && orc.valorSinal != null
          ? t('orcamento.pagarTextoSinal', { pct: orc.sinalPercentual, sinal: moeda(orc.valorSinal), total: moeda(orc.total) })
          : t('orcamento.pagarTexto', { total: moeda(orc.total) })}
      </p>
      <Button size="lg" leftIcon={<CreditCard className="h-4 w-4" />} loading={abrindo} onClick={pagar}>
        {t('orcamento.pagarOnline')}
      </Button>
    </div>
  );
}
