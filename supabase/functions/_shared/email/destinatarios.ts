// ============================================================================
// Quem recebe os e-mails da clínica. Sem Deno (testado em
// src/edge/emailDisparos.test.ts).
// ============================================================================
import type { SupabaseClient } from '../tipos.ts';

export interface Destinatario {
  id: string;
  email: string;
  /** Primeiro nome, para o "Olá, ...". */
  nome: string;
}

export interface ClinicaEmail {
  nome: string;
  emailContato: string | null;
  endereco: string | null;
}

/** "Ana Paula Souza" → "Ana". Sem nome, usa o padrão ("Olá, equipe!"). */
export function primeiroNome(nomeCompleto: string | null | undefined, padrao = 'equipe'): string {
  const n = String(nomeCompleto ?? '').trim().split(/\s+/)[0];
  return n || padrao;
}

/** Admins ativos da clínica que têm e-mail. */
export async function adminsDaClinica(svc: SupabaseClient, clinicaId: string): Promise<Destinatario[]> {
  const { data: vinculos } = await svc
    .from('profissional_clinicas')
    .select('profissional_id')
    .eq('clinica_id', clinicaId)
    .eq('papel', 'admin')
    .eq('ativo', true);
  const ids = (vinculos ?? []).map((v: { profissional_id: string }) => v.profissional_id);
  if (ids.length === 0) return [];
  const { data: perfis } = await svc.from('perfis').select('id, nome_completo, email').in('id', ids);
  return (perfis ?? [])
    .filter((p: { email?: string | null }) => !!p.email)
    .map((p: { id: string; nome_completo: string | null; email: string }) => ({
      id: p.id,
      email: p.email,
      nome: primeiroNome(p.nome_completo),
    }));
}

/** Nome, e-mail de contato e endereço da clínica (null se não existe). */
export async function clinicaParaEmail(svc: SupabaseClient, clinicaId: string): Promise<ClinicaEmail | null> {
  const { data } = await svc
    .from('clinicas')
    .select('nome_comercial, email_contato, endereco')
    .eq('id', clinicaId)
    .maybeSingle();
  if (!data) return null;
  return { nome: data.nome_comercial, emailContato: data.email_contato ?? null, endereco: data.endereco ?? null };
}
