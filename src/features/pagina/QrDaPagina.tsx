import { useMemo } from 'react';
import { encode } from 'uqr';
import { Modal } from '@/components/dialogs/Modal';
import { Button } from '@/components/ui/Button';
import { iconeSistema } from '@/components/icons/IconeSistema';
import { useT } from '@/i18n';
import { COLOR_INK, COLOR_WHITE } from '@/theme/tokens';

const Download = iconeSistema('download');

/** Lado de cada quadradinho no arquivo baixado: dá uma imagem boa para imprimir. */
const PIXELS = 24;

/** QR code da página da clínica, para imprimir no balcão ou no cartão. Aberto só quando pedem. */
export default function QrDaPagina({ link, slug, clinica, onClose }: { link: string; slug: string; clinica: string; onClose: () => void }) {
  const t = useT();
  const qr = useMemo(() => encode(link, { ecc: 'M', border: 4 }), [link]);
  const desenho = useMemo(
    () => qr.data.flatMap((linha, y) => linha.flatMap((preto, x) => (preto ? [`M${x} ${y}h1v1h-1z`] : []))).join(''),
    [qr],
  );

  const baixar = () => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = qr.size * PIXELS;
    const c = canvas.getContext('2d');
    if (!c) return;
    c.fillStyle = COLOR_WHITE;
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = COLOR_INK;
    qr.data.forEach((linha, y) => linha.forEach((preto, x) => preto && c.fillRect(x * PIXELS, y * PIXELS, PIXELS, PIXELS)));
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `qr-${slug}.png`;
    a.click();
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={t('suaPagina.qrTitulo')}
      subtitle={t('suaPagina.qrTexto')}
      footer={
        <div className="grid grid-cols-2 gap-3">
          <Button variant="cancel" onClick={onClose}>{t('comum.fechar')}</Button>
          <Button leftIcon={<Download />} onClick={baixar}>{t('suaPagina.qrBaixar')}</Button>
        </div>
      }
    >
      <svg
        viewBox={`0 0 ${qr.size} ${qr.size}`}
        role="img"
        aria-label={t('suaPagina.qrAlt', { clinica })}
        shapeRendering="crispEdges"
        className="mx-auto w-full max-w-64 rounded-2xl border border-divider bg-white"
      >
        <path d={desenho} fill={COLOR_INK} />
      </svg>
      <p className="mt-3 break-all text-center text-sm text-ink-muted">{link}</p>
    </Modal>
  );
}
