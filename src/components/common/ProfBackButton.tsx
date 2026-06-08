import { ArrowLeft } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useT } from '@/i18n';

/**
 * Botão "Voltar" exibido apenas no contexto do profissional. As telas de
 * "Acessos" (Caixa, Clientes, Lista de espera, Produtos, Modelos) reaproveitam
 * páginas do admin; no layout do profissional (bottom nav) elas não têm como
 * voltar para o início. Em outras áreas (ex.: admin) não renderiza nada.
 */
export function ProfBackButton({ className }: { className?: string }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const t = useT();
  if (!pathname.startsWith('/profissional')) return null;
  return (
    <button
      type="button"
      onClick={() => navigate('/profissional/inicio')}
      className={`mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition hover:underline ${className ?? ''}`}
    >
      <ArrowLeft className="h-4 w-4" />
      {t('common.voltar')}
    </button>
  );
}
