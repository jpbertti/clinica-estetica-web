import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Camera, Star, X, CalendarX } from 'lucide-react';
import type { AppointmentModel, EvaluationModel } from '@/types/models';
import { appointmentsRepo } from '@/repositories/appointments';
import { notificationsRepo } from '@/repositories/notifications';
import { dashboardRepo } from '@/repositories/dashboard';
import { cn } from '@/lib/cn';
import { useT, useI18n } from '@/i18n';
import { capitalizar, diaMes, horaMin } from '@/utils/format';
import { PageHeader } from '@/components/common/PageHeader';
import { Loading } from '@/components/common/Loading';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { StickyActionBar } from '@/components/common/StickyActionBar';
import { Avatar } from '@/components/common/Avatar';

import { humanizeError } from '@/lib/errors';
import { captureError } from '@/lib/monitoring';
import { useEvento } from '@/hooks/useEvento';

export default function AvaliarAtendimentoPage() {
  const navigate = useNavigate();
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const TAGS = [
    t('appCliente.eval.tag1'),
    t('appCliente.eval.tag2'),
    t('appCliente.eval.tag3'),
    t('appCliente.eval.tag4'),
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

  const preencherAvaliacao = useEvento(() => {
    if (initial) {
      setRating(initial.nota);
      setComment(initial.comentario ?? '');
      // Avaliação antiga pode ter a sugestão com outras maiúsculas ("Atendimento Excelente"):
      // casa sem diferenciar, para ela continuar marcada ao editar.
      if (initial.tags) {
        setSelectedTags(new Set(initial.tags.map((g) => TAGS.find((x) => x.toLowerCase() === g.toLowerCase()) ?? g)));
      }
    }
    // TAGS vem do idioma e muda a cada render; só a avaliação carregada importa aqui.
  });
  useEffect(() => preencherAvaliacao(), [initial, preencherAvaliacao]);

  if (loading) {
    return (
      <Loading />
    );
  }

  if (!appointment) {
    return (
      <EmptyState
        className="min-h-[60dvh]"
        icon={<CalendarX />}
        title={t('cancelarAgendamento.notFound')}
        description={t('naoEncontrado.apptDesc')}
        action={<Button onClick={() => navigate('/agenda')}>{t('naoEncontrado.toAgenda')}</Button>}
      />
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
          const fmtDate = diaMes(dt);
          const fmtTime = horaMin(dt);
          // 1) Agradecimento ao cliente.
          await notificationsRepo.create({
            userId: appointment.clienteId,
            clinicaId: appointment.clinicaId ?? null,
            titulo: 'Avaliação Recebida! ✨',
            mensagem: `Obrigado por compartilhar sua opinião sobre o atendimento de ${appointment.servicoNome} do dia ${fmtDate} às ${fmtTime}. Sua experiência é muito importante para nós!`,
            tipo: 'avaliacao',
            metadata: {
              i18n: {
                titleKey: 'notificacoes.evaluation.title',
                msgKey: 'notificacoes.evaluation.msg',
                params: { servico: appointment.servicoNome ?? '' },
                dt: appointment.dataHora,
              },
            },
          });
        } catch (e) {
          captureError(e, { onde: 'avaliacao.avisoCliente' });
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
    } catch (e) {
      setError(humanizeError(e, t('appCliente.eval.saveError')));
    } finally {
      setSubmitting(false);
    }
  };

  const dt = new Date(appointment.dataHora);
  const quando = capitalizar(
    new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(dt).replace(/\./g, ''),
  );

  return (
    <div className="-mx-4 -mt-6 flex min-h-[calc(100dvh-5.5rem)] flex-col bg-bg md:-mx-6 lg:-mx-8">
      <div className="gutter mx-auto w-full max-w-6xl flex-1 pt-6">
        <PageHeader back title={t('agendamentoDetalhe.rate')} className="mb-0" />

        <div className="space-y-8 py-6">
          {/* Qual atendimento */}
          <div className="flex items-center gap-4 rounded-2xl bg-bg-card p-4 shadow-card">
            <Avatar src={appointment.profissionalAvatar} name={appointment.profissionalNome} size={56} className="text-xl" />
            <div className="min-w-0 flex-1">
              <p className="font-display text-lg font-bold text-primary">{appointment.servicoNome ?? t('comum.procedimento')}</p>
              <p className="text-sm text-ink-muted">
                {appointment.profissionalNome ?? t('comum.profissional')} · <span className="num">{quando}</span>
              </p>
            </div>
          </div>

          {/* Nota */}
          <section>
            <p className="eyebrow">{t('appCliente.eval.eyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.eval.howWas')}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t('appCliente.eval.opinionMatters')}</p>
            <div
              role="radiogroup"
              aria-label={t('appCliente.eval.howWas')}
              className="mt-4 flex justify-center gap-1 rounded-2xl bg-bg-card px-4 py-5 shadow-card sm:gap-3"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  type="button"
                  key={n}
                  role="radio"
                  aria-checked={rating === n}
                  onClick={() => setRating(n)}
                  className="press grid h-14 w-14 place-items-center rounded-full transition-colors hover:bg-accent/10"
                  aria-label={`${n} ${t('appCliente.eval.stars')}`}
                >
                  <Star
                    className={cn(
                      'h-10 w-10 text-accent-bright transition-colors duration-fast',
                      n <= rating ? 'fill-current' : 'fill-transparent opacity-60',
                    )}
                  />
                </button>
              ))}
            </div>
          </section>

          {/* Detalhes opcionais */}
          <section>
            <p className="eyebrow">{t('appCliente.eval.detailsEyebrow')}</p>
            <h2 className="font-display text-xl font-bold text-primary md:text-2xl">{t('appCliente.eval.detailsTitle')}</h2>

            <div className="mt-4 space-y-6">
              <div>
                <p className="label">{t('appCliente.eval.highlights')}</p>
                <div className="flex flex-wrap gap-2">
                  {TAGS.map((tag) => {
                    const sel = selectedTags.has(tag);
                    return (
                      <button
                        type="button"
                        key={tag}
                        onClick={() => toggleTag(tag)}
                        aria-pressed={sel}
                        className={cn(
                          'press h-9 rounded-full border px-4 text-sm font-semibold transition-colors duration-fast',
                          sel
                            ? 'border-primary bg-primary text-white'
                            : 'border-divider bg-bg-card text-primary hover:border-primary/40',
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Textarea
                label={t('appCliente.eval.commentLabel')}
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={t('appCliente.eval.commentPlaceholder')}
              />

              <div>
                <p className="label">{t('appCliente.eval.photosLabel')}</p>
                <div className="flex flex-wrap gap-3">
                  {previews.map((url, i) => (
                    <div key={url} className="relative">
                      <img loading="lazy" decoding="async" src={url} className="h-20 w-20 rounded-xl object-cover" alt="" />
                      <button
                        type="button"
                        onClick={() => removeImage(i)}
                        className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-status-error text-white shadow-card"
                        aria-label={t('appCliente.eval.removePhoto')}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                  {images.length < 3 && (
                    <button
                      type="button"
                      onClick={pickImage}
                      className="press flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-divider bg-bg-card text-primary transition-colors hover:bg-bg"
                    >
                      <Camera className="h-6 w-6 text-accent-bright" />
                      <span className="text-xs font-semibold">{t('appCliente.eval.add')}</span>
                    </button>
                  )}
                </div>
                {images.length === 0 && <p className="mt-1 text-xs text-ink-muted">{t('appCliente.eval.photosHint')}</p>}
                <input ref={fileRef} type="file" accept="image/*" onChange={onFileChange} className="hidden" />
              </div>
            </div>
          </section>

          {error && <p className="text-sm font-semibold text-status-error">{error}</p>}
        </div>
      </div>

      <StickyActionBar stack>
        {/* Mesma largura da coluna do conteúdo. */}
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 md:px-6 lg:px-8">
          {!canSubmit && <p className="text-center text-sm text-ink-muted">{t('appCliente.eval.pickStars')}</p>}
          <Button size="lg" className="w-full" disabled={!canSubmit} loading={submitting} onClick={submit}>
            {t('appCliente.eval.submit')}
          </Button>
        </div>
      </StickyActionBar>
    </div>
  );
}
