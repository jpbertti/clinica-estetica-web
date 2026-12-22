// "Tenho um cupom" na confirmação, antes de existir o agendamento ou o
// contrato do pacote. Confere o código pela prévia do banco
// (previa_cupom_clinica, pelo serviço avulso ou pelo pacote) e devolve o
// resultado à tela; a tela grava o cupom quando a cliente confirma. Com o
// código do link /c/:slug?cupom=, confere sozinho uma vez. Visual igual ao do
// campo do pagamento (VisualCupom). Sem React Query (estado local), como o
// CampoCupom.
import { useEffect, useRef, useState } from 'react';
import { cuponsClinicaRepo } from '@/repositories/cuponsClinica';
import { humanizeError } from '@/lib/errors';
import { useT } from '@/i18n';
import { useEvento } from '@/hooks/useEvento';
import { VisualCupom } from './CampoCupom';
import { CODIGO_MIN, chaveMotivo, normalizarCodigo, type ResultadoCupom } from './cupons';

export type AlvoCupom = { servicoId: string } | { pacoteId: string };

export function CupomNaConfirmacao({
  clinicaId,
  alvo,
  codigoDoLink,
  onMudou,
  className,
}: {
  clinicaId: string;
  alvo: AlvoCupom;
  /** Código guardado do link da clínica: confere sozinho uma vez. */
  codigoDoLink?: string | null;
  onMudou: (c: ResultadoCupom | null) => void;
  className?: string;
}) {
  const t = useT();
  const [aplicado, setAplicado] = useState<ResultadoCupom | null>(null);
  const [aberto, setAberto] = useState(!!codigoDoLink);
  const [codigo, setCodigo] = useState(codigoDoLink ? normalizarCodigo(codigoDoLink) : '');
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const avisar = useEvento((c: ResultadoCupom | null) => onMudou(c));

  const conferir = useEvento(async (c: string) => {
    const cod = normalizarCodigo(c);
    if (cod.length < CODIGO_MIN) {
      setErro(t('cupomClinica.erro.codigo'));
      return;
    }
    setOcupado(true);
    setErro(null);
    try {
      const r = await cuponsClinicaRepo.previa(clinicaId, cod, alvo);
      if (!r.ok) {
        setErro(t(chaveMotivo(r.motivo)));
        return;
      }
      setAplicado(r.cupom);
      avisar(r.cupom);
    } catch (e) {
      setErro(humanizeError(e, t('cupomClinica.erroAplicar')));
    } finally {
      setOcupado(false);
    }
  });

  // O código do link entra sozinho, uma vez.
  const tentouLink = useRef(false);
  useEffect(() => {
    if (tentouLink.current || !codigoDoLink) return;
    tentouLink.current = true;
    void conferir(codigoDoLink);
  }, [codigoDoLink, conferir]);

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
      onAplicar={() => void conferir(codigo)}
      onTirar={() => {
        setAplicado(null);
        setCodigo('');
        setAberto(false);
        avisar(null);
      }}
    />
  );
}
