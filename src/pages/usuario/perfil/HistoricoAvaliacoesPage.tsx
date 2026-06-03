import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Star, User } from 'lucide-react';
import { useAuth } from '@/stores/auth';
import { evaluationsRepo } from '@/repositories/evaluations';
import type { AppointmentModel, EvaluationModel } from '@/types/models';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';

const MESES_ABBR = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

export default function HistoricoAvaliacoesPage() {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const [items, setItems] = useState<EvaluationModel[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!userId) return;
    setLoading(true);
    try {
      setItems(await evaluationsRepo.listByClient(userId));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [userId]);

  const formatDate = (iso?: string | null) => {
    if (!iso) return 'Data desconhecida';
    const d = new Date(iso);
    return `${d.getDate()} de ${MESES_ABBR[d.getMonth()]} de ${d.getFullYear()}`;
  };

  const podeEditar = (iso?: string | null) => {
    if (!iso) return false;
    const diff = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24);
    return diff <= 7;
  };

  const editar = (av: EvaluationModel) => {
    const appointment: AppointmentModel = {
      id: av.agendamentoId,
      clienteId: av.clienteId,
      profissionalId: av.profissionalId,
      servicoId: '',
      dataHora: av.appointmentDate ?? new Date().toISOString(),
      status: 'concluido',
      criadoEm: new Date().toISOString(),
      servicoNome: av.serviceName,
      profissionalNome: av.professionalName,
    };
    navigate(`/avaliar-atendimento?id=${av.agendamentoId}`, {
      state: { appointment, initialEvaluation: av },
    });
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-4xl pb-10">
        <header className="px-6 pt-6">
          <div className="relative flex items-center">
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
              Minhas Avaliações
            </h1>
          </div>
          <div
            className="mt-4 border-t"
            style={{ borderColor: `${COLOR_ACCENT}33` }}
          />
        </header>

        <div className="px-6 py-6">
          {loading ? (
            <div className="flex justify-center py-12">
              <div
                className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
                style={{ borderColor: COLOR_PRIMARY, borderTopColor: 'transparent' }}
              />
            </div>
          ) : items.length === 0 ? (
            <p
              className="py-20 text-center text-sm"
              style={{ color: COLOR_PRIMARY }}
            >
              Você ainda não fez avaliações.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {items.map((av) => (
                <EvaluationCard
                  key={av.id}
                  avaliacao={av}
                  editavel={podeEditar(av.criadoEm)}
                  formatDate={formatDate}
                  onEdit={() => editar(av)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function EvaluationCard({
  avaliacao,
  editavel,
  formatDate,
  onEdit,
}: {
  avaliacao: EvaluationModel;
  editavel: boolean;
  formatDate: (iso?: string | null) => string;
  onEdit: () => void;
}) {
  return (
    <div
      className="rounded-[20px] bg-white p-5"
      style={{
        border: `1px solid ${COLOR_ACCENT}1A`,
        boxShadow: '0 2px 10px rgba(0,0,0,0.02)',
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p
            className="text-lg font-bold leading-tight"
            style={{ color: '#2B2B2B' }}
          >
            {avaliacao.serviceName ?? 'Procedimento'}
          </p>
          <p
            className="mt-1 text-[10px] font-bold uppercase tracking-[1.2px]"
            style={{ color: `${COLOR_PRIMARY}99` }}
          >
            Avaliação em {formatDate(avaliacao.criadoEm)}
          </p>
        </div>
        <div className="flex shrink-0">
          {[0, 1, 2, 3, 4].map((i) => (
            <Star
              key={i}
              className="h-4 w-4"
              style={{
                color: i < avaliacao.nota ? COLOR_ACCENT : `${COLOR_ACCENT}33`,
                fill: i < avaliacao.nota ? COLOR_ACCENT : 'transparent',
              }}
            />
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-start gap-3">
        {avaliacao.fotos && avaliacao.fotos.length > 0 && (
          <img
            src={avaliacao.fotos[0]}
            alt=""
            className="h-20 w-20 shrink-0 rounded-[12px] object-cover"
            style={{ border: `1px solid ${COLOR_ACCENT}33` }}
          />
        )}
        <p
          className="flex-1 text-sm italic leading-relaxed"
          style={{ color: 'rgba(43,43,43,0.8)' }}
        >
          {avaliacao.comentario ?? 'Sem comentário.'}
        </p>
      </div>

      <div
        className="mt-4 flex items-center justify-between border-t pt-3"
        style={{ borderColor: `${COLOR_ACCENT}1A` }}
      >
        <div className="flex items-center gap-2">
          <div
            className="flex h-6 w-6 items-center justify-center rounded-full"
            style={{ backgroundColor: `${COLOR_PRIMARY}0D` }}
          >
            <User className="h-3.5 w-3.5" style={{ color: COLOR_PRIMARY }} />
          </div>
          <p className="text-xs" style={{ color: COLOR_PRIMARY }}>
            Profissional:{' '}
            <span className="font-bold">{avaliacao.professionalName ?? 'Profissional'}</span>
          </p>
        </div>
        {editavel && (
          <button
            onClick={onEdit}
            className="text-[10px] font-bold uppercase tracking-[0.5px]"
            style={{ color: COLOR_ACCENT }}
          >
            Editar
          </button>
        )}
      </div>
    </div>
  );
}
