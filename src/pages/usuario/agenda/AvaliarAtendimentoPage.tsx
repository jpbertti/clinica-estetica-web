import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, Sparkles, Star, X } from 'lucide-react';
import type { AppointmentModel, EvaluationModel } from '@/types/models';
import { appointmentsRepo } from '@/repositories/appointments';
import { notificationsRepo } from '@/repositories/notifications';
import { dashboardRepo } from '@/repositories/dashboard';
import { cn } from '@/lib/cn';
import { BackButton } from '@/components/common/BackButton';
import { useT } from '@/i18n';

const COLOR_PRIMARY = '#2F5E46';
const COLOR_ACCENT = '#C7A36B';
const COLOR_BG = '#F6F4EF';
const COLOR_SOFT_GREEN = '#6E8F7B';

export default function AvaliarAtendimentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const TAGS = [
    t('cli.eval.tag1'),
    t('cli.eval.tag2'),
    t('cli.eval.tag3'),
    t('cli.eval.tag4'),
  ];
  const locState = useLocation().state as {
    appointment?: AppointmentModel;
    initialEvaluation?: EvaluationModel;
  } | null;
  const [searchParams] = useSearchParams();
  const apptId = searchParams.get('id');
  const fileRef = useRef<HTMLInputElement>(null);

  // Vem pela navegação (state) ou, em F5/link direto, é carregado pelo ?id=.
  const [appointment, setAppointment] = useState<AppointmentModel | null>(
    locState?.appointment ?? null,
  );
  const [initial, setInitial] = useState<EvaluationModel | undefined>(
    locState?.initialEvaluation,
  );
  const [loading, setLoading] = useState(false);

  const [rating, setRating] = useState(0);
  const [selectedTags, setSelectedTags] = useState<Set<string>>(new Set());
  const [comment, setComment] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Carrega o agendamento (e avaliação existente) pelo id da URL quando não veio
  // pelo state — assim a rota funciona em recarregamento de página e link direto.
  useEffect(() => {
    if (appointment || !apptId) return;
    let alive = true;
    setLoading(true);
    appointmentsRepo
      .getById(apptId)
      .then((appt) => {
        if (!alive || !appt) return;
        setAppointment(appt);
        const ev = (appt as AppointmentModel & { evaluation?: EvaluationModel | null }).evaluation;
        if (ev) setInitial(ev);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [appointment, apptId]);

  useEffect(() => {
    if (initial) {
      setRating(initial.nota);
      setComment(initial.comentario ?? '');
      if (initial.tags) setSelectedTags(new Set(initial.tags));
    }
  }, [initial]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  if (!appointment) {
    return (
      <div className="p-6">
        <p>{t('cancelAppt.notFound')}</p>
        <button
          onClick={() => navigate('/agenda')}
          className="mt-3 text-primary underline"
        >
          {t('common.voltar')}
        </button>
      </div>
    );
  }

  const pickImage = () => {
    if (images.length >= 3) return;
    fileRef.current?.click();
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImages((arr) => [...arr, file]);
    setPreviews((arr) => [...arr, URL.createObjectURL(file)]);
    e.target.value = '';
  };

  const removeImage = (i: number) => {
    setImages((arr) => arr.filter((_, idx) => idx !== i));
    setPreviews((arr) => arr.filter((_, idx) => idx !== i));
  };

  const toggleTag = (tag: string) => {
    setSelectedTags((set) => {
      const newSet = new Set(set);
      if (newSet.has(tag)) newSet.delete(tag);
      else newSet.add(tag);
      return newSet;
    });
  };

  const canSubmit = rating > 0;

  const submit = async () => {
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      let urls: string[] = [];
      if (images.length > 0) {
        urls = await appointmentsRepo.uploadEvaluationPhotos(images);
      }
      await appointmentsRepo.saveEvaluation({
        id: initial?.id,
        agendamentoId: appointment.id,
        clienteId: appointment.clienteId,
        profissionalId: appointment.profissionalId,
        nota: rating,
        comentario: comment,
        tags: Array.from(selectedTags),
        fotos: urls.length > 0 ? urls : initial?.fotos ?? [],
      });
      if (!initial) {
        try {
          const dt = new Date(appointment.dataHora);
          const fmtDate = `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`;
          const fmtTime = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
          // 1) Agradecimento ao cliente.
          await notificationsRepo.create({
            userId: appointment.clienteId,
            clinicaId: appointment.clinicaId ?? null,
            titulo: 'Avaliação Recebida! ✨',
            mensagem: `Obrigado por compartilhar sua opinião sobre o atendimento de ${appointment.servicoNome} do dia ${fmtDate} às ${fmtTime}. Sua experiência é muito importante para nós!`,
            tipo: 'avaliacao',
            metadata: {
              i18n: {
                titleKey: 'notif.evaluation.title',
                msgKey: 'notif.evaluation.msg',
                params: { servico: appointment.servicoNome ?? '' },
                dt: appointment.dataHora,
              },
            },
          });
        } catch {
          // optional
        }
        // 2) Avisa a equipe que o cliente avaliou.
        const clienteNome = appointment.clienteNome ?? 'Um cliente';
        const servico = appointment.servicoNome ?? 'o atendimento';
        const resumo = `${clienteNome} avaliou ${servico} com ${rating}/5 estrelas.`;
        // 2a) Profissional do atendimento (aba de notificações).
        if (appointment.profissionalId) {
          notificationsRepo
            .create({
              userId: appointment.profissionalId,
              clinicaId: appointment.clinicaId ?? null,
              titulo: 'Nova avaliação ⭐',
              mensagem: resumo,
              tipo: 'avaliacao_recebida',
              metadata: { agendamentoId: appointment.id, nota: rating },
            })
            .catch(() => { /* best-effort */ });
        }
        // 2b) Painel do admin (sino → dashboard_atividades).
        if (appointment.clinicaId) {
          dashboardRepo
            .logActivity({
              clinicaId: appointment.clinicaId,
              tipo: 'avaliacao',
              titulo: 'Nova avaliação recebida',
              descricao: comment.trim() ? `${resumo} "${comment.trim()}"` : resumo,
              userId: appointment.clienteId,
              metadata: { agendamentoId: appointment.id, nota: rating, profissionalId: appointment.profissionalId },
            })
            .catch(() => { /* best-effort */ });
        }
      }
      if (initial) {
        navigate(-1);
      } else {
        navigate('/avaliar-sucesso', { state: { appointment, nota: rating }, replace: true });
      }
    } catch (e: any) {
      setError(t('cli.eval.saveError') + (e?.message ?? ''));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="-mx-4 -mt-6 min-h-[calc(100vh-80px)] md:-mx-6 lg:-mx-8"
      style={{ backgroundColor: COLOR_BG }}
    >
      <div className="mx-auto w-full max-w-6xl">
        {/* Header */}
        <header className="relative flex items-center px-6 py-5 md:py-6">
          <BackButton />
          <h1
            className="absolute left-1/2 -translate-x-1/2 font-display text-2xl font-bold leading-tight md:text-3xl"
            style={{ color: COLOR_PRIMARY }}
          >
            {t('apd.rate')}
          </h1>
        </header>
        <div className="mx-4 border-b md:mx-6 lg:mx-8" style={{ borderColor: `${COLOR_ACCENT}33` }} />

        <div className="space-y-10 px-6 py-8 md:py-10 lg:py-12">
          {/* Context card */}
          <div
            className="flex items-center gap-4 rounded-[16px] bg-white p-4"
            style={{
              border: `1px solid ${COLOR_PRIMARY}0D`,
              boxShadow: `0 4px 10px ${COLOR_PRIMARY}0D`,
            }}
          >
            <div
              className="h-16 w-16 shrink-0 overflow-hidden rounded-full"
              style={{ border: `2px solid ${COLOR_ACCENT}33` }}
            >
              <img
                src={
                  appointment.profissionalAvatar ??
                  'https://images.unsplash.com/photo-1559599101-f09722fb4948?auto=format&fit=crop&w=200&q=80'
                }
                alt=""
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex-1 min-w-0">
              <p
                className="text-[10px] font-extrabold uppercase tracking-[1.5px]"
                style={{ color: COLOR_ACCENT }}
              >
                {t('common.procedimento')}
              </p>
              <p
                className="text-[18px] font-bold"
                style={{ color: COLOR_PRIMARY }}
              >
                {appointment.servicoNome ?? t('common.procedimento')}
              </p>
              <p
                className="text-[14px] font-medium"
                style={{ color: COLOR_SOFT_GREEN }}
              >
                {appointment.profissionalNome ?? t('common.profissional')}
              </p>
            </div>
          </div>

          {/* Rating */}
          <div className="text-center">
            <h2
              className="font-display text-[26px] font-bold md:text-[28px]"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.eval.howWas')}
            </h2>
            <p
              className="mt-2 text-sm font-medium"
              style={{ color: COLOR_SOFT_GREEN }}
            >
              {t('cli.eval.opinionMatters')}
            </p>
            <div className="mt-8 flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  onClick={() => setRating(n)}
                  className="px-1"
                  aria-label={`${n} ${t('cli.eval.stars')}`}
                >
                  <Star
                    className="h-12 w-12 transition md:h-14 md:w-14"
                    style={{
                      color: n <= rating ? COLOR_ACCENT : `${COLOR_ACCENT}99`,
                      fill: n <= rating ? COLOR_ACCENT : 'transparent',
                    }}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Tags */}
          <div className="text-center">
            <p
              className="text-[10px] font-extrabold uppercase tracking-[1.5px]"
              style={{ color: `${COLOR_PRIMARY}80` }}
            >
              {t('cli.eval.highlights')}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {TAGS.map((tag) => {
                const isSel = selectedTags.has(tag);
                return (
                  <button
                    key={tag}
                    onClick={() => toggleTag(tag)}
                    className="rounded-full px-4 py-2.5 text-[12px] font-bold transition"
                    style={{
                      backgroundColor: isSel ? COLOR_PRIMARY : '#FFFFFF',
                      color: isSel ? '#FFFFFF' : COLOR_PRIMARY,
                      border: `1px solid ${isSel ? COLOR_PRIMARY : `${COLOR_PRIMARY}1A`}`,
                      boxShadow: isSel ? `0 4px 8px ${COLOR_PRIMARY}4D` : 'none',
                    }}
                  >
                    {tag}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Comment */}
          <div>
            <p
              className="mb-2 ml-1 text-sm font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.eval.commentLabel')}
            </p>
            <textarea
              rows={4}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('cli.eval.commentPlaceholder')}
              className="w-full rounded-[16px] bg-white p-5 text-sm outline-none"
              style={{ color: COLOR_PRIMARY }}
            />
          </div>

          {/* Photos */}
          <div>
            <p
              className="mb-3 ml-1 text-sm font-bold"
              style={{ color: COLOR_PRIMARY }}
            >
              {t('cli.eval.photosLabel')}
            </p>
            <div className="flex flex-wrap gap-3">
              {previews.map((url, i) => (
                <div key={i} className="relative">
                  <img
                    src={url}
                    className="h-24 w-24 rounded-[16px] object-cover"
                    alt=""
                  />
                  <button
                    onClick={() => removeImage(i)}
                    className="absolute -right-2 -top-2 rounded-full bg-red-500 p-1 text-white"
                    aria-label={t('cli.eval.removePhoto')}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {images.length < 3 && (
                <button
                  onClick={pickImage}
                  className="flex h-24 w-24 flex-col items-center justify-center rounded-[16px] bg-white"
                  style={{
                    border: `2px solid ${COLOR_ACCENT}4D`,
                  }}
                >
                  <Camera className="h-7 w-7" style={{ color: COLOR_ACCENT }} />
                  <span
                    className="mt-1 text-[10px] font-extrabold"
                    style={{ color: COLOR_ACCENT }}
                  >
                    {t('cli.eval.add')}
                  </span>
                </button>
              )}
            </div>
            {images.length === 0 && (
              <p
                className="mt-2 ml-1 text-[11px] italic"
                style={{ color: COLOR_SOFT_GREEN }}
              >
                {t('cli.eval.photosHint')}
              </p>
            )}
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={onFileChange}
              className="hidden"
            />
          </div>

          {error && (
            <p className="text-sm font-semibold text-status-error">{error}</p>
          )}

          {/* Submit */}
          <button
            disabled={!canSubmit || submitting}
            onClick={submit}
            className="inline-flex w-full items-center justify-center gap-3 rounded-[15px] py-4 text-base font-extrabold uppercase tracking-[0.5px] transition disabled:cursor-not-allowed"
            style={{
              backgroundColor: canSubmit ? COLOR_PRIMARY : `${COLOR_PRIMARY}4D`,
              color: 'white',
            }}
          >
            {submitting ? (
              <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
            ) : (
              <>
                <span>{t('cli.eval.submit')}</span>
                <Sparkles
                  className="h-5 w-5"
                  style={{
                    color: canSubmit ? COLOR_ACCENT : 'rgba(255,255,255,0.5)',
                  }}
                />
              </>
            )}
          </button>

          <div className="h-6" />
        </div>
      </div>
    </div>
  );
}
