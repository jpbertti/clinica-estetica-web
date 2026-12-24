// Prints das telas do painel (admin e super admin), da área da cliente e do
// cadastro de clínica, para aprovar mudanças visuais.
//
// Roda no workflow "Prints do painel" (.github/workflows/prints.yml), contra o
// Supabase local do CI com o seed demo (dados fictícios) e o app compilado em
// http://127.0.0.1:3000. Guarda um print de página inteira por tela e largura
// (390, 1440 e 1920 px) em prints-painel/<largura>/<tela>.png.
//
// Antes dos prints, cria clientes e atendimentos FICTÍCIOS na clínica demo, para
// as listas e o painel não saírem vazios.
//
// Precisa de: API_URL, SERVICE_ROLE_KEY, DB_URL (supabase status -o env).
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const BASE = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const { API_URL, SERVICE_ROLE_KEY, DB_URL } = process.env;
for (const [k, v] of Object.entries({ API_URL, SERVICE_ROLE_KEY, DB_URL })) {
  if (!v) throw new Error(`Falta a variável ${k}.`);
}
const SAIDA = 'prints-painel';
const SLUG = 'bella-estetica';
const SENHA_SEED = '123456'; // senha das contas do seed demo
const SENHA_CLIENTE = 'senha-prints-123'; // clientes fictícias criadas aqui
const FUSO = 'America/Sao_Paulo';

const sql = (q) => execFileSync('psql', [DB_URL, '-XAtq', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const lit = (s) => `'${String(s).replace(/'/g, "''")}'`;

// ── Dados fictícios ─────────────────────────────────────────────────────────
const clinica = sql(`SELECT id FROM public.clinicas WHERE slug = ${lit(SLUG)}`);
assert.ok(clinica, 'rode o seed demo antes');

async function novaCliente(nome) {
  const email = `${nome.toLowerCase().normalize('NFD').replace(/[^a-z ]/g, '').replace(/ /g, '.')}.prints@exemplo.com`;
  const r = await fetch(`${API_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: SENHA_CLIENTE, email_confirm: true, user_metadata: { nome_completo: nome, telefone: '11988887777' } }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Auth admin users: ${r.status} ${JSON.stringify(j)}`);
  sql(`INSERT INTO public.clinica_clientes (clinica_id, cliente_id, origem) VALUES (${lit(clinica)}, ${lit(j.id)}, 'servidor') ON CONFLICT DO NOTHING`);
  return j.id;
}
const clientes = [];
for (const nome of ['Mariana Souza', 'Juliana Prado', 'Beatriz Lopes', 'Larissa Rocha', 'Camila Nunes']) {
  clientes.push(await novaCliente(nome));
}
const cliente = clientes[0];

// Atendimentos concluídos nos últimos dias e alguns confirmados para amanhã.
const servicos = sql(`SELECT s.id || '|' || ps.profissional_id FROM public.servicos s
  JOIN public.profissional_servicos ps ON ps.servico_id = s.id
  WHERE s.clinica_id = ${lit(clinica)} AND s.ativo ORDER BY s.nome`).split('\n').filter(Boolean);
assert.ok(servicos.length, 'serviços do seed demo não encontrados');
clientes.forEach((c, i) => {
  // A primeira cliente (a que entra nos prints) tem dois no mesmo dia, nos
  // próximos e no histórico, para mostrar o espaço entre os cartões.
  const extras = i === 0 ? [[1, '16:00', 'confirmado'], [-(i + 2), '16:00', 'cancelado']] : [];
  for (const [dia, hora, status] of [[-(i + 2), '10:00', 'concluido'], [-(i + 9), '15:00', 'concluido'], [1, `${9 + i}:00`, 'confirmado'], ...extras]) {
    const [s, p] = servicos[(i + dia + 20) % servicos.length].split('|');
    // Uma regra do banco (horário, conflito) pode recusar um horário: segue sem ele.
    try {
      sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
         SELECT ${lit(clinica)}, ${lit(c)}, ${lit(p)}, s.id,
                (((now() AT TIME ZONE '${FUSO}')::date + ${dia}) + time ${lit(hora)}) AT TIME ZONE '${FUSO}',
                -- A regra chk_data_hora_futura compara com criado_em: o passado nasce no passado.
                LEAST(now(), (((now() AT TIME ZONE '${FUSO}')::date + ${dia}) AT TIME ZONE '${FUSO}')), s.preco, ${lit(status)}
           FROM public.servicos s WHERE s.id = ${lit(s)}`);
    } catch (e) {
      console.log(`atendimento pulado (${dia} ${hora}): ${String(e.stderr ?? e.message).split('\n')[0]}`);
    }
  }
});

// Política de faltas (13.2): ligada na clínica demo, e a primeira cliente com
// duas faltas (uma com taxa pendente) e um cancelamento fora do prazo com valor
// a devolver. Ocorrências gravadas direto, como o gatilho gravaria.
try {
  sql(`INSERT INTO public.politica_faltas (clinica_id, sinal_ativo, sinal_faltas, bloqueio_ativo, bloqueio_faltas, taxa_ativa, taxa_tipo, taxa_valor, taxa_na_falta)
       VALUES (${lit(clinica)}, true, 2, true, 3, true, 'percentual', 30, true) ON CONFLICT (clinica_id) DO NOTHING`);
  const [s, p] = servicos[0].split('|');
  for (const [dia, status, tipo, taxa, abatida, devolver, taxaStatus] of [
    [-20, 'no_show', 'falta', 45, 0, 0, 'pendente'],
    [-45, 'no_show', 'falta', null, 0, 0, null],
    [-30, 'cancelado', 'cancelamento_tardio', 30, 30, 70, 'quitada'],
  ]) {
    const ag = sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status, reembolso_pendente)
       SELECT ${lit(clinica)}, ${lit(cliente)}, ${lit(p)}, s.id,
              (((now() AT TIME ZONE '${FUSO}')::date + ${dia}) + time '11:00') AT TIME ZONE '${FUSO}',
              (((now() AT TIME ZONE '${FUSO}')::date + ${dia - 3}) AT TIME ZONE '${FUSO}'), s.preco, ${lit(status)}, ${devolver > 0}
         FROM public.servicos s WHERE s.id = ${lit(s)} RETURNING id`);
    sql(`INSERT INTO public.faltas_ocorrencias (clinica_id, cliente_id, agendamento_id, tipo, data_hora, taxa_valor, taxa_abatida, devolver, taxa_status)
       SELECT clinica_id, cliente_id, id, ${lit(tipo)}, data_hora, ${taxa ?? 'NULL'}, ${abatida}, ${devolver}, ${taxaStatus ? lit(taxaStatus) : 'NULL'}
         FROM public.agendamentos WHERE id = ${lit(ag)}`);
  }
} catch (e) {
  console.log(`faltas puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Política de faltas, telas da cliente (13.2, PR C). A Mariana tem duas faltas:
// a reserva dela pede sinal. Um atendimento nas próximas horas reservado pelo
// app com a taxa de 30% (cancelar fora do prazo), uma reserva que espera o
// sinal e o aviso de reserva cancelada sem o sinal.
let agTaxa = '';
let tokenTaxa = '';
let agSinal = '';
const reservaDaMariana = (quando, colunas, valores) => {
  for (const sp of servicos) {
    const [s0, p0] = sp.split('|');
    try {
      return sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status, criado_pela_cliente${colunas})
         SELECT ${lit(clinica)}, ${lit(cliente)}, ${lit(p0)}, s.id, ${quando}, now(), s.preco, 'confirmado', true${valores}
           FROM public.servicos s WHERE s.id = ${lit(s0)} RETURNING id || '|' || acao_token`);
    } catch {
      // horário ocupado: tenta o próximo serviço
    }
  }
  return '';
};
try {
  for (let h = 3; h <= 22 && !agTaxa; h += 1) {
    [agTaxa, tokenTaxa] = reservaDaMariana(
      `date_trunc('hour', now()) + interval '${h} hours'`,
      ', politica_taxa',
      `, '{"tipo": "percentual", "valor": 30, "na_falta": true}'::jsonb`,
    ).split('|');
  }
  for (const hora of ['10:00', '13:00', '17:00'] ) {
    agSinal = reservaDaMariana(
      `((now() AT TIME ZONE '${FUSO}')::date + 5 + time ${lit(hora)}) AT TIME ZONE '${FUSO}'`,
      ', sinal_exigido_ate',
      `, now() + interval '3 hours'`,
    ).split('|')[0];
    if (agSinal) break;
  }
  if (agSinal) sql(`UPDATE public.agendamentos SET status = 'pendente' WHERE id = ${lit(agSinal)}`);
  sql(`INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
       VALUES (${lit(cliente)}, ${lit(clinica)}, 'Reserva cancelada',
               'Sua reserva de Limpeza de pele em 28/12 às 10:00 foi cancelada porque o sinal não foi pago a tempo.',
               'reserva_sem_sinal',
               jsonb_build_object('url', '/c/${SLUG}', 'link', '/c/${SLUG}',
                 'i18n', jsonb_build_object('titleKey', 'notificacoes.semSinal.title', 'msgKey', 'notificacoes.semSinal.msg',
                   'params', jsonb_build_object('servico', 'Limpeza de pele', 'quando', '28/12 10:00'))))`);
} catch (e) {
  console.log(`faltas da cliente puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Agenda em tela cheia: amanhã é um dia cheio, com atendimentos de até cinco
// profissionais em horários e status variados (gatilhos desligados só aqui, para
// a regra de conflito não recusar os encaixes).
try {
  const porProf = new Map();
  for (const sp of servicos) {
    const [s, p] = sp.split('|');
    porProf.set(p, [...(porProf.get(p) ?? []), s]);
  }
  // O cancelado das 10:00 cai junto de um ativo: a faixa dele fica por baixo, sem dividir a largura.
  const HORARIOS = [['08:30', 'confirmado'], ['10:00', 'pendente'], ['11:00', 'confirmado'], ['14:00', 'confirmado'],
    ['15:30', 'pendente'], ['17:00', 'confirmado'], ['18:30', 'cancelado'], ['10:00', 'cancelado']];
  const linhas = [];
  [...porProf.entries()].slice(0, 5).forEach(([p, ss], pi) => {
    HORARIOS.forEach(([h, st], hi) => {
      if ((hi + pi) % 3 === 2) return; // cada coluna com folgas em horas diferentes
      linhas.push(`SELECT ${lit(clinica)}::uuid, ${lit(clientes[(hi + pi) % clientes.length])}::uuid, ${lit(p)}::uuid, s.id,
        (((now() AT TIME ZONE '${FUSO}')::date + 1) + time '${h}') AT TIME ZONE '${FUSO}', now(), s.preco, '${st}'
        FROM public.servicos s WHERE s.id = ${lit(ss[(hi + pi) % ss.length])}`);
    });
  });
  sql(`ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
       INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
       ${linhas.join('\n UNION ALL ')};
       ALTER TABLE public.agendamentos ENABLE TRIGGER USER;`);
} catch (e) {
  console.log(`dia cheio pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Tela cheia num dia quase vazio: depois de amanhã, um atendimento só, às 13:00.
try {
  const [s, p] = servicos[0].split('|');
  sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
       SELECT ${lit(clinica)}, ${lit(clientes[1])}, ${lit(p)}, s.id,
              (((now() AT TIME ZONE '${FUSO}')::date + 2) + time '13:00') AT TIME ZONE '${FUSO}', now(), s.preco, 'pendente'
         FROM public.servicos s WHERE s.id = ${lit(s)}`);
} catch (e) {
  console.log(`dia com um atendimento pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Avaliações dos atendimentos concluídos (aparecem na página da clínica).
const COMENTARIOS = [
  'Atendimento impecável, saí muito satisfeita.',
  'Ambiente tranquilo e profissional atenciosa.',
  'Gostei do resultado, voltarei com certeza.',
  null,
  'Pontual e cuidadosa do início ao fim.',
];
try {
  sql(`INSERT INTO public.avaliacoes (agendamento_id, clinica_id, cliente_id, profissional_id, nota, comentario, criado_em)
       SELECT a.id, a.clinica_id, a.cliente_id, a.profissional_id,
              (ARRAY[5, 5, 4, 5, 4, 3])[1 + (row_number() OVER (ORDER BY a.data_hora) % 6)],
              (ARRAY[${COMENTARIOS.map((c) => (c == null ? 'NULL' : lit(c))).join(', ')}]::text[])[1 + (row_number() OVER (ORDER BY a.data_hora) % ${COMENTARIOS.length})],
              a.data_hora + interval '3 hours'
         FROM public.agendamentos a
        WHERE a.status = 'concluido' AND a.cliente_id IN (${clientes.map(lit).join(', ')})
       ON CONFLICT (agendamento_id) DO NOTHING`);
} catch (e) {
  console.log(`avaliações puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Satisfação (12.5): link do Google da clínica e um atendimento de ontem que a
// Mariana ainda não avaliou. Ele é concluído por UPDATE, para o gatilho mandar o
// convite "Como foi seu atendimento?". As notas 3 acima entram em "Para retornar".
let agAvaliar = '';
try {
  sql(`UPDATE public.configuracoes_clinica SET link_avaliacao_google = 'https://g.page/r/exemplo-prints/review'
        WHERE clinica_id = ${lit(clinica)}`);
  const [s, p] = servicos[0].split('|');
  agAvaliar = sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
       SELECT ${lit(clinica)}, ${lit(cliente)}, ${lit(p)}, s.id,
              (((now() AT TIME ZONE '${FUSO}')::date - 1) + time '18:00') AT TIME ZONE '${FUSO}',
              (((now() AT TIME ZONE '${FUSO}')::date - 1) AT TIME ZONE '${FUSO}'), s.preco, 'confirmado'
         FROM public.servicos s WHERE s.id = ${lit(s)}
       RETURNING id`);
  sql(`UPDATE public.agendamentos SET status = 'concluido' WHERE id = ${lit(agAvaliar)}`);
} catch (e) {
  agAvaliar = '';
  console.log(`satisfação pulada: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}
// Avalia pela tela e apaga a nota depois, para cada largura repetir o caminho.
const avaliarComNota = (nota) => async (page) => {
  await page.getByRole('radio', { name: `${nota} estrelas` }).click();
  await page.getByRole('button', { name: 'Enviar avaliação' }).click();
  await page.waitForURL((u) => u.pathname === '/avaliar-sucesso');
  await page.getByRole('button', { name: /Google/ }).first().waitFor();
};
const notaBaixada = [];
const apagarNota = () => sql(`DELETE FROM public.avaliacoes WHERE agendamento_id = ${lit(agAvaliar)}`);

// Despesas do financeiro (item 11.1): uma atrasada, umas pagas, umas a vencer
// e o aluguel repetindo todo mês.
try {
  sql(`WITH base AS (SELECT (now() AT TIME ZONE '${FUSO}')::date AS hoje),
        serie AS (SELECT gen_random_uuid() AS id)
   INSERT INTO public.contas (clinica_id, titulo, categoria, valor, tipo_conta, status_pagamento,
                              data_vencimento, data_pagamento, forma_pagamento, fornecedor, despesa, serie_id)
   SELECT ${lit(clinica)}, d.titulo, d.categoria, d.valor, 'pagar', d.status,
          b.hoje + d.dias, CASE WHEN d.status = 'pago' THEN now() - interval '1 day' END,
          d.forma, d.fornecedor, true, CASE WHEN d.serie THEN s.id END
     FROM base b, serie s, (VALUES
       ('Conta de luz', 'outros', 286.40, 'pendente', -6, 'boleto', 'Energia Exemplo', false),
       ('Toxina botulínica (caixa)', 'insumos', 1890.00, 'pago', -3, 'pix', 'Distribuidora Exemplo', false),
       ('Pró-labore', 'pessoal', 3500.00, 'pago', -2, 'transferencia', NULL, false),
       ('Anúncios no Instagram', 'marketing', 450.00, 'pendente', 0, 'cartao_credito', NULL, false),
       ('Simples Nacional', 'impostos', 812.75, 'pendente', 5, 'boleto', NULL, false),
       ('Aluguel da sala', 'aluguel', 2800.00, 'pendente', 8, 'boleto', 'Imobiliária Exemplo', true)
     ) AS d(titulo, categoria, valor, status, dias, forma, fornecedor, serie)`);
} catch (e) {
  console.log(`despesas puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Endereço e WhatsApp fictícios da clínica (o seed demo não tem), para os links
// de Maps e WhatsApp nos detalhes do atendimento.
try {
  sql(`UPDATE public.configuracoes_clinica
          SET endereco = 'Rua das Flores, 100 - Jardins, São Paulo - SP', whatsapp = '11999990000'
        WHERE clinica_id = ${lit(clinica)}`);
} catch (e) {
  console.log(`endereço pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Pacote da cliente com a sessão 1 marcada daqui a 2 dias, às 14h: a sessão 2
// só abre a partir do dia seguinte (regra da ordem das sessões).
try {
  sql(`WITH tpl AS (
          SELECT t.id, t.valor_total, t.quantidade_sessoes, ps.servico_id,
                 (SELECT pp.profissional_id FROM public.profissional_pacotes pp WHERE pp.pacote_id = t.id ORDER BY 1 LIMIT 1) AS prof
            FROM public.pacotes_templates t
            JOIN public.pacote_servicos ps ON ps.pacote_id = t.id
           WHERE t.clinica_id = ${lit(clinica)} AND t.ativo
           ORDER BY t.valor_total LIMIT 1),
        contrato AS (
          INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, profissional_id, valor_pago, sessoes_totais, status, pago)
          SELECT ${lit(clinica)}, tpl.id, ${lit(cliente)}, tpl.prof, tpl.valor_total, tpl.quantidade_sessoes, 'ativo', false FROM tpl
          RETURNING id)
   INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status,
                                    pacote_contratado_id, sessao_numero)
   SELECT ${lit(clinica)}, ${lit(cliente)}, tpl.prof, tpl.servico_id,
          (((now() AT TIME ZONE '${FUSO}')::date + 2) + time '14:00') AT TIME ZONE '${FUSO}', 0, 'confirmado', contrato.id, 1
     FROM tpl, contrato`);
} catch (e) {
  console.log(`pacote pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Pagamento online (Etapa 6, item 3): selos que só o servidor grava. A trava
// do banco só deixa gravar pago_online e valor_pago_online com
// app.pagamento_gateway ligado, como fazem fn_pagamento_confirmar e estornar.
// - Meus pacotes: um pago online e um escolhido online ainda em aberto.
// - Agenda: um atendimento todo pago online e um com sinal online de 30%.
try {
  sql(`SELECT set_config('app.pagamento_gateway', 'on', false);
       WITH tpl AS (
          SELECT t.id, t.valor_total, t.quantidade_sessoes,
                 (SELECT pp.profissional_id FROM public.profissional_pacotes pp WHERE pp.pacote_id = t.id ORDER BY 1 LIMIT 1) AS prof
            FROM public.pacotes_templates t
           WHERE t.clinica_id = ${lit(clinica)} AND t.ativo
           ORDER BY t.valor_total DESC LIMIT 1)
       INSERT INTO public.pacotes_contratados (clinica_id, template_id, cliente_id, profissional_id, valor_pago, sessoes_totais,
                                               status, pago, pago_online, pago_em, forma_pagamento, pagamento_escolha, criado_em)
       SELECT ${lit(clinica)}, tpl.id, ${lit(cliente)}, tpl.prof, tpl.valor_total, tpl.quantidade_sessoes,
              'ativo', v.pago, v.pago, CASE WHEN v.pago THEN now() END, CASE WHEN v.pago THEN 'pix' END, 'online', now() - v.idade
         FROM tpl, (VALUES (true, interval '3 days'), (false, interval '1 hour')) AS v(pago, idade);
       WITH s AS (
          SELECT a.servico_id, a.profissional_id FROM public.agendamentos a
           WHERE a.cliente_id = ${lit(cliente)} AND a.pacote_contratado_id IS NULL ORDER BY a.data_hora LIMIT 1)
       INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, valor_total, status,
                                        pago, valor_pago, valor_pago_online, pagamento_tipo, forma_pagamento, data_pagamento)
       SELECT ${lit(clinica)}, ${lit(cliente)}, s.profissional_id, s.servico_id,
              (((now() AT TIME ZONE '${FUSO}')::date + v.dias) + time '10:00') AT TIME ZONE '${FUSO}', 200, 'confirmado',
              v.pago, v.online, v.online, v.tipo, 'pix', now()
         FROM s, (VALUES (3, true, 200.00, 'total'), (4, false, 60.00, 'sinal')) AS v(dias, pago, online, tipo);
       SELECT set_config('app.pagamento_gateway', 'off', false);`);
} catch (e) {
  console.log(`pagamento online pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Recebimentos fictícios (este mês e o anterior) para o fluxo e o resultado do
// financeiro: atendimentos, um pacote e uma venda de produto, já pagos.
try {
  sql(`INSERT INTO public.contas (clinica_id, titulo, valor, tipo_conta, status_pagamento, categoria,
                                  forma_pagamento, data_vencimento, data_pagamento)
       SELECT ${lit(clinica)}, r.titulo, r.valor, 'receber', 'pago', r.categoria, r.forma,
              ((now() AT TIME ZONE '${FUSO}')::date + r.dias),
              (((now() AT TIME ZONE '${FUSO}')::date + r.dias) + time '15:00') AT TIME ZONE '${FUSO}'
         FROM (VALUES
           ('Limpeza de pele', 'procedimento', 150.00, 'pix', -1),
           ('Massagem relaxante', 'procedimento', 120.00, 'cartao_credito', -3),
           ('Drenagem linfática', 'procedimento', 180.00, 'dinheiro', -4),
           ('Pacote Corporal Detox', 'pacote', 1100.00, 'cartao_credito', -6),
           ('Sérum facial', 'venda_produto', 89.90, 'pix', -2),
           ('Limpeza de pele', 'procedimento', 150.00, 'pix', -33),
           ('Massagem relaxante', 'procedimento', 120.00, 'pix', -36),
           ('Pacote Facial Glow', 'pacote', 650.00, 'cartao_credito', -40)
         ) AS r(titulo, categoria, valor, forma, dias)`);
} catch (e) {
  console.log(`recebimentos pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Comissão (item 11.1.5): cinco atendimentos concluídos ficam pagos, com 30% de
// comissão (gatilhos desligados só nesta marcação: não mexe em caixa nem
// estoque). Os dois primeiros são fechados de verdade, pela função do banco e
// como o admin, para o histórico e o print do recibo; os outros ficam a pagar.
let profComissao = '';
let emailProfComissao = '';
try {
  profComissao = sql(`SELECT a.profissional_id FROM public.agendamentos a
                       WHERE a.clinica_id = ${lit(clinica)} AND a.status = 'concluido' AND NOT a.pago
                       GROUP BY 1 ORDER BY count(*) DESC LIMIT 1`);
  emailProfComissao = sql(`SELECT email FROM public.perfis WHERE id = ${lit(profComissao)}`);
  const admin = sql(`SELECT profissional_id FROM public.profissional_clinicas
                      WHERE clinica_id = ${lit(clinica)} AND papel = 'admin' AND ativo ORDER BY 1 LIMIT 1`);
  sql(`ALTER TABLE public.agendamentos DISABLE TRIGGER USER;
       UPDATE public.agendamentos a
          SET pago = true, valor_pago = a.valor_total, forma_pagamento = 'pix',
              data_pagamento = a.data_hora + interval '1 hour', valor_comissao = round(a.valor_total * 0.30, 2)
        WHERE a.id IN (SELECT id FROM public.agendamentos
                        WHERE clinica_id = ${lit(clinica)} AND profissional_id = ${lit(profComissao)}
                          AND status = 'concluido' AND NOT pago
                        ORDER BY data_hora LIMIT 5);
       ALTER TABLE public.agendamentos ENABLE TRIGGER USER;`);
  const ate = sql(`SELECT ((data_pagamento AT TIME ZONE '${FUSO}')::date)::text FROM public.agendamentos
                    WHERE clinica_id = ${lit(clinica)} AND profissional_id = ${lit(profComissao)} AND pago
                    ORDER BY data_pagamento OFFSET 1 LIMIT 1`);
  sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(admin)}, 'role', 'authenticated', 'aal', 'aal1')::text, true);
       SELECT public.fechar_comissao(${lit(clinica)}, ${lit(profComissao)}, (${lit(ate)}::date - 30), ${lit(ate)}::date,
                                     'pix', (now() AT TIME ZONE '${FUSO}')::date, 'Comissão das primeiras semanas');`);
} catch (e) {
  console.log(`comissão pulada: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Retornos (12.1 e 12.2): o primeiro serviço pede retorno em 30 dias e cinco
// clientes fictícias só têm atendimentos antigos: duas com o retorno atrasado,
// uma vencendo nesta semana e duas sumidas (75 e 100 dias, num serviço sem
// retorno: quem tem retorno atrasado fica só na aba Retornos). Uma já recebeu
// o aviso automático.
try {
  const [sRet, pRet] = servicos[0].split('|');
  const [sSem, pSem] = (servicos.find((x) => x.split('|')[0] !== sRet) ?? servicos[0]).split('|');
  sql(`UPDATE public.servicos SET retorno_dias = 30 WHERE id = ${lit(sRet)}`);
  for (const [nome, dias, sumida] of [['Renata Alves', -40], ['Fernanda Lima', -33], ['Patrícia Gomes', -26], ['Tatiane Reis', -75, true], ['Sandra Moura', -100, true]]) {
    const [s, p] = sumida ? [sSem, pSem] : [sRet, pRet];
    const c = await novaCliente(nome);
    const ag = sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
       SELECT ${lit(clinica)}, ${lit(c)}, ${lit(p)}, s.id,
              (((now() AT TIME ZONE '${FUSO}')::date + ${dias}) + time '11:00') AT TIME ZONE '${FUSO}',
              (((now() AT TIME ZONE '${FUSO}')::date + ${dias}) AT TIME ZONE '${FUSO}'), s.preco, 'concluido'
         FROM public.servicos s WHERE s.id = ${lit(s)} RETURNING id`);
    if (nome === 'Renata Alves') {
      sql(`INSERT INTO public.retornos_contatos (clinica_id, cliente_id, tipo, agendamento_id, servico_id, canal, email, criado_em)
           VALUES (${lit(clinica)}, ${lit(c)}, 'retorno', ${lit(ag)}, ${lit(s)}, 'automatico', true, now() - interval '17 days')`);
    }
  }
} catch (e) {
  console.log(`retornos pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Aniversariantes (12.3): a Mariana faz aniversário hoje e já recebeu os
// parabéns pelo app (cupom de presente e notificação); a Juliana faz daqui a
// 3 dias e a Beatriz daqui a 5. A Larissa fica sem data (a ficha oferece preencher).
let temAniversarios = false;
try {
  const admAniv = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  const hojeSp = `(now() AT TIME ZONE '${FUSO}')::date`;
  for (const [c, anos, dias] of [[clientes[0], 34, 0], [clientes[1], 29, 3], [clientes[2], 41, 5]]) {
    sql(`UPDATE public.perfis SET data_nascimento = (${hojeSp} + ${dias}) - interval '${anos} years' WHERE id = ${lit(c)}`);
  }
  sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(admAniv)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);
       SELECT public.enviar_parabens(${lit(clinica)}, ${lit(clientes[0])}, 'app');`);
  temAniversarios = true;
} catch (e) {
  console.log(`aniversários pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Lado da cliente (PR C): o aviso de retorno na notificação da Mariana, o link
// do serviço e o token da página "parar de receber".
let tokenRetorno = '';
let servicoRetorno = '';
try {
  servicoRetorno = servicos[0].split('|')[0];
  tokenRetorno = sql(`SELECT retorno_token FROM public.clinica_clientes WHERE clinica_id = ${lit(clinica)} AND cliente_id = ${lit(cliente)}`);
  sql(`INSERT INTO public.notificacoes (user_id, clinica_id, titulo, mensagem, tipo, metadata)
       SELECT ${lit(cliente)}, ${lit(clinica)}, 'Hora do retorno',
              c.nome_comercial || ': oi, Mariana! Já está na hora do retorno de ' || s.nome || '. Quer agendar?', 'retorno',
              jsonb_build_object('link', '/c/${SLUG}/servico-detalhes?id=' || s.id, 'url', '/c/${SLUG}/servico-detalhes?id=' || s.id,
                                 'servicoId', s.id, 'clinicaSlug', ${lit(SLUG)}, 'tipoRetorno', 'retorno')
         FROM public.clinicas c, public.servicos s WHERE c.id = ${lit(clinica)} AND s.id = ${lit(servicoRetorno)}`);
} catch (e) {
  console.log(`retorno da cliente pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Evolução por sessão (item 11.3), da Mariana: uma fechada com adendo, uma
// aberta (com um produto vencido na data) e um atendimento concluído hoje sem
// evolução (o selo "Evolução pendente" na agenda e a tela da evolução nova).
// Gravadas pelas funções do banco, como a profissional de cada atendimento.
let agEvolucaoFechada = '';
let agEvolucaoAberta = '';
let agEvolucaoNova = '';
try {
  const comoProf = (ag) => {
    const prof = sql(`SELECT profissional_id FROM public.agendamentos WHERE id = ${lit(ag)}`);
    return `SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(prof)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);`;
  };
  const concluidos = sql(`SELECT id FROM public.agendamentos
                           WHERE cliente_id = ${lit(cliente)} AND status = 'concluido' AND pacote_contratado_id IS NULL
                           ORDER BY data_hora DESC`).split('\n').filter(Boolean);
  [agEvolucaoAberta, agEvolucaoFechada] = concluidos;
  sql(`${comoProf(agEvolucaoFechada)}
       SELECT public.salvar_evolucao(${lit(agEvolucaoFechada)}, 'Aplicação de toxina botulínica no terço superior.',
         ARRAY['Testa', 'Glabela', 'Pés de galinha'],
         '[{"nome": "Diluição", "valor": "2,5 ml de soro"}, {"nome": "Agulha", "valor": "30G 4 mm"}]'::jsonb,
         NULL, 'Não deitar por 4 horas e não massagear a região. Retorno em 15 dias.',
         ('[{"produto": "Toxina botulínica 100U", "lote": "C3456A", "validade": "' || ((now() + interval '300 days')::date) || '", "quantidade": 24, "unidade": "U"}]')::jsonb,
         (SELECT jsonb_agg(jsonb_build_object('vista', 'rosto', 'x', p[1], 'y', p[2], 'produto', 'Toxina botulínica 100U', 'quantidade', p[3], 'unidade', 'U'))
            FROM (VALUES (ARRAY[38, 26, 2]), (ARRAY[50, 24, 2]), (ARRAY[62, 26, 2]), (ARRAY[45, 37, 4]), (ARRAY[55, 37, 4]),
                         (ARRAY[23, 42, 3]), (ARRAY[25, 49, 2]), (ARRAY[77, 42, 3]), (ARRAY[75, 49, 2])) v(p)));
       SELECT set_config('request.jwt.claims', '{}', false);
       ALTER TABLE public.evolucoes DISABLE TRIGGER trg_evolucoes_trava;
       UPDATE public.evolucoes SET criado_em = now() - interval '9 days', fecha_em = now() - interval '8 days'
        WHERE agendamento_id = ${lit(agEvolucaoFechada)};
       ALTER TABLE public.evolucoes ENABLE TRIGGER trg_evolucoes_trava;
       ${comoProf(agEvolucaoFechada)}
       SELECT public.adicionar_adendo_evolucao(e.id, 'Correção: foram 22 U, e não 24. Retorno marcado para daqui a 15 dias.')
         FROM public.evolucoes e WHERE e.agendamento_id = ${lit(agEvolucaoFechada)};`);
  sql(`${comoProf(agEvolucaoAberta)}
       SELECT public.salvar_evolucao(${lit(agEvolucaoAberta)}, 'Preenchimento labial com ácido hialurônico.',
         ARRAY['Lábios'], '[]'::jsonb, 'Leve edema no lábio superior, esperado.', 'Compressa fria nas primeiras 24 horas.',
         ('[{"produto": "Ácido hialurônico 1 ml", "lote": "HA-22981", "validade": "' || ((now() - interval '20 days')::date) || '", "quantidade": 1, "unidade": "seringa"},
           {"produto": "Anestésico tópico", "lote": "AT-0457", "validade": "' || ((now() + interval '200 days')::date) || '", "quantidade": null, "unidade": null}]')::jsonb,
         '[{"vista": "rosto", "x": 40, "y": 67, "produto": "Ácido hialurônico 1 ml", "quantidade": 0.3, "unidade": "ml"},
           {"vista": "rosto", "x": 50, "y": 66, "produto": "Ácido hialurônico 1 ml", "quantidade": 0.4, "unidade": "ml"},
           {"vista": "rosto", "x": 60, "y": 67, "produto": "Ácido hialurônico 1 ml", "quantidade": 0.3, "unidade": "ml"}]'::jsonb);`);
  const [s0, p0] = servicos[0].split('|');
  agEvolucaoNova = sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
     SELECT ${lit(clinica)}, ${lit(cliente)}, ${lit(p0)}, s.id,
            (((now() AT TIME ZONE '${FUSO}')::date) + time '08:00') AT TIME ZONE '${FUSO}',
            (((now() AT TIME ZONE '${FUSO}')::date) AT TIME ZONE '${FUSO}'), s.preco, 'concluido'
       FROM public.servicos s WHERE s.id = ${lit(s0)} RETURNING id`);
} catch (e) {
  console.log(`evoluções puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Orientações pós-procedimento (14.4): um modelo ligado ao serviço do
// atendimento aberto, enviado na conclusão (lido) e outro enviado à mão
// (ainda não lido), com a notificação da cliente. Pelas funções do banco.
let modeloOrientacao = '';
let orientacaoLer = '';
try {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  const ultima = (s) => s.split('\n').filter(Boolean).pop();
  const servicoAg = sql(`SELECT servico_id FROM public.agendamentos WHERE id = ${lit(agEvolucaoAberta)}`);
  const prof = sql(`SELECT profissional_id FROM public.agendamentos WHERE id = ${lit(agEvolucaoAberta)}`);
  modeloOrientacao = ultima(sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(adm)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);
     SELECT public.salvar_orientacao_modelo(${lit(clinica)}, NULL, 'Cuidados após o preenchimento labial',
       ${lit('Olá, {{cliente}}! Estes são os cuidados para os próximos dias:\n- Compressa fria nas primeiras 24 horas.\n- Evitar beijar, maquiagem nos lábios e canudo por 24 horas.\n- Não fazer exercício físico nem ir à sauna por 48 horas.\n- O inchaço é esperado e diminui em até 5 dias.\nQualquer dúvida, fale com a {{profissional}}.')},
       '[{"nome": "Protetor labial FPS 30", "uso": "Várias vezes ao dia, por 15 dias."}, {"nome": "Pomada de arnica", "uso": "Duas vezes ao dia, se aparecer roxo."}]'::jsonb,
       ARRAY[${lit(servicoAg)}]::uuid[]);`));
  sql(`SELECT set_config('request.jwt.claims', '{}', false);
       SELECT public.fn_orientacoes_registrar(${lit(agEvolucaoAberta)}, m.id, m.titulo, m.texto, m.produtos, 'automatico', NULL)
         FROM public.orientacoes_modelo m WHERE m.id = ${lit(modeloOrientacao)};
       UPDATE public.orientacoes_enviadas SET criado_em = now() - interval '2 days', lida_em = now() - interval '1 day'
        WHERE agendamento_id = ${lit(agEvolucaoAberta)};`);
  orientacaoLer = ultima(sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(prof)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);
     SELECT public.enviar_orientacoes(${lit(agEvolucaoAberta)}, NULL, 'Lembrete: retorno em 15 dias',
       ${lit('Olá! Passando para lembrar do retorno em 15 dias para avaliar o resultado.\n- Continue com o protetor labial.\n- Se o inchaço não diminuir, fale com a gente.')},
       '[{"nome": "Protetor labial FPS 30", "uso": "Várias vezes ao dia."}]'::jsonb);`));
  sql(`SELECT set_config('request.jwt.claims', '{}', false)`);
} catch (e) {
  console.log(`orientações puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Orçamentos da Mariana (item 11.2): um aprovado com produto a entregar, um
// enviado (o link que a cliente abre) e um rascunho. Gravados pelas funções do
// banco, como a admin; a aprovação vem pelo token, como a cliente.
let orcAprovado = '';
let orcEnviado = '';
let orcRascunho = '';
let tokenOrcamento = '';
// Pagamento online do orçamento (11.2, PR C2): um aprovado para pagar online
// (ainda sem pagar), um com o sinal pago (contrato "Pago (parcial)") e um pago
// inteiro (produto pago online, entregue sem caixa). Os pagamentos são
// confirmados direto pela função do banco, como o webhook faria.
let orcPagar = '';
let tokenPagar = '';
let orcPagoTotal = '';
try {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  const comoAdm = `SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(adm)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);`;
  const ultima = (saida) => saida.split('\n').filter(Boolean).pop();
  const [s0, p0] = servicos[0].split('|');
  const [s1] = (servicos[1] ?? servicos[0]).split('|');
  const preco = (id) => sql(`SELECT preco FROM public.servicos WHERE id = ${lit(id)}`);
  const pacote = sql(`SELECT id || '|' || valor_total FROM public.pacotes_templates WHERE clinica_id = ${lit(clinica)} AND ativo ORDER BY valor_total LIMIT 1`);
  // O seed não tem produto: um fictício, com estoque para a entrega.
  const produto = sql(`INSERT INTO public.produtos (clinica_id, nome, preco_venda, estoque_atual, categoria)
     VALUES (${lit(clinica)}, 'Protetor solar FPS 50', 89.90, 20, 'Cuidados em casa')
     RETURNING id || '|' || preco_venda`);
  const item = (tipo, id, quantidade, valor) => ({ tipo, id, quantidade, valor_unitario: Number(valor) });
  const salvar = (itens, extra = '') =>
    ultima(sql(`${comoAdm}
      SELECT public.salvar_orcamento(p_id => NULL, p_clinica => ${lit(clinica)}, p_cliente => ${lit(cliente)},
        p_profissional => ${lit(p0)}, p_itens => ${lit(JSON.stringify(itens))}::jsonb,
        p_validade => (now() AT TIME ZONE '${FUSO}')::date + 15${extra});`));
  const comProduto = produto ? [item('produto', produto.split('|')[0], 2, produto.split('|')[1])] : [];
  const comPacote = pacote ? [item('pacote', pacote.split('|')[0], 1, pacote.split('|')[1])] : [];
  orcAprovado = salvar([item('servico', s0, 3, preco(s0)), ...comProduto],
    `, p_desconto_tipo => 'percentual', p_desconto_valor => 10, p_observacoes => 'Plano para melasma: 3 sessões e o protetor para usar em casa.'`);
  const tokenAprovado = ultima(sql(`${comoAdm} SELECT public.enviar_orcamento(${lit(orcAprovado)});`));
  sql(`SELECT set_config('request.jwt.claims', '{}', false);
       SELECT public.responder_orcamento(${lit(tokenAprovado)}, true, 'Mariana Souza', 'clinica');`);
  orcEnviado = salvar([...comPacote, item('servico', s1, 1, preco(s1))],
    `, p_sinal_percentual => 30, p_observacoes => 'Valores válidos para pagamento até a data de validade.'`);
  tokenOrcamento = ultima(sql(`${comoAdm} SELECT public.enviar_orcamento(${lit(orcEnviado)});`));
  orcRascunho = salvar([item('servico', s1, 2, preco(s1))], `, p_nota_interna => 'Confirmar se prefere horário de manhã.'`);

  // Aprovado para pagar online: envia e a cliente escolhe "online" pelo token.
  const aprovarOnline = (itens, extra) => {
    const id = salvar(itens, extra);
    const tk = ultima(sql(`${comoAdm} SELECT public.enviar_orcamento(${lit(id)});`));
    sql(`SELECT set_config('request.jwt.claims', '{}', false);
         SELECT public.responder_orcamento(${lit(tk)}, true, 'Mariana Souza', 'online');`);
    return [id, tk];
  };
  const pagarOnline = (id, tipo) => {
    const tx = sql(`INSERT INTO public.pagamentos_transacoes (clinica_id, orcamento_id, cliente_id, gateway_payment_id, metodo, tipo, valor, status)
      SELECT o.clinica_id, o.id, o.cliente_id, 'pay_prints_' || o.id, 'pix', ${lit(tipo)},
             CASE WHEN ${lit(tipo)} = 'sinal' THEN round(o.total * o.sinal_percentual / 100, 2) ELSE o.total END, 'pendente'
        FROM public.orcamentos o WHERE o.id = ${lit(id)} RETURNING id`);
    sql(`SELECT public.fn_pagamento_confirmar(${lit(tx)});`);
  };
  [orcPagar, tokenPagar] = aprovarOnline([...comPacote, ...comProduto], `, p_sinal_percentual => 30`);
  const [orcSinal] = aprovarOnline([item('servico', s0, 4, preco(s0))], `, p_sinal_percentual => 30`);
  pagarOnline(orcSinal, 'sinal');
  [orcPagoTotal] = aprovarOnline([item('servico', s1, 1, preco(s1)), ...comProduto], '');
  pagarOnline(orcPagoTotal, 'total');
} catch (e) {
  console.log(`orçamentos pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Links de pagamento (item 14.3): um aberto da Mariana (produto e valor livre),
// um pago por uma pessoa sem cadastro (confirmado direto pela função do banco,
// como o webhook faria) e um cancelado. Criados como a admin.
let linkAberto = '';
let tokenLink = '';
let linkPago = '';
let tokenLinkPago = '';
try {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  const comoAdm = `SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(adm)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);`;
  const ultima = (saida) => saida.split('\n').filter(Boolean).pop();
  const [, p0] = servicos[0].split('|');
  const produto = sql(`SELECT id FROM public.produtos WHERE clinica_id = ${lit(clinica)} AND ativo ORDER BY criado_em DESC LIMIT 1`);
  const criar = (args) => JSON.parse(ultima(sql(`${comoAdm} SELECT public.criar_cobranca_avulsa(${args});`)));
  const comProduto = produto ? [{ tipo: 'produto', id: produto, quantidade: 2 }] : [];
  const aberto = criar(`p_clinica => ${lit(clinica)}, p_cliente => ${lit(cliente)}, p_profissional => ${lit(p0)},
      p_itens => ${lit(JSON.stringify([...comProduto, { tipo: 'livre', nome: 'Taxa de avaliação', valor_unitario: 50 }]))}::jsonb,
      p_parcelas_max => 3, p_observacoes => 'O protetor fica separado para você retirar na recepção.'`);
  [linkAberto, tokenLink] = [aberto.id, aberto.token];
  const pago = criar(`p_clinica => ${lit(clinica)}, p_nome => 'Joana Exemplo', p_telefone => '11955554444',
      p_itens => ${lit(JSON.stringify([...comProduto, { tipo: 'livre', nome: 'Consulta de retorno', valor_unitario: 120 }]))}::jsonb`);
  [linkPago, tokenLinkPago] = [pago.id, pago.token];
  const tx = sql(`INSERT INTO public.pagamentos_transacoes (clinica_id, cobranca_avulsa_id, gateway_payment_id, metodo, tipo, valor, status)
     SELECT c.clinica_id, c.id, 'pay_prints_' || c.id, 'pix', 'total', c.total, 'pendente'
       FROM public.cobrancas_avulsas c WHERE c.id = ${lit(linkPago)} RETURNING id`);
  sql(`SELECT public.fn_pagamento_confirmar(${lit(tx)});`);
  const cancelado = criar(`p_clinica => ${lit(clinica)}, p_nome => 'Rita Exemplo',
      p_itens => ${lit(JSON.stringify([{ tipo: 'livre', nome: 'Sinal de reserva', valor_unitario: 80 }]))}::jsonb`);
  sql(`${comoAdm} SELECT public.cancelar_cobranca_avulsa(${lit(cancelado.id)});`);
} catch (e) {
  console.log(`links de pagamento pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}

// Cupons da clínica (item 12.8): um ativo com dois usos (aplicados pelas
// próprias clientes, como na reserva), um vencido e um desativado. O uso da
// Juliana fica num dia sem outros atendimentos (de 3 a 6 dias daqui, no
// primeiro horário livre), para o print do caixa achar o agendamento sozinho.
let cupomAtivo = '';
let diasCupomCaixa = 0;
try {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  const como = (uid) => `SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(uid)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);`;
  const ultima = (saida) => saida.split('\n').filter(Boolean).pop();
  const hojeSql = `(now() AT TIME ZONE '${FUSO}')::date`;
  const salvar = (args) => ultima(sql(`${como(adm)} SELECT public.salvar_cupom_clinica(p_clinica => ${lit(clinica)}, ${args});`));
  cupomAtivo = salvar(`p_codigo => 'VERAO10', p_tipo => 'percentual', p_valor => 10, p_fim => ${hojeSql} + 30,
      p_max_usos => 50, p_descricao => 'Promoção de verão'`);
  salvar(`p_codigo => 'NATAL20', p_tipo => 'reais', p_valor => 20, p_inicio => ${hojeSql} - 40, p_fim => ${hojeSql} - 10,
      p_descricao => 'Natal'`);
  salvar(`p_codigo => 'BOASVINDAS', p_tipo => 'percentual', p_valor => 15, p_primeira_visita => true, p_ativo => false`);
  // Primeiro horário livre de 3 a 6 dias daqui (o dia cheio de amanhã recusaria o cupom pela regra de conflito).
  const livre = (cli, diaVazio) => {
    for (const dia of [3, 4, 5, 6]) {
      if (diaVazio && Number(sql(`SELECT count(*) FROM public.agendamentos WHERE clinica_id = ${lit(clinica)}
          AND (data_hora AT TIME ZONE '${FUSO}')::date = ${hojeSql} + ${dia}`)) > 0) continue;
      if (!diaVazio && dia !== diasCupomCaixa) continue;
      for (const sp of servicos) {
        const [s0, p0] = sp.split('|');
        for (const hora of ['11:00', '14:00', '16:00', '09:00']) {
          try {
            const ag = sql(`INSERT INTO public.agendamentos (clinica_id, cliente_id, profissional_id, servico_id, data_hora, criado_em, valor_total, status)
               SELECT ${lit(clinica)}, ${lit(cli)}, ${lit(p0)}, s.id, ((${hojeSql} + ${dia}) + time ${lit(hora)}) AT TIME ZONE '${FUSO}', now(), s.preco, 'confirmado'
                 FROM public.servicos s WHERE s.id = ${lit(s0)} RETURNING id`);
            return [ag, dia];
          } catch {
            // horário ocupado: tenta o próximo
          }
        }
      }
    }
    return ['', 0];
  };
  const [agJuliana, dia] = livre(clientes[1], true);
  if (agJuliana) {
    diasCupomCaixa = dia;
    sql(`${como(clientes[1])} SELECT public.aplicar_cupom_clinica(${lit(agJuliana)}, 'VERAO10');`);
    // O segundo uso (Beatriz) no mesmo dia: o caixa pega o primeiro da lista, o da Juliana às 11:00 ou antes.
    const [agBeatriz] = livre(clientes[2], false);
    if (agBeatriz) sql(`${como(clientes[2])} SELECT public.aplicar_cupom_clinica(${lit(agBeatriz)}, 'VERAO10');`);
  } else {
    console.log('cupom no caixa pulado: sem horário livre');
  }
} catch (e) {
  console.log(`cupons pulados: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}
// Cupom que vale também em pacote (cupom na confirmação e no pacote). Na
// main sem a migration a chamada falha e os prints novos mostram a tela sem
// o cupom aplicado.
try {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(adm)}, 'role', 'authenticated', 'aal', 'aal1')::text, false);
       SELECT public.salvar_cupom_clinica(p_clinica => ${lit(clinica)}, p_codigo => 'PACOTE15', p_tipo => 'percentual',
         p_valor => 15, p_descricao => 'Serviços e pacotes', p_vale_avulso => true, p_vale_pacote => true);`);
} catch (e) {
  console.log(`cupom de pacote pulado: ${String(e.stderr ?? e.message).split('\n')[0]}`);
}
// Dados de uma reserva para abrir a confirmação direto (o state da rota).
const [servicoReserva, profReserva] = servicos[0].split('|');
const reserva = JSON.parse(
  sql(`SELECT json_build_object('serviceId', s.id, 'serviceName', s.nome, 'price', 'R$ ' || replace(to_char(s.preco, 'FM999990.00'), '.', ','),
         'priceValue', s.preco, 'duracaoMinutos', s.duracao_minutos, 'professionalId', p.id, 'professional', p.nome_completo,
         'date', (now() + interval '9 days')::date::text || 'T12:00:00.000Z', 'time', '15:00', 'formaPagamento', 'clinica')
         FROM public.servicos s, public.perfis p WHERE s.id = ${lit(servicoReserva)} AND p.id = ${lit(profReserva)}`),
);
// Abre uma tela que lê o state da navegação (como o passo anterior faz) e
// espera um texto dela aparecer.
const abrirComState = async (page, caminho, usr, espera) => {
  await page.evaluate(
    ([c, u]) => {
      window.history.pushState({ usr: u, key: 'prints', idx: 1 }, '', c);
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    },
    [caminho, usr],
  );
  await page.getByText(espera).first().waitFor();
};
// Abre a confirmação da reserva com o state, como o passo anterior faz.
const abrirConfirmacao = async (page) => {
  await page.evaluate(
    ([caminho, bookingData]) => {
      window.history.pushState({ usr: { bookingData }, key: 'prints', idx: 1 }, '', caminho);
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    },
    [`/c/${SLUG}/confirmacao-agendamento`, reserva],
  );
  await page.getByRole('button', { name: 'Confirmar agendamento' }).waitFor();
};
// "Tenho um cupom" quando existe (na main, a tela não tem o campo).
const usarCupom = async (page, codigo) => {
  const botao = page.getByRole('button', { name: 'Tenho um cupom' });
  if (!(await botao.count())) return;
  await botao.click();
  await page.getByLabel('Código do cupom').fill(codigo);
  await page.getByRole('button', { name: 'Aplicar' }).click();
  await page.getByText(`Cupom ${codigo}`).first().waitFor({ timeout: 10_000 }).catch(() => {});
};

// O print do caixa abre um caixa só durante o print (e apaga depois), e o do
// checkout tira o cupom da Mariana depois: as outras telas ficam como antes.
const abrirCaixa = () => {
  const adm = sql(`SELECT id FROM auth.users WHERE email = ${lit(`admin.${SLUG}@demo.com`)}`);
  sql(`INSERT INTO public.caixas (clinica_id, saldo_inicial, usuario_id, aberto_em, status)
       VALUES (${lit(clinica)}, 0, ${lit(adm)}, now(), 'aberto') ON CONFLICT DO NOTHING`);
};
const apagarCaixa = () => sql(`DELETE FROM public.caixas WHERE clinica_id = ${lit(clinica)} AND status = 'aberto' AND saldo_inicial = 0`);
const tirarCupomDaMariana = () =>
  sql(`UPDATE public.cupons_clinica_usos SET devolvido_em = now(), devolvido_motivo = 'removido'
         WHERE cliente_id = ${lit(cliente)} AND devolvido_em IS NULL RETURNING agendamento_id`)
    .split('\n')
    .filter(Boolean)
    .forEach((ag) =>
      sql(`SELECT set_config('app.cupom_clinica', 'on', false);
           UPDATE public.agendamentos SET valor_total = COALESCE(valor_original, valor_total), valor_original = NULL, desconto_valor = 0,
             desconto_tipo = NULL, desconto_motivo = NULL, desconto_aplicado_por = NULL, desconto_aplicado_em = NULL
           WHERE id = ${lit(ag)};`),
    );

// Fotos antes e depois da Mariana (item 11.3, PR C: linha do tempo e comparar).
// As "fotos" são gradientes com um rótulo, desenhados aqui: nada de pessoa real.
let temFotos = false;
// Fechado no finally: aberto, ele segura o processo até o timeout do job.
const nav = await chromium.launch({ channel: 'chrome' });
try {
  const pg = await nav.newPage({ viewport: { width: 600, height: 750 } });
  const desenhar = async (rotulo, de, para) => {
    await pg.setContent(`<body style="margin:0"><div style="width:600px;height:750px;display:flex;align-items:flex-end;
      background:radial-gradient(circle at 50% 38%, ${de} 0 32%, ${para} 33% 100%);font:600 40px system-ui;color:#fff;padding:32px;box-sizing:border-box">${rotulo}</div></body>`);
    return pg.screenshot({ type: 'png' });
  };
  const subir = async (caminho, png) => {
    const r = await fetch(`${API_URL}/storage/v1/object/antes-depois/${caminho}`, {
      method: 'POST',
      headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${SERVICE_ROLE_KEY}`, 'Content-Type': 'image/png' },
      body: png,
    });
    if (!r.ok) throw new Error(`storage: ${r.status} ${await r.text()}`);
  };
  const prof = sql(`SELECT profissional_id FROM public.agendamentos WHERE id = ${lit(agEvolucaoFechada)}`);
  const sessoes = [
    { titulo: 'Avaliação inicial', regiao: 'Rosto', dias: 60, ag: null, fotos: [['antes', 'Antes', '#c9a27e', '#6b4f3a']] },
    {
      titulo: 'Toxina, terço superior',
      regiao: 'Testa e glabela',
      ag: agEvolucaoFechada,
      fotos: [['antes', 'Antes', '#c9a27e', '#5d6b4f'], ['depois', 'Depois', '#d8b894', '#2f5d4a']],
    },
    { titulo: 'Retorno', regiao: 'Testa e glabela', ag: agEvolucaoAberta, fotos: [['depois', 'Retorno', '#e2c6a4', '#24493b']] },
  ];
  for (const s of sessoes) {
    const dia = s.ag
      ? `((SELECT data_hora FROM public.agendamentos WHERE id = ${lit(s.ag)}) AT TIME ZONE '${FUSO}')::date`
      : `((now() - interval '${s.dias} days') AT TIME ZONE '${FUSO}')::date`;
    const sessao = sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(prof)}, 'role', 'authenticated')::text, false);
      INSERT INTO public.fotos_sessoes (clinica_id, cliente_id, profissional_id, agendamento_id, titulo, regiao, data_sessao)
      VALUES (${lit(clinica)}, ${lit(cliente)}, ${lit(prof)}, ${s.ag ? lit(s.ag) : 'NULL'}, ${lit(s.titulo)}, ${lit(s.regiao)}, ${dia})
      RETURNING id`).split('\n').filter(Boolean).pop();
    for (const [i, [momento, rotulo, de, para]] of s.fotos.entries()) {
      const caminho = `${clinica}/${cliente}/${sessao}/${momento}-${i}.png`;
      await subir(caminho, await desenhar(rotulo, de, para));
      sql(`SELECT set_config('request.jwt.claims', json_build_object('sub', ${lit(prof)}, 'role', 'authenticated')::text, false);
           INSERT INTO public.fotos_arquivos (sessao_id, momento, storage_path, ordem)
           VALUES (${lit(sessao)}, ${lit(momento)}, ${lit(caminho)}, ${i})`);
    }
  }
  temFotos = true;
} catch (e) {
  console.log(`fotos puladas: ${String(e.stderr ?? e.message).split('\n')[0]}`);
} finally {
  await nav.close();
}

// Abre a agenda em tela cheia e vai para amanhã (o dia cheio).
async function telaCheiaAmanha(page) {
  await page.getByRole('button', { name: 'Exibir agenda em tela cheia' }).locator('visible=true').first().click();
  const janela = page.getByRole('dialog', { name: 'Agenda em tela cheia' });
  await janela.getByRole('button', { name: 'Próximo dia' }).click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await janela.locator('[data-coluna-tela-cheia]').first().waitFor();
  return janela;
}

// Abre a agenda em tela cheia e vai para depois de amanhã (um atendimento só).
async function telaCheiaUmAtendimento(page) {
  const janela = await telaCheiaAmanha(page);
  await janela.getByRole('button', { name: 'Próximo dia' }).click();
  await page.waitForLoadState('networkidle').catch(() => {});
  await janela.locator('[data-coluna-tela-cheia]').first().waitFor();
  return janela;
}

// Últimos 30 dias, como o painel abre o detalhe.
const ultimos30 = `ini=${new Date(Date.now() - 30 * 864e5).toISOString()}&fim=${new Date().toISOString()}&label=${encodeURIComponent('Últimos 30 dias')}`;
const ADMIN = [
  ['admin-painel', '/admin'],
  // Topo: os menus do idioma (só no computador) e da conta, abertos.
  ['admin-topo-idioma', '/admin', (page) => page.getByRole('button', { name: 'Idioma' }).locator('visible=true').first().click(), { paginaInteira: false, larguras: ['1440', '1920'] }],
  ['admin-topo-conta', '/admin', (page) => page.getByRole('button', { name: 'Menu da conta' }).click(), { paginaInteira: false }],
  ['admin-painel-detalhe', '/admin/dashboard/detalhes/fat_total'],
  // Satisfação (12.5): índice, notas de 1 a 5, por profissional e "Para retornar".
  ['admin-satisfacao', `/admin/dashboard/detalhes/avaliacoes?${ultimos30}`],
  [
    'admin-satisfacao-resolver',
    `/admin/dashboard/detalhes/avaliacoes?${ultimos30}`,
    (page) => page.getByRole('button', { name: 'Marcar como resolvida' }).first().click(),
    { paginaInteira: false },
  ],
  // Uma nota 5 que cai para 2 agora: o aviso fica no topo da lista. Depois volta a 5.
  [
    'admin-notificacao-avaliacao-baixa',
    '/admin',
    async (page) => {
      sql(`UPDATE public.avaliacoes SET nota = 2, comentario = 'Esperei 30 minutos para ser atendida.'
            WHERE id = (SELECT id FROM public.avaliacoes WHERE clinica_id = ${lit(clinica)} AND nota = 5
                         ORDER BY criado_em DESC LIMIT 1)
            RETURNING id`).split('\n').forEach((id) => notaBaixada.push(id));
      await page.reload();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
      await page.getByText(/Avaliação baixa/).first().click();
    },
    {
      depois: () => {
        for (const id of notaBaixada.splice(0)) sql(`UPDATE public.avaliacoes SET nota = 5 WHERE id = ${lit(id)}`);
      },
    },
  ],
  ['admin-atividades', '/admin/atividades'],
  ['admin-lista-espera', '/admin/lista-espera'],
  ['admin-lembretes', '/admin/lembretes'],
  ['admin-servicos', '/admin/servicos'],
  ['admin-servico-novo', '/admin/servicos/novo'],
  ['admin-pacote-novo', '/admin/servicos/pacotes/novo'],
  // Biblioteca de imagens: ícones da categoria e fotos prontas de serviço e pacote.
  ['admin-categoria-icones', '/admin/servicos?aba=categorias', (page) => page.getByRole('button', { name: 'Nova categoria' }).first().click()],
  ['admin-categoria-icones-busca', '/admin/servicos?aba=categorias', async (page) => {
    await page.getByRole('button', { name: 'Nova categoria' }).first().click();
    await page.getByRole('searchbox').fill('limpeza');
    await page.getByRole('button', { name: 'Limpeza facial com lupa' }).click();
  }],
  ['admin-servico-biblioteca', '/admin/servicos/novo', (page) => page.getByRole('button', { name: 'Escolher da biblioteca' }).click()],
  ['admin-servico-biblioteca-escolhida', '/admin/servicos/novo', async (page) => {
    await page.getByRole('button', { name: 'Escolher da biblioteca' }).click();
    await page.getByRole('button', { name: 'Limpeza de pele' }).click();
  }],
  ['admin-pacote-biblioteca', '/admin/servicos/pacotes/novo', (page) => page.getByRole('button', { name: 'Escolher da biblioteca' }).click()],
  ['admin-clientes', '/admin/clientes'],
  ['admin-cliente-novo', '/admin/clientes/novo'],
  ['admin-clientes-importar', '/admin/clientes/importar'],
  ...(cliente ? [['admin-cliente-detalhe', `/admin/clientes/${cliente}`]] : []),
  ...(agEvolucaoFechada ? [['admin-cliente-evolucoes', `/admin/clientes/${cliente}?tab=evolucoes`]] : []),
  ...(cliente ? [['admin-cliente-linha', `/admin/clientes/${cliente}?tab=linha`]] : []),
  ...(cliente ? [['admin-cliente-faltas', `/admin/clientes/${cliente}?tab=faltas`]] : []),
  ...(orientacaoLer ? [['admin-cliente-orientacoes', `/admin/clientes/${cliente}?tab=orientacoes`]] : []),
  ...(orientacaoLer ? [['admin-orientacoes-atendimento', `/admin/clientes/${cliente}/orientacoes/${agEvolucaoAberta}`]] : []),
  ...(modeloOrientacao ? [['admin-modelos-orientacao', '/admin/modelos-orientacao']] : []),
  ...(modeloOrientacao ? [['admin-modelo-orientacao', `/admin/modelos-orientacao/${modeloOrientacao}`]] : []),
  ...(modeloOrientacao
    ? [['admin-modelo-orientacao-previa', `/admin/modelos-orientacao/${modeloOrientacao}`, (page) => page.getByRole('tab', { name: 'Pré-visualizar' }).click()]]
    : []),
  ...(orcAprovado ? [['admin-cliente-orcamentos', `/admin/clientes/${cliente}?tab=orcamentos`]] : []),
  ...(temFotos ? [['admin-cliente-fotos', `/admin/clientes/${cliente}?tab=fotos`]] : []),
  ...(temFotos
    ? [
        [
          'admin-fotos-comparar',
          `/admin/clientes/${cliente}?tab=fotos`,
          async (page) => {
            await page.getByRole('button', { name: 'Comparar', exact: true }).click();
            const dialogo = page.getByRole('dialog');
            const fotos = dialogo.locator('ul button');
            await fotos.first().click();
            await fotos.last().click();
            await dialogo.getByRole('button', { name: 'Comparar', exact: true }).click();
            await dialogo.getByRole('figure').last().locator('img').evaluate((img) => img.decode?.().catch(() => {}));
          },
        ],
      ]
    : []),
  ...(agEvolucaoNova ? [['admin-evolucao-nova', `/admin/clientes/${cliente}/evolucao/${agEvolucaoNova}`]] : []),
  ...(agEvolucaoAberta ? [['admin-evolucao-aberta', `/admin/clientes/${cliente}/evolucao/${agEvolucaoAberta}`]] : []),
  ...(agEvolucaoFechada ? [['admin-evolucao-fechada', `/admin/clientes/${cliente}/evolucao/${agEvolucaoFechada}`]] : []),
  [
    'admin-busca-lote',
    '/admin/clientes/lote',
    async (page) => {
      await page.getByLabel('Lote').fill('c345');
      await page.getByRole('button', { name: 'Buscar', exact: true }).click();
      await page.waitForLoadState('networkidle').catch(() => {});
    },
  ],
  // Agenda de hoje, com o atendimento concluído sem evolução (selo "Evolução pendente").
  ['admin-agenda', '/admin/agendamentos'],
  // Tela cheia: só a grade, sem rolar (o print é só a tela).
  // Grade de todos amanhã (dia cheio, com cancelados): o cancelado é uma faixa cinza e não ocupa o horário.
  [
    'admin-agenda-grade-amanha',
    '/admin/agendamentos',
    async (page) => {
      await page.getByRole('tab', { name: 'Grade', exact: true }).or(page.getByRole('button', { name: 'Grade', exact: true }))
        .locator('visible=true').first().click();
      await page.getByRole('button', { name: 'Próximo dia' }).locator('visible=true').first().click();
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.locator('[data-coluna-prof]').first().waitFor();
    },
  ],
  ['admin-agenda-tela-cheia', '/admin/agendamentos', telaCheiaAmanha, { paginaInteira: false }],
  ['admin-agenda-tela-cheia-um-atendimento', '/admin/agendamentos', telaCheiaUmAtendimento, { paginaInteira: false }],
  [
    'admin-agenda-tela-cheia-uma',
    '/admin/agendamentos',
    async (page) => (await telaCheiaAmanha(page)).locator('button[aria-pressed]').nth(1).click(),
    { paginaInteira: false },
  ],
  [
    'admin-agenda-tela-cheia-menu',
    '/admin/agendamentos',
    async (page) => (await telaCheiaAmanha(page)).getByRole('button', { name: 'Ações', exact: true }).nth(2).click(),
    { paginaInteira: false },
  ],
  ['admin-retornos', '/admin/retornos'],
  ['admin-retornos-sumidas', '/admin/retornos?aba=sumidas'],
  [
    'admin-retornos-aviso',
    '/admin/retornos',
    (page) => page.getByRole('button', { name: 'Aviso automático' }).locator('visible=true').first().click(),
  ],
  [
    'admin-retornos-whatsapp',
    '/admin/retornos',
    (page) => page.getByRole('button', { name: 'WhatsApp', exact: true }).first().click(),
  ],
  // Aniversariantes (12.3): a aba, mandar parabéns, o presente e a ficha sem data.
  ['admin-aniversariantes', '/admin/aniversarios'],
  [
    'admin-aniversariantes-parabens',
    '/admin/aniversarios',
    (page) => page.getByRole('button', { name: 'Mandar parabéns' }).first().click(),
  ],
  [
    'admin-aniversariantes-presente',
    '/admin/aniversarios',
    (page) => page.getByRole('button', { name: 'Presente de aniversário' }).first().click(),
  ],
  ...(clientes[3] ? [['admin-cliente-sem-nascimento', `/admin/clientes/${clientes[3]}`]] : []),
  ['admin-orcamentos', '/admin/orcamentos'],
  ['admin-orcamentos-aprovados', '/admin/orcamentos?aba=aprovados'],
  ['admin-orcamento-novo', '/admin/orcamentos/novo'],
  ['admin-orcamento-catalogo', '/admin/orcamentos/novo', (page) => page.getByRole('button', { name: 'Adicionar procedimentos' }).click()],
  ['admin-orcamento-produtos', '/admin/orcamentos/novo', (page) => page.getByRole('button', { name: 'Adicionar produtos' }).click()],
  ...(orcRascunho ? [['admin-orcamento-rascunho', `/admin/orcamentos/${orcRascunho}`]] : []),
  ...(orcRascunho ? [['admin-orcamento-editar', `/admin/orcamentos/${orcRascunho}/editar`]] : []),
  ...(orcEnviado ? [['admin-orcamento-enviado', `/admin/orcamentos/${orcEnviado}`]] : []),
  ...(orcAprovado ? [['admin-orcamento-aprovado', `/admin/orcamentos/${orcAprovado}`]] : []),
  ...(orcAprovado
    ? [['admin-orcamento-entregar', `/admin/orcamentos/${orcAprovado}`, (page) => page.getByRole('button', { name: 'Entregar', exact: true }).click()]]
    : []),
  ...(orcPagar ? [['admin-orcamento-aguardando', `/admin/orcamentos/${orcPagar}`]] : []),
  ...(orcPagoTotal ? [['admin-orcamento-pago-online', `/admin/orcamentos/${orcPagoTotal}`]] : []),
  ['admin-links-pagamento', '/admin/links-pagamento'],
  ['admin-links-pagamento-pagos', '/admin/links-pagamento?aba=pagos'],
  ['admin-link-novo', '/admin/links-pagamento/novo'],
  ['admin-link-novo-avulsa', '/admin/links-pagamento/novo', async (page) => {
    await page.getByRole('tab', { name: 'Outra pessoa' }).click();
    await page.getByRole('button', { name: 'Valor livre' }).click();
  }],
  ...(linkAberto ? [['admin-link-aberto', `/admin/links-pagamento/${linkAberto}`]] : []),
  ...(linkPago ? [['admin-link-pago', `/admin/links-pagamento/${linkPago}`]] : []),
  ...(linkAberto ? [['admin-cliente-links', `/admin/clientes/${cliente}?tab=links`]] : []),
  // Cupons (item 12.8): lista, encerrados, novo, detalhe e o caixa com o cupom da cliente.
  ['admin-cupons', '/admin/cupons'],
  ['admin-cupons-encerrados', '/admin/cupons?aba=encerrados'],
  ['admin-cupom-novo', '/admin/cupons/novo'],
  // Cupom que vale em pacotes escolhidos (na main, a seção não tem "Pacote").
  ['admin-cupom-novo-pacote', '/admin/cupons/novo', async (page) => {
    const pacote = page.getByRole('checkbox', { name: /^Pacote/ });
    if (!(await pacote.count())) return;
    await pacote.click();
    await page.getByRole('tab', { name: 'Escolher pacotes' }).click();
    await page.getByRole('checkbox').last().click();
  }],
  ...(cupomAtivo ? [['admin-cupom', `/admin/cupons/${cupomAtivo}`]] : []),
  ...(diasCupomCaixa
    ? [[
        'admin-caixa-cupom',
        '/admin/agendamentos',
        async (page) => {
          abrirCaixa();
          for (let i = 0; i < diasCupomCaixa; i++) {
            await page.getByRole('button', { name: 'Próximo dia' }).locator('visible=true').first().click();
            await page.waitForLoadState('networkidle').catch(() => {});
          }
          await page.getByRole('button', { name: 'Ações', exact: true }).locator('visible=true').first().click();
          await page.getByRole('button', { name: 'Lançar pagamento' }).first().click();
          await page.getByText('Cupom VERAO10').first().waitFor();
        },
        { paginaInteira: false, depois: apagarCaixa },
      ]]
    : []),
  ...(orcPagoTotal
    ? [['admin-orcamento-entregar-pago', `/admin/orcamentos/${orcPagoTotal}`, (page) => page.getByRole('button', { name: 'Entregar', exact: true }).click()]]
    : []),
  ...(orcPagoTotal ? [['admin-cliente-pacotes', `/admin/clientes/${cliente}?tab=pacotes`]] : []),
  ['admin-modelos-ficha', '/admin/modelos-ficha'],
  ['admin-modelos-termo', '/admin/modelos-termo'],
  ['admin-profissionais', '/admin/profissionais'],
  ['admin-profissional-novo', '/admin/profissionais/novo'],
  ['admin-produtos', '/admin/produtos'],
  ['admin-produto-novo', '/admin/produtos/novo'],
  ['admin-caixa', '/admin/caixa'],
  ['admin-caixa-historico', '/admin/caixa/historico'],
  ['admin-financeiro', '/admin/financeiro'],
  ['admin-financeiro-receber', '/admin/financeiro', (page) => page.getByRole('tab', { name: 'A receber' }).click()],
  ['admin-financeiro-fluxo', '/admin/financeiro', (page) => page.getByRole('tab', { name: 'Fluxo de caixa' }).click()],
  ['admin-financeiro-resultado', '/admin/financeiro', (page) => page.getByRole('tab', { name: 'Resultado' }).click()],
  // Recibo do fechamento como sai na impressão (mídia print), ao clicar em Recibo.
  [
    'admin-recibo-comissao',
    '/admin/financeiro',
    async (page) => {
      await page.evaluate(() => { window.print = () => {}; });
      await page.getByRole('tab', { name: 'Comissões' }).click();
      await page.getByRole('list', { name: 'Fechamentos' }).getByRole('button', { name: 'Recibo' }).first().click();
      // Margem de folha A4 (a do @page não vale no print da tela).
      await page.addStyleTag({ content: '@media print { body { padding: 48px 56px !important; } }' });
      await page.waitForTimeout(800);
    },
    { larguras: ['1440'], impressao: true, viewport: { width: 794, height: 1123 }, paginaInteira: false },
  ],
  [
    'admin-financeiro-comissoes',
    '/admin/financeiro',
    async (page) => {
      await page.getByRole('tab', { name: 'Comissões' }).click();
      if (profComissao) await page.getByLabel('Profissional').selectOption(profComissao);
      await page.waitForLoadState('networkidle').catch(() => {});
    },
  ],
  ['admin-despesa-nova', '/admin/financeiro/despesas/nova'],
  // Repetir ligado e 71 digitado: o campo volta para 60 e avisa.
  [
    'admin-despesa-repetir',
    '/admin/financeiro/despesas/nova',
    async (page) => {
      await page.getByRole('switch', { name: /Repetir todo mês/ }).click();
      const vezes = page.getByLabel('Quantas vezes');
      await vezes.fill('');
      await vezes.pressSequentially('71');
    },
  ],
  ['admin-configuracoes', '/admin/configuracoes'],
  ['admin-config-dados', '/admin/configuracoes/dados'],
  ['admin-config-pagamentos', '/admin/configuracoes/pagamentos'],
  ['admin-config-taxas', '/admin/configuracoes/taxas'],
  ['admin-horarios', '/admin/horarios'],
  ['admin-promocoes', '/admin/promocoes'],
  ['admin-fidelidade', '/admin/fidelidade'],
  ['admin-assinatura', '/admin/assinatura'],
  ['admin-relatorios', '/admin/reports-admin'],
  ['admin-relatorio-financeiro', '/admin/reports-admin/detalhes/financeiro?periodo=mes'],
  // Conversão dos orçamentos fictícios enviados neste mês (11.2, PR C3).
  ['admin-relatorio-orcamentos', '/admin/reports-admin/detalhes/orcamentos?periodo=mes_atual'],
  // Quem usou os cupons neste mês (os usos do VERAO10 criados no setup) (12.8).
  ['admin-relatorio-cupons', '/admin/reports-admin/detalhes/cupons?periodo=mes_atual'],
  // Menu lateral fixado num notebook de pouca altura (só a tela, sem rolar a página).
  [
    'admin-menu-notebook',
    '/admin/configuracoes',
    (page) => page.getByRole('button', { name: 'Alternar menu' }).click(),
    { larguras: ['1440'], viewport: { width: 1366, height: 657 }, paginaInteira: false },
  ],
];
const SUPER = [
  ['super-painel', '/super/dashboard'],
  ['super-clinicas', '/super/clinicas'],
  ['super-clinica-nova', '/super/clinicas/novo'],
  ['super-clientes', '/super/clientes'],
  ['super-mensalidades', '/super/mensalidades'],
  ['super-cupons', '/super/cupons'],
];
const CLIENTE = [
  ['cliente-inicio', '/clinicas'],
  ['cliente-agenda', '/agenda'],
  // Detalhes do primeiro atendimento: local abre o Maps, telefone abre o WhatsApp.
  ['cliente-detalhe-agendamento', '/agenda', (page) => page.locator('main li button').first().click()],
  ['cliente-agenda-historico', '/agenda', (page) => page.getByRole('tab', { name: 'Histórico' }).click()],
  ['cliente-perfil', '/perfil'],
  ['cliente-perfil-editar', '/perfil', (page) => page.getByRole('button', { name: 'Editar dados' }).click()],
  ...(temAniversarios
    ? [[
        'cliente-notificacao-aniversario',
        '/agenda',
        async (page) => {
          await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
          await page.getByText('Feliz aniversário!').first().click();
        },
      ]]
    : []),
  ['cliente-pontos', '/fidelidade'],
  ['cliente-termos', '/meus-termos'],
  ['cliente-pacotes', '/meus-pacotes'],
  ['cliente-produtos', '/meus-produtos'],
  ['cliente-fichas', '/minhas-fichas'],
  ['cliente-fotos', '/minhas-fotos'],
  ['cliente-evolucoes', '/minhas-evolucoes'],
  ...(orientacaoLer ? [['cliente-orientacoes', '/minhas-orientacoes']] : []),
  ...(orientacaoLer ? [['cliente-orientacao', `/minhas-orientacoes/${orientacaoLer}`]] : []),
  ...(orientacaoLer
    ? [[
        'cliente-notificacao-orientacoes',
        '/agenda',
        async (page) => {
          await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
          await page.getByText('Cuidados depois do atendimento').first().click();
        },
      ]]
    : []),
  ['cliente-orcamentos', '/meus-orcamentos'],
  ...(tokenPagar ? [['cliente-orcamento-pagar', `/orcamento/${tokenPagar}`]] : []),
  ...(tokenPagar
    ? [['cliente-orcamento-checkout', `/orcamento/${tokenPagar}`, (page) => page.getByRole('button', { name: 'Pagar online' }).click()]]
    : []),
  ['cliente-avaliacoes', '/historico-avaliacoes'],
  ...(agAvaliar
    ? [
        [
          'cliente-notificacao-avaliar',
          '/agenda',
          async (page) => {
            await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
            await page.getByText('Como foi seu atendimento?').first().click();
          },
        ],
        ['cliente-avaliacao-sucesso-5', `/avaliar-atendimento?id=${agAvaliar}`, avaliarComNota(5), { depois: apagarNota }],
        ['cliente-avaliacao-sucesso-2', `/avaliar-atendimento?id=${agAvaliar}`, avaliarComNota(2), { depois: apagarNota, larguras: ['390'] }],
      ]
    : []),
  // Cupom da clínica no checkout (item 12.8): "Tenho um cupom", aplicado.
  ...(cupomAtivo
    ? [[
        'cliente-checkout-cupom',
        '/agenda',
        async (page) => {
          // Pagar online pede o CPF: um fictício só durante este print.
          sql(`UPDATE public.perfis SET cpf = '11144477735' WHERE id = ${lit(cliente)}`);
          await page.locator('main li button').first().click();
          await page.getByRole('button', { name: 'Pagar online agora' }).click();
          await page.getByRole('button', { name: 'Tenho um cupom' }).click();
          await page.getByLabel('Código do cupom').fill('VERAO10');
          await page.getByRole('button', { name: 'Aplicar' }).click();
          await page.getByText('Cupom VERAO10').first().waitFor();
        },
        {
          depois: () => {
            tirarCupomDaMariana();
            sql(`UPDATE public.perfis SET cpf = NULL WHERE id = ${lit(cliente)}`);
          },
        },
      ]]
    : []),
  // Aviso de retorno: a notificação com o botão Agendar, e o serviço aberto pelo link.
  [
    'cliente-notificacao-retorno',
    '/agenda',
    async (page) => {
      await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
      await page.getByText('Hora do retorno').first().click();
    },
  ],
  ...(servicoRetorno ? [['cliente-servico-link', `/c/${SLUG}/servico-detalhes?id=${servicoRetorno}`]] : []),
  ['cliente-pedidos', '/pedidos-clinicas'],
  // Cupom antes de finalizar: na confirmação da reserva e na compra do pacote.
  ['cliente-confirmacao', `/c/${SLUG}`, abrirConfirmacao],
  ['cliente-confirmacao-cupom', `/c/${SLUG}`, async (page) => {
    await abrirConfirmacao(page);
    await usarCupom(page, 'VERAO10');
  }],
  [
    'cliente-contratar-pacote-cupom',
    `/c/${SLUG}`,
    async (page) => {
      await page.getByRole('button', { name: 'Pacotes', exact: true }).click();
      const titulo = sql(`SELECT titulo FROM public.pacotes_templates WHERE clinica_id = ${lit(clinica)} AND ativo ORDER BY valor_total LIMIT 1`);
      await page.getByText(titulo, { exact: true }).first().click();
      await page.getByRole('button', { name: 'Escolher este pacote' }).click();
      await page.getByRole('radio').first().click();
      await usarCupom(page, 'PACOTE15');
    },
  ],
  // Sessão 2 do pacote: a agenda começa no dia seguinte ao da sessão 1.
  [
    'cliente-pacote-sessao-2',
    '/meus-pacotes',
    async (page) => {
      await page.locator('article button').first().click();
      await page.getByRole('button', { name: /Sessão 2/ }).click();
      await page.waitForLoadState('networkidle').catch(() => {});
    },
  ],
  // Contratar pacote com a escolha de pagamento (online marcado).
  [
    'cliente-contratar-pacote',
    `/c/${SLUG}`,
    async (page) => {
      await page.getByRole('button', { name: 'Pacotes', exact: true }).click();
      const titulo = sql(`SELECT titulo FROM public.pacotes_templates WHERE clinica_id = ${lit(clinica)} AND ativo ORDER BY valor_total LIMIT 1`);
      await page.getByText(titulo, { exact: true }).first().click();
      await page.getByRole('button', { name: 'Escolher este pacote' }).click();
      await page.getByRole('radio').first().click();
      await page.getByRole('radio', { name: /Pagar online agora/ }).click();
    },
  ],
  ['cliente-clinica', `/c/${SLUG}`],
  // Política de faltas (13.2, PR C): a política na página da clínica, o sinal
  // exigido no pagamento e no checkout, a reserva bloqueada e o cancelamento
  // fora do prazo com a taxa.
  ['cliente-clinica-detalhes', `/c/${SLUG}`, (page) => page.getByRole('button', { name: 'Detalhes', exact: true }).click()],
  ['cliente-reserva-pagamento-sinal', `/c/${SLUG}`, (page) => abrirComState(page, `/c/${SLUG}/opcoes-pagamento`, { bookingData: { ...reserva, formaPagamento: undefined } }, 'Pagar online')],
  [
    'cliente-reserva-bloqueada',
    `/c/${SLUG}`,
    async (page) => {
      // Só neste print: o bloqueio vale a partir de 2 faltas.
      sql(`UPDATE public.politica_faltas SET sinal_faltas = 1, bloqueio_faltas = 2 WHERE clinica_id = ${lit(clinica)}`);
      await abrirConfirmacao(page);
      await page.getByRole('button', { name: 'Confirmar agendamento' }).click();
      await page.getByText('Para agendar, fale com a clínica').waitFor();
    },
    { depois: () => sql(`UPDATE public.politica_faltas SET sinal_faltas = 2, bloqueio_faltas = 3 WHERE clinica_id = ${lit(clinica)}`) },
  ],
  ...(agTaxa
    ? [['cliente-cancelar-taxa', '/agenda', (page) => abrirComState(page, '/cancelar-agendamento', {
        appointment: JSON.parse(sql(`SELECT json_build_object('id', a.id, 'dataHora', a.data_hora, 'servicoNome', s.nome)
          FROM public.agendamentos a JOIN public.servicos s ON s.id = a.servico_id WHERE a.id = ${lit(agTaxa)}`)),
      }, 'Cancelar com taxa')]]
    : []),
  ...(agSinal
    ? [[
        'cliente-checkout-sinal',
        `/c/${SLUG}`,
        (page) => abrirComState(page, `/c/${SLUG}/checkout`, {
          appointmentId: agSinal,
          clinicaId: clinica,
          bookingData: { ...reserva, formaPagamento: 'online' },
        }, 'Esta reserva pede um sinal'),
      ]]
    : []),
  [
    'cliente-notificacao-sem-sinal',
    '/agenda',
    async (page) => {
      await page.getByRole('button', { name: /^Notificações/ }).locator('visible=true').first().click();
      await page.getByText('Reserva cancelada').first().click();
    },
  ],
  // A aba de avaliações abre com um toque, depois de carregar.
  ['cliente-clinica-avaliacoes', `/c/${SLUG}`, (page) => page.getByRole('button', { name: 'Avaliações', exact: true }).click()],
];
const PUBLICO = [
  ['publico-cadastro', '/cadastro'],
  ['publico-cadastro-clinica', '/cadastro-clinica'],
  ...(tokenRetorno ? [['publico-retorno-parar', `/retorno/parar/${tokenRetorno}`]] : []),
  // Link do lembrete fora do prazo: o valor da taxa antes de cancelar (13.2).
  ...(tokenTaxa
    ? [['publico-lembrete-taxa', `/lembrete/${tokenTaxa}`, async (page) => {
        await page.getByRole('button', { name: /Cancelar com taxa/ }).click();
        await page.getByRole('button', { name: 'Confirmar o cancelamento com taxa' }).waitFor();
      }]]
    : []),
  ...(tokenOrcamento ? [['publico-orcamento', `/orcamento/${tokenOrcamento}`]] : []),
  ...(tokenPagar ? [['publico-orcamento-pagar', `/orcamento/${tokenPagar}`]] : []),
  ...(tokenLink ? [['publico-link-pagar', `/pagar/${tokenLink}`]] : []),
  ...(tokenLink ? [['publico-link-cartao', `/pagar/${tokenLink}`, (page) => page.getByRole('tab', { name: 'Cartão' }).click()]] : []),
  ...(tokenLinkPago ? [['publico-link-pago', `/pagar/${tokenLinkPago}`]] : []),
  ...(tokenOrcamento
    ? [['publico-orcamento-aprovar', `/orcamento/${tokenOrcamento}`, (page) => page.getByRole('button', { name: 'Aprovar', exact: true }).click()]]
    : []),
];
// Sem escolha de cookies salva: o aviso aparece (item 10.30).
const AVISO_COOKIES = [
  ['aviso-cookies-login', '/login'],
  ['aviso-cookies-clinicas', '/clinicas'],
];

// Celular (390), notebook (1440) e monitor grande (1920).
const LARGURAS = [
  ['390', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
  ['1440', { viewport: { width: 1440, height: 900 } }],
  ['1920', { viewport: { width: 1920, height: 1080 } }],
];
// Quem entra (null: sem login) e o que fotografa.
// O 4º item diz se o aviso de cookies fica na tela (sem escolha salva).
const CONTAS = [
  [null, null, AVISO_COOKIES, true],
  [null, null, PUBLICO],
  [`admin.${SLUG}@demo.com`, SENHA_SEED, ADMIN],
  ['super@demo.com', SENHA_SEED, SUPER],
  ['mariana.souza.prints@exemplo.com', SENHA_CLIENTE, CLIENTE],
  ...(emailProfComissao ? [[emailProfComissao, SENHA_SEED, [
    ['profissional-inicio', '/profissional/inicio'],
    ['profissional-comissoes', '/profissional/comissoes'],
    ['profissional-agenda', '/profissional/agenda'],
    ['profissional-agenda-tela-cheia', '/profissional/agenda', telaCheiaAmanha, { paginaInteira: false }],
  ]]] : []),
];

async function entrar(page, email, senha) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(senha);
  // CAPTCHA com a chave de teste: espera o token antes de entrar.
  await page.waitForFunction(
    () => [...document.querySelectorAll('input[name="cf-turnstile-response"]')].some((i) => i.value),
    null,
    { timeout: 30_000 },
  );
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 });
}

async function fotografar(page, pasta, nome, rota, acao, opcoes = {}) {
  const tamanhoAntes = page.viewportSize();
  if (opcoes.viewport) await page.setViewportSize(opcoes.viewport);
  await page.goto(`${BASE}${rota}`);
  await page.waitForLoadState('networkidle').catch(() => {});
  if (acao) {
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-pulse, .skeleton'), null, { timeout: 15_000 }).catch(() => {});
    await acao(page);
  }
  // Esqueletos e spinners somem antes do print.
  await page.waitForFunction(() => !document.querySelector('[aria-busy="true"], .animate-pulse'), null, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(600);
  if (opcoes.impressao) await page.emulateMedia({ media: 'print' });
  await page.screenshot({ path: `${pasta}/${nome}.png`, fullPage: opcoes.paginaInteira ?? true });
  if (opcoes.impressao) await page.emulateMedia({ media: 'screen' });
  if (opcoes.viewport && tamanhoAntes) await page.setViewportSize(tamanhoAntes);
}

const browser = await chromium.launch({ channel: 'chrome' });
let falhas = 0;
try {
  for (const [rotulo, tela] of LARGURAS) {
    const pasta = `${SAIDA}/${rotulo}`;
    fs.mkdirSync(pasta, { recursive: true });
    for (const [email, senha, telas, comAviso = false] of CONTAS) {
      const ctx = await browser.newContext({ ...tela, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', reducedMotion: 'reduce' });
      // Aviso de cookies já respondido, para não cobrir a tela.
      if (!comAviso) await ctx.addInitScript(() => localStorage.setItem('cookie_consent', 'rejected'));
      const page = await ctx.newPage();
      if (email) await entrar(page, email, senha);
      for (const [nome, rota, acao, opcoes = {}] of telas) {
        if (opcoes.larguras && !opcoes.larguras.includes(rotulo)) continue;
        try {
          await fotografar(page, pasta, nome, rota, acao, opcoes);
          console.log(`ok ${rotulo} ${nome}`);
        } catch (e) {
          falhas += 1;
          console.log(`FALHOU ${rotulo} ${nome}: ${e.message.split('\n')[0]}`);
        } finally {
          // Desfaz o que o print mudou no banco (ex.: o caixa aberto só para ele).
          if (opcoes.depois) {
            try {
              opcoes.depois();
            } catch (e) {
              console.log(`depois de ${nome}: ${String(e.stderr ?? e.message).split('\n')[0]}`);
            }
          }
        }
      }
      await ctx.close();
    }
  }
} finally {
  await browser.close();
}
if (falhas) process.exitCode = 1;
