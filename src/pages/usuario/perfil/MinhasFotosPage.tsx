import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarDays, ChevronRight, Images } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { fotosAntesDepoisRepo } from '@/repositories';
import type { FotoSessaoModel } from '@/types/models';
import { dateBR } from '@/utils/format';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

export default function MinhasFotosPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<FotoSessaoModel[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) { setLoading(false); return; }
    let cancel = false;
    setLoading(true);
    fotosAntesDepoisRepo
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
            Fotos Antes/Depois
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
              <Images className="h-16 w-16" style={{ color: `${COLOR_PRIMARY}33` }} />
              <p className="mt-4 font-display text-xl font-bold" style={{ color: COLOR_PRIMARY }}>
                Nenhuma foto ainda
              </p>
              <p className="mt-2 text-sm" style={{ color: `${COLOR_PRIMARY}99` }}>
                Suas fotos de evolução registradas na clínica aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((s) => {
                const capa = (s.arquivos ?? []).find((a) => a.url)?.url ?? null;
                return (
                  <button
                    key={s.id}
                    onClick={() => navigate(`/minha-foto/${s.id}`)}
                    className="flex w-full items-center gap-4 rounded-[20px] bg-white p-4 text-left transition hover:shadow-elev"
                    style={{ border: `1px solid ${COLOR_ACCENT}1A`, boxShadow: '0 2px 10px rgba(0,0,0,0.02)' }}
                  >
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-[12px]"
                      style={{ backgroundColor: `${COLOR_PRIMARY}1A`, color: COLOR_PRIMARY }}>
                      {capa ? (
                        <img src={capa} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <Images className="h-6 w-6" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-display text-lg font-bold" style={{ color: COLOR_PRIMARY }}>{s.titulo}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs" style={{ color: COLOR_PRIMARY + '99' }}>
                        {s.regiao && <span>{s.regiao}</span>}
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3 w-3" />{dateBR(s.dataSessao ?? s.criadoEm)}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0" style={{ color: COLOR_ACCENT }} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
