import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarDays, ChevronRight, ClipboardList, Sparkles, UserRound } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { anamneseRepo } from '@/repositories';
import type { FichaAnamneseModel } from '@/types/models';
import { dateBR } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

export default function MinhasFichasPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<FichaAnamneseModel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    let cancel = false;
    setLoading(true);
    anamneseRepo
      .listByClient(userId)
      .then((list) => { if (!cancel) setItems(list); })
      .catch(() => { if (!cancel) setItems([]); })
      .finally(() => { if (!cancel) setLoading(false); });
    return () => { cancel = true; };
  }, [userId]);

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8" style={{ backgroundColor: COLOR_BG }}>
      <div className="mx-auto w-full max-w-3xl pb-10">
        <header className="relative flex items-center px-4 py-4 md:px-6 lg:px-8">
          <button onClick={() => navigate(-1)} className="rounded-full p-1.5 transition hover:bg-black/5" aria-label="Voltar">
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1 className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl" style={{ color: COLOR_PRIMARY }}>
            Fichas de Avaliação
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }} />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center py-20 text-center">
              <ClipboardList className="h-16 w-16" style={{ color: `${COLOR_PRIMARY}33` }} />
              <p className="mt-4 font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>
                Nenhuma ficha ainda
              </p>
              <p className="mt-2 text-sm" style={{ color: `${COLOR_PRIMARY}99` }}>
                Suas fichas de avaliação aparecerão aqui após o atendimento.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((f) => (
                <button
                  key={f.id}
                  onClick={() => navigate(`/minha-ficha/${f.id}`)}
                  className="flex w-full items-center gap-4 rounded-[20px] bg-white p-5 text-left transition hover:shadow-elev"
                  style={{ border: `1px solid ${COLOR_ACCENT}1A`, boxShadow: '0 2px 10px rgba(0,0,0,0.02)' }}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]"
                    style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                    <ClipboardList className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>
                      Ficha {f.modeloNome ?? f.tipo}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs" style={{ color: COLOR_PRIMARY + '99' }}>
                      {f.servicoNome && (
                        <span className="inline-flex items-center gap-1"><Sparkles className="h-3 w-3" />{f.servicoNome}</span>
                      )}
                      {f.profissionalNome && (
                        <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" />{f.profissionalNome}</span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays className="h-3 w-3" />{dateBR(f.dataHora ?? f.criadoEm)}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-5 w-5 shrink-0" style={{ color: COLOR_ACCENT }} />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
