// "Tenho um cupom" da cliente (item 12.8) num agendamento que já existe: na
// escolha de pagamento e no checkout. O cupom é gravado no agendamento na hora
// (aplicar_cupom_clinica): vale para pagar online ou na clínica, e o checkout
// cobra o valor com desconto. Com o código do link /c/:slug?cupom=, aplica
// sozinho uma vez. Com soAplicado (o cupom já foi pedido na confirmação), só
// mostra o cupom aplicado, com "Tirar cupom".
// A parte visual (VisualCupom) é a mesma do campo da confirmação.
import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { cuponsClinicaRepo, type CupomNoAgendamento } from '@/repositories/cuponsClinica';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { humanizeError } from '@/lib/errors';
import { moeda } from '@/utils/format';
import { useT } from '@/i18n';
import { useEvento } from '@/hooks/useEvento';
import { CODIGO_MAX, CODIGO_MIN, normalizarCodigo } from './cupons';

/** O cupom ilustrado no tamanho do de traço que estava aqui: 16px no botão, 20px no aviso de aplicado. */
const CupomBotao = iconeSistema('cupom', { tamanho: 'linha' });
const CupomAplicado = iconeSistema('cupom', { tamanho: 'menu' });

export function CampoCupom({
  agendamentoId,
  codigoDoLink,
  onMudou,
  onUsouCodigoDoLink,
  soAplicado,
  className,
}: {
  agendamentoId: string;
  /** Código guardado do link da clínica: aplica sozinho uma vez. */
  codigoDoLink?: string | null;
  onMudou: (c: CupomNoAgendamento | null) => void;
  onUsouCodigoDoLink?: () => void;
  /** Sem cupom aplicado, não mostra nada (o campo ficou na confirmação). */
  soAplicado?: boolean;
  className?: string;
}) {
  const t = useT();
  const [aplicado, setAplicado] = useState<CupomNoAgendamento | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  useEffect(() => {
    let ativo = true;
    setIsLoading(true);
    cuponsClinicaRepo
      .doAgendamento(agendamentoId)
      .catch(() => null)
      .then((c) => {
        if (!ativo) return;
        setAplicado(c);
        setIsLoading(false);
      });
    return () => {
      ativo = false;
    };
  }, [agendamentoId]);
  const [aberto, setAberto] = useState(!!codigoDoLink);
  const [codigo, setCodigo] = useState(codigoDoLink ? normalizarCodigo(codigoDoLink) : '');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const avisar = useEvento((c: CupomNoAgendamento | null) => onMudou(c));
  useEffect(() => {
    if (!isLoading) avisar(aplicado);
  }, [aplicado, isLoading, avisar]);

  const aplicar = async (c: string) => {
    const cod = normalizarCodigo(c);
    if (cod.length < CODIGO_MIN) {
      setErro(t('cupomClinica.erro.codigo'));
      return;
    }
    setOcupado(true);
    setErro(null);
    try {
      const r = await cuponsClinicaRepo.aplicar(agendamentoId, cod);
      setAplicado({ codigo: r.codigo, valorOriginal: r.valorOriginal, desconto: r.desconto, total: r.total });
      toast.success(t('cupomClinica.aplicado', { codigo: r.codigo }));
    } catch (e) {
      setErro(humanizeError(e, t('cupomClinica.erroAplicar')));
    } finally {
      setOcupado(false);
    }
  };

  // O código do link entra sozinho, uma vez, quando o agendamento ainda não tem cupom.
  const tentouLink = useRef(false);
  const usarCodigoDoLink = useEvento(() => {
    if (tentouLink.current || isLoading || !codigoDoLink) return;
    tentouLink.current = true;
    onUsouCodigoDoLink?.();
    if (!aplicado) void aplicar(codigoDoLink);
  });
  useEffect(() => usarCodigoDoLink(), [isLoading, usarCodigoDoLink]);

  const tirar = async () => {
    setOcupado(true);
    try {
      await cuponsClinicaRepo.remover(agendamentoId);
      setAplicado(null);
      setCodigo('');
      toast.success(t('cupomClinica.removido'));
    } catch (e) {
      toast.error(humanizeError(e, t('cupomClinica.erroRemover')));
    } finally {
      setOcupado(false);
    }
  };

  if (isLoading) return null;
  if (soAplicado && !aplicado) return null;

  return (
    <VisualCupom
      className={className}
      aplicado={aplicado}
      aberto={aberto}
      onAbrir={() => setAberto(true)}
      codigo={codigo}
      onCodigo={(c) => {
        setCodigo(c);
        setErro(null);
      }}
      erro={erro}
      ocupado={ocupado}
      onAplicar={() => void aplicar(codigo)}
      onTirar={tirar}
    />
  );
}

/** O cupom aplicado (com "Tirar cupom"), o botão "Tenho um cupom" ou o campo. */
export function VisualCupom({
  aplicado,
  aberto,
  onAbrir,
  codigo,
  onCodigo,
  erro,
  ocupado,
  onAplicar,
  onTirar,
  className,
}: {
  aplicado: { codigo: string; desconto: number } | null;
  aberto: boolean;
  onAbrir: () => void;
  codigo: string;
  onCodigo: (c: string) => void;
  erro: string | null;
  ocupado: boolean;
  onAplicar: () => void;
  onTirar: () => void;
  className?: string;
}) {
  const t = useT();
  if (aplicado) {
    return (
      <div className={className}>
        <div className="flex items-center gap-3 rounded-2xl bg-soft-green p-4" role="status">
          <CupomAplicado className="shrink-0" />
          <p className="min-w-0 flex-1 text-sm text-ink">
            {t('cupomClinica.noAgendamento', { codigo: aplicado.codigo })}{' '}
            <span className="num whitespace-nowrap font-semibold text-primary">-{moeda(aplicado.desconto)}</span>
          </p>
          <Button size="sm" variant="text" leftIcon={<X className="h-4 w-4" />} loading={ocupado} onClick={onTirar}>
            {t('cupomClinica.tirar')}
          </Button>
        </div>
      </div>
    );
  }

  if (!aberto) {
    return (
      <div className={className}>
        <Button variant="text" leftIcon={<CupomBotao />} onClick={onAbrir}>
          {t('cupomClinica.tenho')}
        </Button>
      </div>
    );
  }

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        onAplicar();
      }}
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label={t('cupomClinica.campo')}
            autoComplete="off"
            autoCapitalize="characters"
            maxLength={CODIGO_MAX}
            className="num"
            value={codigo}
            error={erro ?? undefined}
            onChange={(e) => onCodigo(normalizarCodigo(e.target.value))}
          />
        </div>
        <Button type="submit" variant="outline" className="mt-6" loading={ocupado}>
          {t('cupomClinica.aplicar')}
        </Button>
      </div>
    </form>
  );
}
