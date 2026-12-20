// Cartão "Aniversariantes" do Início do admin (12.3): quantas fazem aniversário
// hoje e nos próximos 7 dias, com o atalho para a aba. Some quando não há
// ninguém na semana ou se der erro.
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { aniversariosRepo } from '@/repositories/aniversarios';
import { hojeLocal } from '@/features/aniversarios/nascimento';
import { cn } from '@/lib/cn';
import { useT } from '@/i18n';
import { somarDias } from './aniversarios';

const LINK = '/admin/retornos?aba=aniversarios';

export function ResumoAniversarios({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const navigate = useNavigate();
  const hoje = hojeLocal();
  const { data, isError } = useQuery({
    queryKey: ['aniversarios', 'inicio', clinicaId, hoje],
    queryFn: () => aniversariosRepo.daSemana(clinicaId, hoje, somarDias(hoje, 6)),
  });
  if (isError || !data || data.total === 0) return null;

  const tile = (valor: number, rotulo: string, destaque: boolean) => (
    <button
      type="button"
      onClick={() => navigate(LINK)}
      className={cn(
        'flex min-h-24 flex-col justify-between rounded-2xl p-3 text-left shadow-card transition',
        destaque ? 'bg-soft-green ring-1 ring-primary/20 hover:brightness-[.98]' : 'bg-bg-card hover:bg-bg',
      )}
    >
      <span className={cn('num text-2xl font-bold leading-tight', destaque ? 'text-primary' : 'text-ink')}>{valor}</span>
      <span className={cn('mt-1 text-xs leading-snug', destaque ? 'font-semibold text-primary' : 'text-ink-muted')}>{rotulo}</span>
    </button>
  );

  return (
    <section>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow">{t('aniversarios.inicioEyebrow')}</p>
          <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('aniversarios.aba')}</h2>
        </div>
        <button type="button" onClick={() => navigate(LINK)} className="link-action text-sm">
          {t('aniversarios.verLista')}
        </button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {tile(data.hoje, t('aniversarios.inicioHoje'), data.hoje > 0)}
        {tile(data.total, t('aniversarios.inicioSemana'), false)}
      </div>
    </section>
  );
}
