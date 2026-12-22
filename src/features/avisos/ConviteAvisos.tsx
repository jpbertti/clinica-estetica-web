import { useState } from 'react';
import { Bell, Share } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { pushPermission } from '@/lib/push';
import { useAuth } from '@/stores/auth';
import { useT } from '@/i18n';
import { chaveConvite, iphoneSemApp, lerAdiado, qualConvite } from './avisos';

function ler(chave: string): string | null {
  try {
    return localStorage.getItem(chave);
  } catch {
    return null;
  }
}
function gravar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor);
  } catch {
    return; // sem localStorage o convite só volta na próxima visita
  }
}

const estaInstalado = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

/**
 * Convite "Receber avisos no celular", no início de cada área (escopo do push,
 * 22/12/2026). Aparece uma vez; "Agora não" esconde por 30 dias. No iPhone sem o
 * app da Tela de Início, ensina a instalar (o Safari só entrega push ao app).
 */
export function ConviteAvisos() {
  const t = useT();
  const userId = useAuth((s) => s.userId);
  const push = usePushNotifications();
  const [adiadoEm, setAdiadoEm] = useState(() => (userId ? lerAdiado(ler(chaveConvite(userId))) : null));

  if (!userId) return null;
  const tipo = qualConvite({
    disponivel: push.available,
    ativo: push.enabled,
    permissao: pushPermission(),
    iphoneSemApp: iphoneSemApp(navigator.userAgent, estaInstalado(), navigator.maxTouchPoints ?? 0),
    adiadoEm,
    agora: Date.now(),
  });
  if (!tipo) return null;

  const adiar = () => {
    const agora = Date.now();
    gravar(chaveConvite(userId), String(agora));
    setAdiadoEm(agora);
  };
  const instalar = tipo === 'instalar';

  return (
    <section aria-labelledby="convite-avisos-titulo" className="card mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary">
        {instalar ? <Share className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <h2 id="convite-avisos-titulo" className="font-display text-lg font-bold text-primary">
          {t(instalar ? 'avisosCelular.iphoneTitulo' : 'avisosCelular.titulo')}
        </h2>
        <p className="text-sm text-ink-muted">{t(instalar ? 'avisosCelular.iphoneTexto' : 'avisosCelular.texto')}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        {instalar ? (
          <Button variant="outline" onClick={adiar}>{t('avisosCelular.entendi')}</Button>
        ) : (
          <>
            <Button variant="text" onClick={adiar}>{t('avisosCelular.depois')}</Button>
            <Button onClick={() => void push.toggle()} disabled={push.busy}>{t('avisosCelular.ativar')}</Button>
          </>
        )}
      </div>
    </section>
  );
}
