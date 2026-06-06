// ============================================================================
// Edge Function: send-whatsapp-reminders
// ----------------------------------------------------------------------------
// Motor dos lembretes automáticos de agendamento. Roda por cron (ex: 1x/hora).
// Para cada clínica com lembretes ativos:
//   1. acha agendamentos que caem na janela (agora + antecedência)
//   2. monta a mensagem a partir do template da clínica
//   3. envia via adapter (simulado | evolution | meta) — número CENTRAL
//   4. registra no log (deduplicando por agendamento)
//
// Usa SERVICE ROLE (ignora RLS). NÃO exponha esta função sem proteção:
// o acesso é validado por CRON_SECRET (header x-cron-secret) ou pelo
// service_role no header Authorization.
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { getProvider } from './providers.ts';

const TZ = 'America/Sao_Paulo';

// Quanto tempo (em minutos) de "largura" a janela de busca tem. Deve casar com
// o intervalo do cron para não pular nem duplicar agendamentos. Default: 60min.
const WINDOW_MINUTES = Number(Deno.env.get('REMINDER_WINDOW_MINUTES') ?? '60');

interface ClinicConfig {
  clinica_id: string;
  antecedencia_horas: number;
  template_mensagem: string;
}

interface AppointmentRow {
  id: string;
  data_hora: string;
  clinica_id: string;
  cliente_id: string | null;
  acao_token: string | null;
  cliente: { nome_completo: string | null; telefone: string | null } | null;
  profissional: { nome_completo: string | null } | null;
  servicos: { nome: string | null } | null;
  clinica: { nome_comercial: string | null } | null;
}

// URL base da aplicação (sem barra no fim). Usada para montar o link de
// confirmação/cancelamento que vai no lembrete. Sem ela, o {{link}} fica vazio.
const APP_BASE_URL = (Deno.env.get('APP_BASE_URL') ?? '').replace(/\/$/, '');

/** Normaliza telefone BR para E.164 (só dígitos, com DDI 55). '' se inválido. */
function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  let d = raw.replace(/\D/g, '');
  if (!d) return '';
  // Remove zeros à esquerda de DDD discado (ex: 011 -> 11) só se vier sem DDI.
  if (d.length === 10 || d.length === 11) d = `55${d}`;
  // Já com DDI 55 e tamanho plausível (12 = fixo, 13 = celular).
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) return d;
  // Outros países / formatos já completos: aceita como veio.
  if (d.length >= 11) return d;
  return '';
}

/** Renderiza o template substituindo os placeholders {{...}}. */
function renderTemplate(tpl: string, appt: AppointmentRow): string {
  const dt = new Date(appt.data_hora);
  const data = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);
  const hora = new Intl.DateTimeFormat('pt-BR', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
  const link = APP_BASE_URL && appt.acao_token ? `${APP_BASE_URL}/lembrete/${appt.acao_token}` : '';
  const map: Record<string, string> = {
    cliente: appt.cliente?.nome_completo ?? 'cliente',
    clinica: appt.clinica?.nome_comercial ?? '',
    servico: appt.servicos?.nome ?? 'seu atendimento',
    profissional: appt.profissional?.nome_completo ?? 'nosso profissional',
    data,
    hora,
    // Link para confirmar/cancelar (abre a página; a ação é feita lá com 1 toque).
    link,
  };
  return tpl.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key) => map[key] ?? '');
}

function isAuthorized(req: Request): boolean {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const auth = req.headers.get('Authorization') ?? '';
  const provided = req.headers.get('x-cron-secret');
  if (cronSecret && provided === cronSecret) return true;
  if (serviceKey && auth === `Bearer ${serviceKey}`) return true;
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }
  if (!isAuthorized(req)) {
    return new Response(JSON.stringify({ error: 'unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false },
  });
  const provider = getProvider();

  const now = new Date();
  const summary = {
    provider: provider.name,
    clinicas: 0,
    candidatos: 0,
    enviados: 0,
    simulados: 0,
    falhas: 0,
    sem_telefone: 0,
    pulados_ja_enviados: 0,
  };

  // 1. Clínicas com lembretes ativos.
  const { data: configs, error: cfgErr } = await supabase
    .from('lembretes_config')
    .select('clinica_id, antecedencia_horas, template_mensagem')
    .eq('ativo', true);
  if (cfgErr) {
    return new Response(JSON.stringify({ error: cfgErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  for (const cfg of (configs ?? []) as ClinicConfig[]) {
    summary.clinicas++;
    const start = new Date(now.getTime() + cfg.antecedencia_horas * 3_600_000);
    const end = new Date(start.getTime() + WINDOW_MINUTES * 60_000);

    // 2. Agendamentos da clínica na janela, que ainda valem (não cancelados).
    const { data: appts, error: apptErr } = await supabase
      .from('agendamentos')
      .select(
        `id, data_hora, clinica_id, cliente_id, acao_token,
         cliente:cliente_id ( nome_completo, telefone ),
         profissional:profissional_id ( nome_completo ),
         servicos:servico_id ( nome ),
         clinica:clinica_id ( nome_comercial )`
      )
      .eq('clinica_id', cfg.clinica_id)
      .in('status', ['pendente', 'confirmado'])
      .gte('data_hora', start.toISOString())
      .lt('data_hora', end.toISOString());
    if (apptErr) {
      console.error(`[reminders] clínica ${cfg.clinica_id}: ${apptErr.message}`);
      continue;
    }

    const rows = (appts ?? []) as unknown as AppointmentRow[];
    if (rows.length === 0) continue;

    // 3. Filtra os que já têm log (dedupe). unique(agendamento_id) é o backstop.
    const ids = rows.map((r) => r.id);
    const { data: jaEnviados } = await supabase
      .from('lembretes_log')
      .select('agendamento_id')
      .in('agendamento_id', ids);
    const enviadosSet = new Set((jaEnviados ?? []).map((l) => l.agendamento_id));

    for (const appt of rows) {
      summary.candidatos++;
      if (enviadosSet.has(appt.id)) {
        summary.pulados_ja_enviados++;
        continue;
      }

      const telefone = normalizePhone(appt.cliente?.telefone);
      const mensagem = renderTemplate(cfg.template_mensagem, appt);

      let status: 'enviado' | 'simulado' | 'falha' | 'sem_telefone';
      let erro: string | null = null;

      if (!telefone) {
        status = 'sem_telefone';
        summary.sem_telefone++;
      } else {
        const result = await provider.send(telefone, mensagem);
        if (result.ok) {
          status = provider.name === 'simulado' ? 'simulado' : 'enviado';
          if (status === 'simulado') summary.simulados++;
          else summary.enviados++;
        } else {
          status = 'falha';
          erro = result.error ?? 'erro desconhecido';
          summary.falhas++;
        }
      }

      // 4b. Notificação IN-APP para o cliente (lembrete do dia, com data/hora).
      //     Mesma deduplicação do log (só roda uma vez por agendamento).
      if (appt.cliente_id) {
        const dt = new Date(appt.data_hora);
        const dataFmt = new Intl.DateTimeFormat('pt-BR', {
          timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric',
        }).format(dt);
        const horaFmt = new Intl.DateTimeFormat('pt-BR', {
          timeZone: TZ, hour: '2-digit', minute: '2-digit',
        }).format(dt);
        const comProf = appt.profissional?.nome_completo ? ` com ${appt.profissional.nome_completo}` : '';
        const { error: notifErr } = await supabase.from('notificacoes').insert({
          user_id: appt.cliente_id,
          clinica_id: cfg.clinica_id,
          titulo: 'Lembrete de agendamento',
          mensagem: `Você tem ${appt.servicos?.nome ?? 'um atendimento'} em ${dataFmt} às ${horaFmt}${comProf}.`,
          tipo: 'lembrete',
          metadata: { agendamento_id: appt.id },
        });
        if (notifErr) console.error(`[reminders] notif in-app falhou (${appt.id}): ${notifErr.message}`);
      }

      // 4. Log (dedupe por unique(agendamento_id) — ignora corrida).
      const { error: logErr } = await supabase.from('lembretes_log').insert({
        clinica_id: cfg.clinica_id,
        agendamento_id: appt.id,
        telefone: telefone || null,
        mensagem,
        status,
        provider: provider.name,
        erro,
      });
      if (logErr && !`${logErr.message}`.includes('duplicate')) {
        console.error(`[reminders] log falhou (${appt.id}): ${logErr.message}`);
      }
    }
  }

  return new Response(JSON.stringify(summary), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
