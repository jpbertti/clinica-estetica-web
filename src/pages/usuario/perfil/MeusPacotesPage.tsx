import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarRange, Package } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { packagesRepo } from '@/repositories/packages';
import type { PacoteContratadoModel } from '@/types/models';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

export default function MeusPacotesPage() {
  const { userId } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<PacoteContratadoModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCancel, setShowCancel] = useState<PacoteContratadoModel | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      setItems(await packagesRepo.listContractedByClient(userId));
    } catch (e: any) {
      setError(e?.message ?? 'Erro ao carregar.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [userId]);

  const confirmCancel = async () => {
    if (!showCancel) return;
    setCancelling(true);
    try {
      await packagesRepo.cancelContract(showCancel.id);
      setShowCancel(null);
      await load();
    } catch (e: any) {
      setError(e?.message ?? 'Erro ao cancelar.');
    } finally {
      setCancelling(false);
    }
  };

  const formatDate = (iso?: string | null) => {
    if (!iso) return '';
    const d = new Date(iso);
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-5xl pb-10">
        <header className="relative flex items-center px-4 py-4 md:px-6 lg:px-8">
          <button
            onClick={() => navigate(-1)}
            className="rounded-full p-1.5 transition hover:bg-black/5"
            aria-label="Voltar"
          >
            <ArrowLeft className="h-5 w-5" style={{ color: COLOR_PRIMARY }} />
          </button>
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            Meus Pacotes
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="px-4 py-4 md:px-6 lg:px-8">
          {error && (
            <p className="mb-3 text-sm font-semibold text-status-error">{error}</p>
          )}

          {loading ? (
            <div className="flex justify-center py-20">
              <div
                className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_ACCENT, borderTopColor: 'transparent' }}
              />
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center py-20 text-center">
              <Package className="h-16 w-16" style={{ color: `${COLOR_PRIMARY}33` }} />
              <p
                className="mt-4 font-display text-xl font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                Nenhum pacote encontrado
              </p>
              <p className="mt-2 text-sm" style={{ color: `${COLOR_PRIMARY}99` }}>
                Você ainda não possui pacotes contratados.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
              {items.map((p) => (
                <PackageCard
                  key={p.id}
                  pacote={p}
                  onOpen={() => {
                    if (!p.template) return;
                    if (!p.clinicaSlug) {
                      setError('Não foi possível identificar a clínica deste pacote.');
                      return;
                    }
                    navigate(`/c/${p.clinicaSlug}/pacote-sessao-selecao`, {
                      state: {
                        pacote: p.template,
                        profissional:
                          p.profissional ?? {
                            id: p.profissionalId ?? '',
                            nomeCompleto: 'Profissional',
                            email: '',
                            tipo: 'profissional',
                          },
                        contratoId: p.id,
                      },
                    });
                  }}
                  onCancel={() => setShowCancel(p)}
                  formatDate={formatDate}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {showCancel && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4"
          onClick={() => !cancelling && setShowCancel(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-[20px] bg-white p-6 shadow-elev"
          >
            <h3
              className="font-display text-xl font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              Cancelar Pacote
            </h3>
            <p className="mt-2 text-sm text-ink/70">
              Tem certeza que deseja cancelar este pacote? Esta ação cancelará o contrato
              e todos os agendamentos futuros vinculados a ele.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setShowCancel(null)}
                disabled={cancelling}
                className="px-4 py-2 text-sm font-bold text-gray-500"
              >
                Não
              </button>
              <button
                onClick={confirmCancel}
                disabled={cancelling}
                className="px-4 py-2 text-sm font-bold text-red-500 disabled:opacity-60"
              >
                {cancelling ? 'Cancelando...' : 'Sim, Cancelar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function PackageCard({
  pacote,
  onOpen,
  onCancel,
  formatDate,
}: {
  pacote: PacoteContratadoModel;
  onOpen: () => void;
  onCancel: () => void;
  formatDate: (iso?: string | null) => string;
}) {
  const realizadas = pacote.sessoesRealizadas ?? 0;
  const totais = pacote.sessoesTotais;
  const progresso = totais > 0 ? Math.min(realizadas / totais, 1) : 0;
  const cancelado = pacote.status === 'cancelado';
  const concluido =
    !cancelado &&
    (pacote.status === 'concluido' || pacote.status === 'finalizado' || realizadas >= totais);
  const pago = !!pacote.pago || !!pacote.caixaId;

  // Cor/rótulo do badge de status do contrato.
  const statusLabel = cancelado ? 'CANCELADO' : concluido ? 'CONCLUÍDO' : 'EM USO';
  const statusBg = cancelado
    ? 'rgba(220,38,38,0.2)'
    : concluido
      ? 'rgba(74,222,128,0.2)'
      : `${COLOR_ACCENT}33`;
  const statusBorder = cancelado ? '#DC2626' : concluido ? '#4ADE80' : COLOR_ACCENT;
  const statusColor = cancelado ? '#FCA5A5' : concluido ? '#86EFAC' : '#FFFFFF';

  return (
    <div
      className="overflow-hidden rounded-[24px] bg-white"
      style={{ boxShadow: '0 10px 20px rgba(0,0,0,0.04)' }}
    >
      {/* Header gradient */}
      <div
        className="p-5"
        style={{
          background: `linear-gradient(135deg, ${COLOR_PRIMARY}, ${COLOR_PRIMARY}CC)`,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <h3 className="flex-1 font-display text-xl font-bold leading-tight text-white">
            {pacote.template?.titulo ?? 'Pacote de Tratamento'}
          </h3>
          <div className="flex flex-col items-end gap-1">
            <span
              className="rounded-[10px] px-2.5 py-1 text-[10px] font-bold tracking-[0.5px]"
              style={{
                backgroundColor: statusBg,
                border: `1px solid ${statusBorder}`,
                color: statusColor,
              }}
            >
              {statusLabel}
            </span>
            <span
              className="text-[10px] font-bold"
              style={{
                color: pago ? 'rgba(255,255,255,0.7)' : 'rgba(252,165,165,0.9)',
              }}
            >
              {pago ? 'Pago' : 'Não Pago'}
            </span>
          </div>
        </div>
        <p
          className="mt-2 text-[13px] leading-snug"
          style={{
            color: 'rgba(255,255,255,0.8)',
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {pacote.template?.descricao ?? 'Tratamento estético personalizado'}
        </p>
      </div>

      {/* Body */}
      <div className="p-5">
        <div className="flex items-center justify-between">
          <span
            className="text-[13px] font-medium"
            style={{ color: 'rgba(0,0,0,0.4)' }}
          >
            Sessões concluídas
          </span>
          <span
            className="text-[15px] font-bold"
            style={{ color: COLOR_PRIMARY }}
          >
            {realizadas} / {totais}
          </span>
        </div>

        <div className="relative mt-3 h-2 w-full overflow-hidden rounded-full bg-gray-200">
          <div
            className="h-full rounded-full transition-all"
            style={{
              backgroundColor: COLOR_ACCENT,
              width: `${progresso * 100}%`,
              boxShadow: `0 2px 4px ${COLOR_ACCENT}4D`,
            }}
          />
        </div>

        <div className="mt-5 flex items-center gap-2">
          <CalendarRange className="h-4 w-4" style={{ color: COLOR_ACCENT }} />
          <span className="text-xs text-gray-500">
            Contratado em {formatDate(pacote.criadoEm ?? pacote.dataContratacao)}
          </span>
        </div>

        <button
          onClick={onOpen}
          className="mt-5 w-full rounded-[16px] py-3.5 text-sm font-bold text-white"
          style={{ backgroundColor: COLOR_PRIMARY }}
        >
          Visualizar Pacote
        </button>

        {realizadas === 0 && pacote.status !== 'cancelado' && (
          <button
            onClick={onCancel}
            className="mt-3 w-full py-2 text-[13px] font-bold text-red-500"
          >
            Cancelar Pacote
          </button>
        )}
      </div>
    </div>
  );
}
