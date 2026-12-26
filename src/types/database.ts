export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      faltas_liberacoes: {
        Row: {
          cliente_id: string
          clinica_id: string
          liberada_em: string
          liberada_por: string | null
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          clinica_id: string
          liberada_em?: string
          liberada_por?: string | null
        }
        Update: {
          cliente_id?: string
          clinica_id?: string
          liberada_em?: string
          liberada_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "faltas_liberacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faltas_liberacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      faltas_ocorrencias: {
        Row: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          cobranca_avulsa_id: string | null
          conta_id: string | null
          criado_em: string
          data_hora: string
          desconsiderada_em: string | null
          desconsiderada_motivo: string | null
          desconsiderada_por: string | null
          devolver: number
          id: string
          taxa_abatida: number
          taxa_forma: string | null
          taxa_motivo: string | null
          taxa_resolvida_em: string | null
          taxa_resolvida_por: string | null
          taxa_status: string | null
          taxa_valor: number | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          cobranca_avulsa_id?: string | null
          conta_id?: string | null
          criado_em?: string
          data_hora: string
          desconsiderada_em?: string | null
          desconsiderada_motivo?: string | null
          desconsiderada_por?: string | null
          devolver?: number
          id?: string
          taxa_abatida?: number
          taxa_forma?: string | null
          taxa_motivo?: string | null
          taxa_resolvida_em?: string | null
          taxa_resolvida_por?: string | null
          taxa_status?: string | null
          taxa_valor?: number | null
          tipo: string
        }
        Update: {
          agendamento_id?: string
          cliente_id?: string
          clinica_id?: string
          cobranca_avulsa_id?: string | null
          conta_id?: string | null
          criado_em?: string
          data_hora?: string
          desconsiderada_em?: string | null
          desconsiderada_motivo?: string | null
          desconsiderada_por?: string | null
          devolver?: number
          id?: string
          taxa_abatida?: number
          taxa_forma?: string | null
          taxa_motivo?: string | null
          taxa_resolvida_em?: string | null
          taxa_resolvida_por?: string | null
          taxa_status?: string | null
          taxa_valor?: number | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "faltas_ocorrencias_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: true
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faltas_ocorrencias_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faltas_ocorrencias_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "faltas_ocorrencias_cobranca_avulsa_id_fkey"
            columns: ["cobranca_avulsa_id"]
            isOneToOne: false
            referencedRelation: "cobrancas_avulsas"
            referencedColumns: ["id"]
          },
        ]
      }
      financeiro_auditoria: {
        Row: {
          acao: string
          antes: Json | null
          caixa_id: string | null
          clinica_id: string
          criado_em: string
          depois: Json | null
          id: number
          motivo: string | null
          registro_id: string
          tabela: string
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          antes?: Json | null
          caixa_id?: string | null
          clinica_id: string
          criado_em?: string
          depois?: Json | null
          id?: number
          motivo?: string | null
          registro_id: string
          tabela: string
          usuario_id?: string | null
        }
        Update: {
          acao?: string
          antes?: Json | null
          caixa_id?: string | null
          clinica_id?: string
          criado_em?: string
          depois?: Json | null
          id?: number
          motivo?: string | null
          registro_id?: string
          tabela?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "financeiro_auditoria_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financeiro_auditoria_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      politica_faltas: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          bloqueio_ativo: boolean
          bloqueio_faltas: number
          clinica_id: string
          sinal_ativo: boolean
          sinal_faltas: number
          taxa_ativa: boolean
          taxa_na_falta: boolean
          taxa_tipo: string
          taxa_valor: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          bloqueio_ativo?: boolean
          bloqueio_faltas?: number
          clinica_id: string
          sinal_ativo?: boolean
          sinal_faltas?: number
          taxa_ativa?: boolean
          taxa_na_falta?: boolean
          taxa_tipo?: string
          taxa_valor?: number
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          bloqueio_ativo?: boolean
          bloqueio_faltas?: number
          clinica_id?: string
          sinal_ativo?: boolean
          sinal_faltas?: number
          taxa_ativa?: boolean
          taxa_na_falta?: boolean
          taxa_tipo?: string
          taxa_valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "politica_faltas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      comissoes_fechamentos: {
        Row: {
          clinica_id: string
          conta_id: string | null
          criado_em: string
          criado_por: string | null
          forma_pagamento: string
          id: string
          observacao: string | null
          pago_em: string
          periodo_fim: string
          periodo_inicio: string
          profissional_id: string
          qtd_atendimentos: number
          qtd_produtos: number
          valor_atendimentos: number
          valor_produtos: number
          valor_total: number
        }
        Insert: {
          clinica_id: string
          conta_id?: string | null
          criado_em?: string
          criado_por?: string | null
          forma_pagamento: string
          id?: string
          observacao?: string | null
          pago_em: string
          periodo_fim: string
          periodo_inicio: string
          profissional_id: string
          qtd_atendimentos?: number
          qtd_produtos?: number
          valor_atendimentos?: number
          valor_produtos?: number
          valor_total?: number
        }
        Update: {
          clinica_id?: string
          conta_id?: string | null
          criado_em?: string
          criado_por?: string | null
          forma_pagamento?: string
          id?: string
          observacao?: string | null
          pago_em?: string
          periodo_fim?: string
          periodo_inicio?: string
          profissional_id?: string
          qtd_atendimentos?: number
          qtd_produtos?: number
          valor_atendimentos?: number
          valor_produtos?: number
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "comissoes_fechamentos_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      agendamentos: {
        Row: {
          acao_token: string
          caixa_id: string | null
          cliente_id: string
          clinica_id: string
          convenio_nome: string | null
          criado_em: string
          criado_pela_cliente: boolean
          data_hora: string
          data_pagamento: string | null
          desconto_aplicado_em: string | null
          desconto_aplicado_por: string | null
          desconto_motivo: string | null
          desconto_tipo: string | null
          desconto_valor: number | null
          forma_pagamento: string | null
          id: string
          observacoes: string | null
          pacote_contratado_id: string | null
          pagamento_tipo: string | null
          pago: boolean | null
          parcelas: number | null
          profissional_id: string
          reembolsado_em: string | null
          reembolso_pendente: boolean
          politica_taxa: Json | null
          sinal_exigido_ate: string | null
          presenca_confirmada_em: string | null
          presenca_confirmada_por: string | null
          presenca_aviso_em: string | null
          remarcado_em: string | null
          liberado_em: string | null
          liberado_por: string | null
          motivo_cancelamento: string | null
          servico_id: string
          sessao_numero: number | null
          sessao_pacote_consumida: boolean
          status: string
          valor_comissao: number | null
          valor_original: number | null
          valor_pago: number
          valor_pago_online: number
          valor_total: number | null
        }
        ComputedFields: never
        Insert: {
          acao_token?: string
          caixa_id?: string | null
          cliente_id: string
          clinica_id: string
          convenio_nome?: string | null
          criado_em?: string
          criado_pela_cliente?: boolean
          data_hora: string
          data_pagamento?: string | null
          desconto_aplicado_em?: string | null
          desconto_aplicado_por?: string | null
          desconto_motivo?: string | null
          desconto_tipo?: string | null
          desconto_valor?: number | null
          forma_pagamento?: string | null
          id?: string
          observacoes?: string | null
          pacote_contratado_id?: string | null
          pagamento_tipo?: string | null
          pago?: boolean | null
          parcelas?: number | null
          profissional_id: string
          reembolsado_em?: string | null
          reembolso_pendente?: boolean
          politica_taxa?: Json | null
          sinal_exigido_ate?: string | null
          presenca_confirmada_em?: string | null
          presenca_confirmada_por?: string | null
          presenca_aviso_em?: string | null
          remarcado_em?: string | null
          liberado_em?: string | null
          liberado_por?: string | null
          motivo_cancelamento?: string | null
          servico_id: string
          sessao_numero?: number | null
          sessao_pacote_consumida?: boolean
          status?: string
          valor_comissao?: number | null
          valor_original?: number | null
          valor_pago?: number
          valor_pago_online?: number
          valor_total?: number | null
        }
        Update: {
          acao_token?: string
          caixa_id?: string | null
          cliente_id?: string
          clinica_id?: string
          convenio_nome?: string | null
          criado_em?: string
          criado_pela_cliente?: boolean
          data_hora?: string
          data_pagamento?: string | null
          desconto_aplicado_em?: string | null
          desconto_aplicado_por?: string | null
          desconto_motivo?: string | null
          desconto_tipo?: string | null
          desconto_valor?: number | null
          forma_pagamento?: string | null
          id?: string
          observacoes?: string | null
          pacote_contratado_id?: string | null
          pagamento_tipo?: string | null
          pago?: boolean | null
          parcelas?: number | null
          profissional_id?: string
          reembolsado_em?: string | null
          reembolso_pendente?: boolean
          politica_taxa?: Json | null
          sinal_exigido_ate?: string | null
          presenca_confirmada_em?: string | null
          presenca_confirmada_por?: string | null
          presenca_aviso_em?: string | null
          remarcado_em?: string | null
          liberado_em?: string | null
          liberado_por?: string | null
          motivo_cancelamento?: string | null
          servico_id?: string
          sessao_numero?: number | null
          sessao_pacote_consumida?: boolean
          status?: string
          valor_comissao?: number | null
          valor_original?: number | null
          valor_pago?: number
          valor_pago_online?: number
          valor_total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "agendamentos_caixa_id_fkey"
            columns: ["caixa_id"]
            isOneToOne: false
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_desconto_aplicado_por_fkey"
            columns: ["desconto_aplicado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_pacote_contratado_id_fkey"
            columns: ["pacote_contratado_id"]
            isOneToOne: false
            referencedRelation: "pacotes_contratados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agendamentos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      asaas_webhook_eventos: {
        Row: {
          clinica_id: string | null
          evento: string | null
          evento_id: string
          origem: string
          payment_id: string | null
          recebido_em: string
        }
        ComputedFields: never
        Insert: {
          clinica_id?: string | null
          evento?: string | null
          evento_id: string
          origem: string
          payment_id?: string | null
          recebido_em?: string
        }
        Update: {
          clinica_id?: string | null
          evento?: string | null
          evento_id?: string
          origem?: string
          payment_id?: string | null
          recebido_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "asaas_webhook_eventos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas_clinicas: {
        Row: {
          atualizado_em: string
          bloqueio_em: string | null
          card_brand: string | null
          card_exp: string | null
          card_last4: string | null
          ciclo: string | null
          clinica_id: string
          criado_em: string
          cupom_cobrancas_restantes: number | null
          cupom_codigo: string | null
          cupom_id: string | null
          cupom_tipo: string | null
          cupom_valor: number | null
          data_inicio: string
          forma_pagamento: string | null
          gateway_customer_id: string | null
          gateway_subscription_id: string | null
          id: string
          metadata: Json | null
          plano_id: string
          proximo_vencimento: string | null
          status: string
          trial_ate: string | null
          valor_pago_ultimo: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          bloqueio_em?: string | null
          card_brand?: string | null
          card_exp?: string | null
          card_last4?: string | null
          ciclo?: string | null
          clinica_id: string
          criado_em?: string
          cupom_cobrancas_restantes?: number | null
          cupom_codigo?: string | null
          cupom_id?: string | null
          cupom_tipo?: string | null
          cupom_valor?: number | null
          data_inicio?: string
          forma_pagamento?: string | null
          gateway_customer_id?: string | null
          gateway_subscription_id?: string | null
          id?: string
          metadata?: Json | null
          plano_id: string
          proximo_vencimento?: string | null
          status?: string
          trial_ate?: string | null
          valor_pago_ultimo?: number | null
        }
        Update: {
          atualizado_em?: string
          bloqueio_em?: string | null
          card_brand?: string | null
          card_exp?: string | null
          card_last4?: string | null
          ciclo?: string | null
          clinica_id?: string
          criado_em?: string
          cupom_cobrancas_restantes?: number | null
          cupom_codigo?: string | null
          cupom_id?: string | null
          cupom_tipo?: string | null
          cupom_valor?: number | null
          data_inicio?: string
          forma_pagamento?: string | null
          gateway_customer_id?: string | null
          gateway_subscription_id?: string | null
          id?: string
          metadata?: Json | null
          plano_id?: string
          proximo_vencimento?: string | null
          status?: string
          trial_ate?: string | null
          valor_pago_ultimo?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_clinicas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_clinicas_cupom_id_fkey"
            columns: ["cupom_id"]
            isOneToOne: false
            referencedRelation: "cupons"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_clinicas_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "planos_assinatura"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas_faturas: {
        Row: {
          atualizado_em: string
          clinica_id: string
          conta_periodo: boolean
          criado_em: string
          descricao: string | null
          forma_pagamento: string | null
          gateway_payment_id: string | null
          id: string
          pago_em: string | null
          pix_payload: string | null
          status: string
          url_fatura: string | null
          valor: number
          vencimento: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          clinica_id: string
          conta_periodo?: boolean
          criado_em?: string
          descricao?: string | null
          forma_pagamento?: string | null
          gateway_payment_id?: string | null
          id?: string
          pago_em?: string | null
          pix_payload?: string | null
          status?: string
          url_fatura?: string | null
          valor?: number
          vencimento?: string | null
        }
        Update: {
          atualizado_em?: string
          clinica_id?: string
          conta_periodo?: boolean
          criado_em?: string
          descricao?: string | null
          forma_pagamento?: string | null
          gateway_payment_id?: string | null
          id?: string
          pago_em?: string | null
          pix_payload?: string | null
          status?: string
          url_fatura?: string | null
          valor?: number
          vencimento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_faturas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas_trocas: {
        Row: {
          aplicada_em: string | null
          ciclo: string
          ciclo_de: string | null
          clinica_id: string
          criado_em: string
          criado_por: string | null
          cupom: Json | null
          diferenca: number | null
          forma_pagamento: string | null
          gateway_customer_id: string | null
          gateway_payment_id: string | null
          gateway_subscription_id: string | null
          id: string
          plano_id: string
          plano_id_de: string | null
          status: string
          tipo: string
          url_fatura: string | null
          vale_em: string | null
          valor_ciclo: number
          valor_ciclo_de: number | null
        }
        ComputedFields: never
        Insert: {
          aplicada_em?: string | null
          ciclo: string
          ciclo_de?: string | null
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          cupom?: Json | null
          diferenca?: number | null
          forma_pagamento?: string | null
          gateway_customer_id?: string | null
          gateway_payment_id?: string | null
          gateway_subscription_id?: string | null
          id?: string
          plano_id: string
          plano_id_de?: string | null
          status?: string
          tipo: string
          url_fatura?: string | null
          vale_em?: string | null
          valor_ciclo: number
          valor_ciclo_de?: number | null
        }
        Update: {
          aplicada_em?: string | null
          ciclo?: string
          ciclo_de?: string | null
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          cupom?: Json | null
          diferenca?: number | null
          forma_pagamento?: string | null
          gateway_customer_id?: string | null
          gateway_payment_id?: string | null
          gateway_subscription_id?: string | null
          id?: string
          plano_id?: string
          plano_id_de?: string | null
          status?: string
          tipo?: string
          url_fatura?: string | null
          vale_em?: string | null
          valor_ciclo?: number
          valor_ciclo_de?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_trocas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_trocas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_trocas_plano_id_de_fkey"
            columns: ["plano_id_de"]
            isOneToOne: false
            referencedRelation: "planos_assinatura"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_trocas_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "planos_assinatura"
            referencedColumns: ["id"]
          },
        ]
      }
      auditoria_acesso: {
        Row: {
          acao: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          id: number
          recurso: string
          recurso_id: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          id?: number
          recurso: string
          recurso_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          acao?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          id?: number
          recurso?: string
          recurso_id?: string | null
          usuario_id?: string | null
        }
        Relationships: []
      }
      avaliacoes_convites: {
        Row: {
          agendamento_id: string
          clinica_id: string
          cliente_id: string
          convidado_em: string
          lembrete_em: string | null
          lembrete_email: boolean
        }
        Insert: {
          agendamento_id: string
          clinica_id: string
          cliente_id: string
          convidado_em?: string
          lembrete_em?: string | null
          lembrete_email?: boolean
        }
        Update: {
          agendamento_id?: string
          clinica_id?: string
          cliente_id?: string
          convidado_em?: string
          lembrete_em?: string | null
          lembrete_email?: boolean
        }
        Relationships: []
      }
      avaliacoes_retornos: {
        Row: {
          avaliacao_id: string
          clinica_id: string
          observacao: string
          resolvida_em: string
          resolvida_por: string | null
        }
        Insert: {
          avaliacao_id: string
          clinica_id: string
          observacao: string
          resolvida_em?: string
          resolvida_por?: string | null
        }
        Update: {
          avaliacao_id?: string
          clinica_id?: string
          observacao?: string
          resolvida_em?: string
          resolvida_por?: string | null
        }
        Relationships: []
      }
      avaliacoes: {
        Row: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          comentario: string | null
          criado_em: string
          fotos: Json | null
          id: string
          nota: number
          profissional_id: string
          tags: Json | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          comentario?: string | null
          criado_em?: string
          fotos?: Json | null
          id?: string
          nota: number
          profissional_id: string
          tags?: Json | null
        }
        Update: {
          agendamento_id?: string
          cliente_id?: string
          clinica_id?: string
          comentario?: string | null
          criado_em?: string
          fotos?: Json | null
          id?: string
          nota?: number
          profissional_id?: string
          tags?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "avaliacoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: true
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avaliacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avaliacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avaliacoes_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      bloqueios_agenda: {
        Row: {
          clinica_id: string
          criado_em: string
          criado_por: string | null
          data: string
          dia_todo: boolean | null
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          motivo: string | null
          profissional_id: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          data: string
          dia_todo?: boolean | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          profissional_id?: string | null
          usuario_id?: string | null
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          data?: string
          dia_todo?: boolean | null
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          motivo?: string | null
          profissional_id?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bloqueios_agenda_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bloqueios_agenda_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bloqueios_agenda_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bloqueios_agenda_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      cadastro_clinica_tentativas: {
        Row: {
          criado_em: string
          email: string
          id: number
          ip_hash: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          email: string
          id?: number
          ip_hash: string
        }
        Update: {
          criado_em?: string
          email?: string
          id?: number
          ip_hash?: string
        }
        Relationships: []
      }
      caixas: {
        Row: {
          aberto_em: string
          clinica_id: string
          fechado_em: string | null
          id: string
          observacoes: string | null
          saldo_final_real: number | null
          saldo_inicial: number
          status: string
          total_entradas: number | null
          total_saidas: number | null
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          aberto_em?: string
          clinica_id: string
          fechado_em?: string | null
          id?: string
          observacoes?: string | null
          saldo_final_real?: number | null
          saldo_inicial?: number
          status?: string
          total_entradas?: number | null
          total_saidas?: number | null
          usuario_id: string
        }
        Update: {
          aberto_em?: string
          clinica_id?: string
          fechado_em?: string | null
          id?: string
          observacoes?: string | null
          saldo_final_real?: number | null
          saldo_inicial?: number
          status?: string
          total_entradas?: number | null
          total_saidas?: number | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "caixas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "caixas_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      categorias: {
        Row: {
          clinica_id: string
          criado_em: string
          icone_url: string | null
          id: string
          nome: string
          ordem: number | null
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          icone_url?: string | null
          id?: string
          nome: string
          ordem?: number | null
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          icone_url?: string | null
          id?: string
          nome?: string
          ordem?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "categorias_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      clinica_cliente_notas: {
        Row: {
          atualizado_em: string
          atualizado_por: string | null
          cliente_id: string
          clinica_id: string
          observacoes: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          atualizado_por?: string | null
          cliente_id: string
          clinica_id: string
          observacoes: string
        }
        Update: {
          atualizado_em?: string
          atualizado_por?: string | null
          cliente_id?: string
          clinica_id?: string
          observacoes?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinica_cliente_notas_atualizado_por_fkey"
            columns: ["atualizado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinica_cliente_notas_clinica_id_cliente_id_fkey"
            columns: ["clinica_id", "cliente_id"]
            isOneToOne: true
            referencedRelation: "clinica_clientes"
            referencedColumns: ["clinica_id", "cliente_id"]
          },
        ]
      }
      clinica_cliente_pedidos: {
        Row: {
          cliente_id: string
          clinica_id: string
          criado_em: string
          id: string
          respondido_em: string | null
          solicitado_por: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          clinica_id: string
          criado_em?: string
          id?: string
          respondido_em?: string | null
          solicitado_por?: string | null
          status?: string
        }
        Update: {
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          id?: string
          respondido_em?: string | null
          solicitado_por?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinica_cliente_pedidos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinica_cliente_pedidos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinica_cliente_pedidos_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      clinica_clientes: {
        Row: {
          cliente_id: string
          clinica_id: string
          criado_em: string
          origem: string
          recebe_retorno: boolean
          retorno_token: string
        }
        ComputedFields: never
        Insert: {
          cliente_id: string
          clinica_id: string
          criado_em?: string
          origem: string
          recebe_retorno?: boolean
          retorno_token?: string
        }
        Update: {
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          origem?: string
          recebe_retorno?: boolean
          retorno_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinica_clientes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinica_clientes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      clinicas: {
        Row: {
          ativo: boolean
          atualizado_em: string
          capa_url: string | null
          cidade: string | null
          cpf_cnpj: string | null
          criado_em: string
          descricao: string | null
          email_contato: string | null
          endereco: string | null
          id: string
          logo_url: string | null
          nome_comercial: string
          slug: string
          suspensa_manual: boolean
          telefone: string | null
          uf: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          capa_url?: string | null
          cidade?: string | null
          cpf_cnpj?: string | null
          criado_em?: string
          descricao?: string | null
          email_contato?: string | null
          endereco?: string | null
          id?: string
          logo_url?: string | null
          nome_comercial: string
          slug: string
          suspensa_manual?: boolean
          telefone?: string | null
          uf?: string | null
          whatsapp?: string | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          capa_url?: string | null
          cidade?: string | null
          cpf_cnpj?: string | null
          criado_em?: string
          descricao?: string | null
          email_contato?: string | null
          endereco?: string | null
          id?: string
          logo_url?: string | null
          nome_comercial?: string
          slug?: string
          suspensa_manual?: boolean
          telefone?: string | null
          uf?: string | null
          whatsapp?: string | null
        }
        Relationships: []
      }
      clinicas_favoritas: {
        Row: {
          cliente_id: string
          clinica_id: string
          criado_em: string
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string
          clinica_id: string
          criado_em?: string
        }
        Update: {
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinicas_favoritas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinicas_favoritas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      clinicas_visitadas: {
        Row: {
          cliente_id: string
          clinica_id: string
          visitado_em: string
        }
        ComputedFields: never
        Insert: {
          cliente_id?: string
          clinica_id: string
          visitado_em?: string
        }
        Update: {
          cliente_id?: string
          clinica_id?: string
          visitado_em?: string
        }
        Relationships: [
          {
            foreignKeyName: "clinicas_visitadas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "clinicas_visitadas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      cobranca_avulsa_itens: {
        Row: {
          agendamento_id: string | null
          clinica_id: string
          cobranca_id: string
          entregue_em: string | null
          entregue_por: string | null
          id: string
          nome: string
          ordem: number
          produto_id: string | null
          quantidade: number
          tipo: string
          valor_pago: number
          valor_total: number
          valor_unitario: number
          venda_id: string | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          clinica_id: string
          cobranca_id: string
          entregue_em?: string | null
          entregue_por?: string | null
          id?: string
          nome: string
          ordem?: number
          produto_id?: string | null
          quantidade?: number
          tipo: string
          valor_pago?: number
          valor_total: number
          valor_unitario: number
          venda_id?: string | null
        }
        Update: {
          agendamento_id?: string | null
          clinica_id?: string
          cobranca_id?: string
          entregue_em?: string | null
          entregue_por?: string | null
          id?: string
          nome?: string
          ordem?: number
          produto_id?: string | null
          quantidade?: number
          tipo?: string
          valor_pago?: number
          valor_total?: number
          valor_unitario?: number
          venda_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cobranca_avulsa_itens_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_avulsa_itens_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_avulsa_itens_cobranca_id_fkey"
            columns: ["cobranca_id"]
            isOneToOne: false
            referencedRelation: "cobrancas_avulsas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_avulsa_itens_entregue_por_fkey"
            columns: ["entregue_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_avulsa_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobranca_avulsa_itens_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      cobrancas_avulsas: {
        Row: {
          aceita_cartao: boolean
          aceita_pix: boolean
          atualizado_em: string
          cancelado_em: string | null
          cancelado_por: string | null
          cliente_id: string | null
          clinica_id: string
          criado_em: string
          criado_por: string | null
          id: string
          nome: string
          observacoes: string | null
          pago_em: string | null
          parcelas_max: number
          profissional_id: string | null
          status: string
          telefone: string | null
          token: string
          total: number
          transacao_id: string | null
          validade: string
        }
        ComputedFields: never
        Insert: {
          aceita_cartao?: boolean
          aceita_pix?: boolean
          atualizado_em?: string
          cancelado_em?: string | null
          cancelado_por?: string | null
          cliente_id?: string | null
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          nome: string
          observacoes?: string | null
          pago_em?: string | null
          parcelas_max?: number
          profissional_id?: string | null
          status?: string
          telefone?: string | null
          token?: string
          total: number
          transacao_id?: string | null
          validade: string
        }
        Update: {
          aceita_cartao?: boolean
          aceita_pix?: boolean
          atualizado_em?: string
          cancelado_em?: string | null
          cancelado_por?: string | null
          cliente_id?: string | null
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          nome?: string
          observacoes?: string | null
          pago_em?: string | null
          parcelas_max?: number
          profissional_id?: string | null
          status?: string
          telefone?: string | null
          token?: string
          total?: number
          transacao_id?: string | null
          validade?: string
        }
        Relationships: [
          {
            foreignKeyName: "cobrancas_avulsas_cancelado_por_fkey"
            columns: ["cancelado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_avulsas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_avulsas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_avulsas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_avulsas_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cobrancas_avulsas_transacao_id_fkey"
            columns: ["transacao_id"]
            isOneToOne: false
            referencedRelation: "pagamentos_transacoes"
            referencedColumns: ["id"]
          },
        ]
      }
      configuracoes_clinica: {
        Row: {
          atualizado_em: string
          bairro: string | null
          cep: string | null
          cidade: string | null
          clinica_id: string
          comodidades: NonNullable<Json>
          desconto_maximo_percentual: number | null
          descricao: string | null
          email_contato: string | null
          endereco: string | null
          formas_pagamento: NonNullable<Json>
          id: string
          link_avaliacao_google: string | null
          logo_url: string | null
          nome_comercial: string
          numero: string | null
          prazo_cancelamento_horas: number
          redes_sociais: NonNullable<Json>
          rua: string | null
          sobre: string | null
          taxa_credito: number | null
          taxa_credito_parcelado: number | null
          taxa_debito: number | null
          taxa_pix: number | null
          telefone_fixo: string | null
          telefone_fixo_ativo: boolean | null
          uf: string | null
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          clinica_id: string
          comodidades?: NonNullable<Json>
          desconto_maximo_percentual?: number | null
          descricao?: string | null
          email_contato?: string | null
          endereco?: string | null
          formas_pagamento?: NonNullable<Json>
          id?: string
          link_avaliacao_google?: string | null
          logo_url?: string | null
          nome_comercial: string
          numero?: string | null
          prazo_cancelamento_horas?: number
          redes_sociais?: NonNullable<Json>
          rua?: string | null
          sobre?: string | null
          taxa_credito?: number | null
          taxa_credito_parcelado?: number | null
          taxa_debito?: number | null
          taxa_pix?: number | null
          telefone_fixo?: string | null
          telefone_fixo_ativo?: boolean | null
          uf?: string | null
          whatsapp?: string | null
        }
        Update: {
          atualizado_em?: string
          bairro?: string | null
          cep?: string | null
          cidade?: string | null
          clinica_id?: string
          comodidades?: NonNullable<Json>
          desconto_maximo_percentual?: number | null
          descricao?: string | null
          email_contato?: string | null
          endereco?: string | null
          formas_pagamento?: NonNullable<Json>
          id?: string
          link_avaliacao_google?: string | null
          logo_url?: string | null
          nome_comercial?: string
          numero?: string | null
          prazo_cancelamento_horas?: number
          redes_sociais?: NonNullable<Json>
          rua?: string | null
          sobre?: string | null
          taxa_credito?: number | null
          taxa_credito_parcelado?: number | null
          taxa_debito?: number | null
          taxa_pix?: number | null
          telefone_fixo?: string | null
          telefone_fixo_ativo?: boolean | null
          uf?: string | null
          whatsapp?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "configuracoes_clinica_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      consentimentos: {
        Row: {
          aceito_em: string
          contexto: string | null
          documento: string
          email: string
          id: string
          user_agent: string | null
          user_id: string | null
          versao: string
        }
        ComputedFields: never
        Insert: {
          aceito_em?: string
          contexto?: string | null
          documento: string
          email: string
          id?: string
          user_agent?: string | null
          user_id?: string | null
          versao: string
        }
        Update: {
          aceito_em?: string
          contexto?: string | null
          documento?: string
          email?: string
          id?: string
          user_agent?: string | null
          user_id?: string | null
          versao?: string
        }
        Relationships: [
          {
            foreignKeyName: "consentimentos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      contas: {
        Row: {
          insumo_lote_id: string | null
          caixa_id: string | null
          categoria: string | null
          cliente_id: string | null
          clinica_id: string
          comprovante_path: string | null
          criado_em: string
          criado_por: string | null
          data_pagamento: string | null
          data_vencimento: string
          descricao: string | null
          despesa: boolean
          forma_pagamento: string | null
          fornecedor: string | null
          id: string
          metadata: Json | null
          profissional_id: string | null
          serie_id: string | null
          status_pagamento: string
          taxa_pagamento: number
          tipo_conta: string
          titulo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          insumo_lote_id?: string | null
          caixa_id?: string | null
          categoria?: string | null
          cliente_id?: string | null
          clinica_id: string
          comprovante_path?: string | null
          criado_em?: string
          criado_por?: string | null
          data_pagamento?: string | null
          data_vencimento: string
          descricao?: string | null
          despesa?: boolean
          forma_pagamento?: string | null
          fornecedor?: string | null
          id?: string
          metadata?: Json | null
          profissional_id?: string | null
          serie_id?: string | null
          status_pagamento?: string
          taxa_pagamento?: number
          tipo_conta: string
          titulo: string
          valor: number
        }
        Update: {
          insumo_lote_id?: string | null
          caixa_id?: string | null
          categoria?: string | null
          cliente_id?: string | null
          clinica_id?: string
          comprovante_path?: string | null
          criado_em?: string
          criado_por?: string | null
          data_pagamento?: string | null
          data_vencimento?: string
          descricao?: string | null
          despesa?: boolean
          forma_pagamento?: string | null
          fornecedor?: string | null
          id?: string
          metadata?: Json | null
          profissional_id?: string | null
          serie_id?: string | null
          status_pagamento?: string
          taxa_pagamento?: number
          tipo_conta?: string
          titulo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "contas_caixa_id_fkey"
            columns: ["caixa_id"]
            isOneToOne: false
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "contas_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      cupom_tentativas: {
        Row: {
          criado_em: string
          id: number
          usuario_id: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: number
          usuario_id: string
        }
        Update: {
          criado_em?: string
          id?: number
          usuario_id?: string
        }
        Relationships: []
      }
      cupons: {
        Row: {
          ativo: boolean
          atualizado_em: string
          ciclos: string[] | null
          codigo: string
          criado_em: string
          descricao: string | null
          duracao_cobrancas: number | null
          id: string
          max_usos: number | null
          planos_ids: string[] | null
          tipo: string
          usos: number
          validade: string | null
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          ciclos?: string[] | null
          codigo: string
          criado_em?: string
          descricao?: string | null
          duracao_cobrancas?: number | null
          id?: string
          max_usos?: number | null
          planos_ids?: string[] | null
          tipo: string
          usos?: number
          validade?: string | null
          valor: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          ciclos?: string[] | null
          codigo?: string
          criado_em?: string
          descricao?: string | null
          duracao_cobrancas?: number | null
          id?: string
          max_usos?: number | null
          planos_ids?: string[] | null
          tipo?: string
          usos?: number
          validade?: string | null
          valor?: number
        }
        Relationships: []
      }
      cupons_clinica: {
        Row: {
          ativo: boolean
          atualizado_em: string
          cliente_id: string | null
          clinica_id: string
          codigo: string
          criado_em: string
          criado_por: string | null
          descricao: string | null
          fim: string | null
          id: string
          inicio: string
          max_por_cliente: number | null
          max_usos: number | null
          pacotes_ids: string[] | null
          primeira_visita: boolean
          servicos_ids: string[] | null
          tipo: string
          vale_avulso: boolean
          vale_pacote: boolean
          valor: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id: string
          codigo: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          fim?: string | null
          id?: string
          inicio: string
          max_por_cliente?: number | null
          max_usos?: number | null
          pacotes_ids?: string[] | null
          primeira_visita?: boolean
          servicos_ids?: string[] | null
          tipo: string
          vale_avulso?: boolean
          vale_pacote?: boolean
          valor: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id?: string
          codigo?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          fim?: string | null
          id?: string
          inicio?: string
          max_por_cliente?: number | null
          max_usos?: number | null
          pacotes_ids?: string[] | null
          primeira_visita?: boolean
          servicos_ids?: string[] | null
          tipo?: string
          vale_avulso?: boolean
          vale_pacote?: boolean
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "cupons_clinica_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      cupons_clinica_usos: {
        Row: {
          agendamento_id: string | null
          aplicado_por: string | null
          cliente_id: string
          clinica_id: string
          codigo: string
          criado_em: string
          cupom_id: string
          desconto: number
          devolvido_em: string | null
          devolvido_motivo: string | null
          id: string
          pacote_contratado_id: string | null
          valor_original: number
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string | null
          aplicado_por?: string | null
          cliente_id: string
          clinica_id: string
          codigo: string
          criado_em?: string
          cupom_id: string
          desconto: number
          devolvido_em?: string | null
          devolvido_motivo?: string | null
          id?: string
          pacote_contratado_id?: string | null
          valor_original: number
        }
        Update: {
          agendamento_id?: string | null
          aplicado_por?: string | null
          cliente_id?: string
          clinica_id?: string
          codigo?: string
          criado_em?: string
          cupom_id?: string
          desconto?: number
          devolvido_em?: string | null
          devolvido_motivo?: string | null
          id?: string
          pacote_contratado_id?: string | null
          valor_original?: number
        }
        Relationships: [
          {
            foreignKeyName: "cupons_clinica_usos_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_usos_aplicado_por_fkey"
            columns: ["aplicado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_usos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_usos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_usos_pacote_contratado_id_fkey"
            columns: ["pacote_contratado_id"]
            isOneToOne: false
            referencedRelation: "pacotes_contratados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_clinica_usos_cupom_id_fkey"
            columns: ["cupom_id"]
            isOneToOne: false
            referencedRelation: "cupons_clinica"
            referencedColumns: ["id"]
          },
        ]
      }
      cupons_aplicacoes: {
        Row: {
          clinica_id: string
          criado_em: string
          cupom_codigo: string
          cupom_id: string | null
          desconto: number
          gateway_payment_id: string
          valor_original: number
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          cupom_codigo: string
          cupom_id?: string | null
          desconto: number
          gateway_payment_id: string
          valor_original: number
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          cupom_codigo?: string
          cupom_id?: string | null
          desconto?: number
          gateway_payment_id?: string
          valor_original?: number
        }
        Relationships: [
          {
            foreignKeyName: "cupons_aplicacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_aplicacoes_cupom_id_fkey"
            columns: ["cupom_id"]
            isOneToOne: false
            referencedRelation: "cupons"
            referencedColumns: ["id"]
          },
        ]
      }
      cupons_resgates: {
        Row: {
          clinica_id: string
          criado_em: string
          cupom_id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          cupom_id: string
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          cupom_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cupons_resgates_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cupons_resgates_cupom_id_fkey"
            columns: ["cupom_id"]
            isOneToOne: false
            referencedRelation: "cupons"
            referencedColumns: ["id"]
          },
        ]
      }
      dashboard_atividades: {
        Row: {
          clinica_id: string | null
          criado_em: string
          descricao: string | null
          id: string
          is_lida: boolean | null
          metadata: Json | null
          tipo: string
          titulo: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          clinica_id?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          is_lida?: boolean | null
          metadata?: Json | null
          tipo: string
          titulo: string
          user_id?: string | null
        }
        Update: {
          clinica_id?: string | null
          criado_em?: string
          descricao?: string | null
          id?: string
          is_lida?: boolean | null
          metadata?: Json | null
          tipo?: string
          titulo?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "dashboard_atividades_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dashboard_atividades_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      evolucao_adendos: {
        Row: {
          autor_id: string | null
          clinica_id: string
          criado_em: string
          evolucao_id: string
          id: string
          texto: string
        }
        ComputedFields: never
        Insert: {
          autor_id?: string | null
          clinica_id: string
          criado_em?: string
          evolucao_id: string
          id?: string
          texto: string
        }
        Update: {
          autor_id?: string | null
          clinica_id?: string
          criado_em?: string
          evolucao_id?: string
          id?: string
          texto?: string
        }
        Relationships: [
          {
            foreignKeyName: "evolucao_adendos_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evolucao_adendos_evolucao_id_fkey"
            columns: ["evolucao_id"]
            isOneToOne: false
            referencedRelation: "evolucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      evolucao_produtos: {
        Row: {
          lote_id: string | null
          insumo_id: string | null
          clinica_id: string
          evolucao_id: string
          id: string
          lote: string | null
          ordem: number
          produto: string
          quantidade: number | null
          unidade: string | null
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          lote_id?: string | null
          insumo_id?: string | null
          clinica_id: string
          evolucao_id: string
          id?: string
          lote?: string | null
          ordem?: number
          produto: string
          quantidade?: number | null
          unidade?: string | null
          validade?: string | null
        }
        Update: {
          lote_id?: string | null
          insumo_id?: string | null
          clinica_id?: string
          evolucao_id?: string
          id?: string
          lote?: string | null
          ordem?: number
          produto?: string
          quantidade?: number | null
          unidade?: string | null
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evolucao_produtos_evolucao_id_fkey"
            columns: ["evolucao_id"]
            isOneToOne: false
            referencedRelation: "evolucoes"
            referencedColumns: ["id"]
          },
        ]
      }
      evolucoes: {
        Row: {
          agendamento_id: string | null
          areas: string[]
          atualizado_em: string
          clinica_id: string
          cliente_id: string
          criado_em: string
          criado_por: string | null
          data_atendimento: string
          fecha_em: string
          id: string
          intercorrencias: string | null
          mapa: Json
          orientacoes: string | null
          parametros: Json
          procedimento: string | null
          profissional_id: string | null
          servico_id: string | null
          servico_nome: string | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          areas?: string[]
          atualizado_em?: string
          clinica_id: string
          cliente_id: string
          criado_em?: string
          criado_por?: string | null
          data_atendimento: string
          fecha_em?: string
          id?: string
          intercorrencias?: string | null
          mapa?: Json
          orientacoes?: string | null
          parametros?: Json
          procedimento?: string | null
          profissional_id?: string | null
          servico_id?: string | null
          servico_nome?: string | null
        }
        Update: {
          agendamento_id?: string | null
          areas?: string[]
          atualizado_em?: string
          clinica_id?: string
          cliente_id?: string
          criado_em?: string
          criado_por?: string | null
          data_atendimento?: string
          fecha_em?: string
          id?: string
          intercorrencias?: string | null
          mapa?: Json
          orientacoes?: string | null
          parametros?: Json
          procedimento?: string | null
          profissional_id?: string | null
          servico_id?: string | null
          servico_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "evolucoes_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "evolucoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: true
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      fichas_anamnese: {
        Row: {
          agendamento_id: string | null
          atualizado_em: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          id: string
          modelo_id: string | null
          modelo_nome: string | null
          profissional_id: string | null
          respostas_cliente: NonNullable<Json>
          respostas_profissional: NonNullable<Json>
          schema_snapshot: Json | null
          schema_versao: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          id?: string
          modelo_id?: string | null
          modelo_nome?: string | null
          profissional_id?: string | null
          respostas_cliente?: NonNullable<Json>
          respostas_profissional?: NonNullable<Json>
          schema_snapshot?: Json | null
          schema_versao?: number
          tipo?: string
        }
        Update: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          id?: string
          modelo_id?: string | null
          modelo_nome?: string | null
          profissional_id?: string | null
          respostas_cliente?: NonNullable<Json>
          respostas_profissional?: NonNullable<Json>
          schema_snapshot?: Json | null
          schema_versao?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fichas_anamnese_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "modelos_ficha"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      fichas_anamnese_versoes: {
        Row: {
          alterado_em: string
          alterado_por: string | null
          cliente_id: string
          clinica_id: string
          ficha_id: string
          id: string
          respostas_cliente: Json
          respostas_profissional: Json
          valida_desde: string
        }
        ComputedFields: never
        Insert: {
          alterado_em?: string
          alterado_por?: string | null
          cliente_id: string
          clinica_id: string
          ficha_id: string
          id?: string
          respostas_cliente: Json
          respostas_profissional: Json
          valida_desde: string
        }
        Update: {
          alterado_em?: string
          alterado_por?: string | null
          cliente_id?: string
          clinica_id?: string
          ficha_id?: string
          id?: string
          respostas_cliente?: Json
          respostas_profissional?: Json
          valida_desde?: string
        }
        Relationships: [
          {
            foreignKeyName: "fichas_anamnese_versoes_alterado_por_fkey"
            columns: ["alterado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_versoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_versoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fichas_anamnese_versoes_ficha_id_fkey"
            columns: ["ficha_id"]
            isOneToOne: false
            referencedRelation: "fichas_anamnese"
            referencedColumns: ["id"]
          },
        ]
      }
      fidelidade_config: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          id: string
          inclui_pacotes: boolean
          inclui_produtos: boolean
          pontos_por_atendimento: number
          pontos_por_real: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          id?: string
          inclui_pacotes?: boolean
          inclui_produtos?: boolean
          pontos_por_atendimento?: number
          pontos_por_real?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          id?: string
          inclui_pacotes?: boolean
          inclui_produtos?: boolean
          pontos_por_atendimento?: number
          pontos_por_real?: number
        }
        Relationships: [
          {
            foreignKeyName: "fidelidade_config_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      fidelidade_recompensas: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          criado_em: string
          descricao: string | null
          id: string
          ordem: number
          pontos_custo: number
          produto_id: string | null
          servico_id: string | null
          tipo: string
          titulo: string
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          criado_em?: string
          descricao?: string | null
          id?: string
          ordem?: number
          pontos_custo?: number
          produto_id?: string | null
          servico_id?: string | null
          tipo?: string
          titulo: string
          valor?: number | null
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          ordem?: number
          pontos_custo?: number
          produto_id?: string | null
          servico_id?: string | null
          tipo?: string
          titulo?: string
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fidelidade_recompensas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_recompensas_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_recompensas_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      fidelidade_transacoes: {
        Row: {
          agendamento_id: string | null
          cliente_id: string
          clinica_id: string
          criado_em: string
          criado_por: string | null
          descricao: string | null
          id: string
          origem: string
          pontos: number
          recompensa_id: string | null
          ref_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          cliente_id: string
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          origem?: string
          pontos: number
          recompensa_id?: string | null
          ref_id?: string | null
          tipo: string
        }
        Update: {
          agendamento_id?: string | null
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          origem?: string
          pontos?: number
          recompensa_id?: string | null
          ref_id?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fidelidade_transacoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_transacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_transacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_transacoes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_transacoes_recompensa_id_fkey"
            columns: ["recompensa_id"]
            isOneToOne: false
            referencedRelation: "fidelidade_recompensas"
            referencedColumns: ["id"]
          },
        ]
      }
      formas_pagamento_clinica: {
        Row: {
          ativo: boolean
          atualizado_em: string
          brand: string | null
          clinica_id: string
          criado_em: string
          exp: string | null
          gateway_customer_id: string | null
          gateway_token: string | null
          id: string
          last4: string | null
          principal: boolean
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          brand?: string | null
          clinica_id: string
          criado_em?: string
          exp?: string | null
          gateway_customer_id?: string | null
          gateway_token?: string | null
          id?: string
          last4?: string | null
          principal?: boolean
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          brand?: string | null
          clinica_id?: string
          criado_em?: string
          exp?: string | null
          gateway_customer_id?: string | null
          gateway_token?: string | null
          id?: string
          last4?: string | null
          principal?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "formas_pagamento_clinica_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      fotos_arquivos: {
        Row: {
          criado_em: string
          id: string
          legenda: string | null
          momento: string
          ordem: number
          sessao_id: string
          storage_path: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          id?: string
          legenda?: string | null
          momento: string
          ordem?: number
          sessao_id: string
          storage_path: string
        }
        Update: {
          criado_em?: string
          id?: string
          legenda?: string | null
          momento?: string
          ordem?: number
          sessao_id?: string
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "fotos_arquivos_sessao_id_fkey"
            columns: ["sessao_id"]
            isOneToOne: false
            referencedRelation: "fotos_sessoes"
            referencedColumns: ["id"]
          },
        ]
      }
      fotos_sessoes: {
        Row: {
          agendamento_id: string | null
          atualizado_em: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          data_sessao: string | null
          descricao: string | null
          id: string
          profissional_id: string | null
          regiao: string | null
          titulo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          data_sessao?: string | null
          descricao?: string | null
          id?: string
          profissional_id?: string | null
          regiao?: string | null
          titulo: string
        }
        Update: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          data_sessao?: string | null
          descricao?: string | null
          id?: string
          profissional_id?: string | null
          regiao?: string | null
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fotos_sessoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fotos_sessoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fotos_sessoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fotos_sessoes_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      historico_estoque: {
        Row: {
          clinica_id: string
          criado_em: string
          criado_por: string | null
          id: string
          motivo: string | null
          produto_id: string
          quantidade: number
          tipo_movimentacao: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          motivo?: string | null
          produto_id: string
          quantidade: number
          tipo_movimentacao: string
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          id?: string
          motivo?: string | null
          produto_id?: string
          quantidade?: number
          tipo_movimentacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "historico_estoque_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_estoque_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "historico_estoque_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      horarios_almoco_profissional: {
        Row: {
          ativo: boolean | null
          clinica_id: string
          criado_em: string
          dia_semana: number
          hora_fim: string
          hora_inicio: string
          id: string
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          clinica_id: string
          criado_em?: string
          dia_semana: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id: string
        }
        Update: {
          ativo?: boolean | null
          clinica_id?: string
          criado_em?: string
          dia_semana?: number
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "horarios_almoco_profissional_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horarios_almoco_profissional_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      horarios_clinica: {
        Row: {
          clinica_id: string
          dia_semana: number
          fechado: boolean | null
          hora_fim: string
          hora_inicio: string
          id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          dia_semana: number
          fechado?: boolean | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
        }
        Update: {
          clinica_id?: string
          dia_semana?: number
          fechado?: boolean | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "horarios_clinica_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      horarios_trabalho_profissional: {
        Row: {
          clinica_id: string
          criado_em: string
          dia_semana: number
          fechado: boolean | null
          hora_fim: string
          hora_inicio: string
          id: string
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          dia_semana: number
          fechado?: boolean | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id: string
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          dia_semana?: number
          fechado?: boolean | null
          hora_fim?: string
          hora_inicio?: string
          id?: string
          profissional_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "horarios_trabalho_profissional_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "horarios_trabalho_profissional_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      lembretes_config: {
        Row: {
          antecedencia_horas: number
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          confirmacao_ativa: boolean
          confirmacao_prazo_horas: number
          criado_em: string
          id: string
          template_mensagem: string
        }
        ComputedFields: never
        Insert: {
          antecedencia_horas?: number
          ativo?: boolean
          atualizado_em?: string
          confirmacao_ativa?: boolean
          confirmacao_prazo_horas?: number
          clinica_id: string
          criado_em?: string
          id?: string
          template_mensagem?: string
        }
        Update: {
          antecedencia_horas?: number
          ativo?: boolean
          atualizado_em?: string
          confirmacao_ativa?: boolean
          confirmacao_prazo_horas?: number
          clinica_id?: string
          criado_em?: string
          id?: string
          template_mensagem?: string
        }
        Relationships: [
          {
            foreignKeyName: "lembretes_config_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      lembretes_log: {
        Row: {
          agendamento_id: string
          clinica_id: string
          criado_em: string
          erro: string | null
          id: string
          mensagem: string | null
          provider: string
          proxima_tentativa: string | null
          status: string
          telefone: string | null
          tentativas: number
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          clinica_id: string
          criado_em?: string
          erro?: string | null
          id?: string
          mensagem?: string | null
          provider?: string
          proxima_tentativa?: string | null
          status?: string
          telefone?: string | null
          tentativas?: number
        }
        Update: {
          agendamento_id?: string
          clinica_id?: string
          criado_em?: string
          erro?: string | null
          id?: string
          mensagem?: string | null
          provider?: string
          proxima_tentativa?: string | null
          status?: string
          telefone?: string | null
          tentativas?: number
        }
        Relationships: [
          {
            foreignKeyName: "lembretes_log_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: true
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lembretes_log_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      lista_espera: {
        Row: {
          atualizado_em: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          criado_por: string | null
          dias_semana: number[]
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          observacoes: string | null
          preferencia: string | null
          profissional_id: string | null
          servico_id: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          dias_semana?: number[]
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacoes?: string | null
          preferencia?: string | null
          profissional_id?: string | null
          servico_id?: string | null
          status?: string
        }
        Update: {
          atualizado_em?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          dias_semana?: number[]
          hora_fim?: string | null
          hora_inicio?: string | null
          id?: string
          observacoes?: string | null
          preferencia?: string | null
          profissional_id?: string | null
          servico_id?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "lista_espera_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      logs_admin: {
        Row: {
          acao: string
          admin_id: string
          admin_nome: string | null
          clinica_id: string | null
          criado_em: string
          detalhes: string | null
          id: string
          item_id: string | null
          tabela_afetada: string | null
        }
        ComputedFields: never
        Insert: {
          acao: string
          admin_id: string
          admin_nome?: string | null
          clinica_id?: string | null
          criado_em?: string
          detalhes?: string | null
          id?: string
          item_id?: string | null
          tabela_afetada?: string | null
        }
        Update: {
          acao?: string
          admin_id?: string
          admin_nome?: string | null
          clinica_id?: string | null
          criado_em?: string
          detalhes?: string | null
          id?: string
          item_id?: string | null
          tabela_afetada?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "logs_admin_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "logs_admin_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      modelos_ficha: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          compartilhado: boolean
          criado_em: string
          criado_por: string | null
          descricao: string | null
          id: string
          nome: string
          ordem: number
          schema: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          compartilhado?: boolean
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome: string
          ordem?: number
          schema?: NonNullable<Json>
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          compartilhado?: boolean
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome?: string
          ordem?: number
          schema?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "modelos_ficha_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "modelos_ficha_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      nfse_config: {
        Row: {
          aliquota_iss: number
          ambiente: string
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          cnpj: string | null
          codigo_servico: string | null
          criado_em: string
          descricao_padrao: string | null
          id: string
          inscricao_municipal: string | null
          provedor: string
          razao_social: string | null
          regime_tributario: string | null
          reter_iss: boolean
          servico_municipal_id: string | null
          servico_municipal_nome: string | null
        }
        ComputedFields: never
        Insert: {
          aliquota_iss?: number
          ambiente?: string
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          cnpj?: string | null
          codigo_servico?: string | null
          criado_em?: string
          descricao_padrao?: string | null
          id?: string
          inscricao_municipal?: string | null
          provedor?: string
          razao_social?: string | null
          regime_tributario?: string | null
          reter_iss?: boolean
          servico_municipal_id?: string | null
          servico_municipal_nome?: string | null
        }
        Update: {
          aliquota_iss?: number
          ambiente?: string
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          cnpj?: string | null
          codigo_servico?: string | null
          criado_em?: string
          descricao_padrao?: string | null
          id?: string
          inscricao_municipal?: string | null
          provedor?: string
          razao_social?: string | null
          regime_tributario?: string | null
          reter_iss?: boolean
          servico_municipal_id?: string | null
          servico_municipal_nome?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfse_config_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      nfse_notas: {
        Row: {
          agendamento_id: string | null
          atualizado_em: string
          cliente_id: string | null
          clinica_id: string
          codigo_verificacao: string | null
          criado_em: string
          criado_por: string | null
          descricao: string | null
          externo_id: string | null
          id: string
          mensagem: string | null
          numero: string | null
          status: string
          url_pdf: string | null
          url_xml: string | null
          valor: number
          venda_produto_id: string | null
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id: string
          codigo_verificacao?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          externo_id?: string | null
          id?: string
          mensagem?: string | null
          numero?: string | null
          status?: string
          url_pdf?: string | null
          url_xml?: string | null
          valor?: number
          venda_produto_id?: string | null
        }
        Update: {
          agendamento_id?: string | null
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id?: string
          codigo_verificacao?: string | null
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          externo_id?: string | null
          id?: string
          mensagem?: string | null
          numero?: string | null
          status?: string
          url_pdf?: string | null
          url_xml?: string | null
          valor?: number
          venda_produto_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "nfse_notas_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfse_notas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfse_notas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfse_notas_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "nfse_notas_venda_produto_id_fkey"
            columns: ["venda_produto_id"]
            isOneToOne: false
            referencedRelation: "vendas_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      notificacoes: {
        Row: {
          clinica_id: string | null
          data_criacao: string | null
          id: string
          is_lida: boolean | null
          mensagem: string
          metadata: Json | null
          remetente_id: string | null
          tipo: string
          titulo: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id?: string | null
          data_criacao?: string | null
          id?: string
          is_lida?: boolean | null
          mensagem: string
          metadata?: Json | null
          remetente_id?: string | null
          tipo?: string
          titulo: string
          user_id: string
        }
        Update: {
          clinica_id?: string | null
          data_criacao?: string | null
          id?: string
          is_lida?: boolean | null
          mensagem?: string
          metadata?: Json | null
          remetente_id?: string | null
          tipo?: string
          titulo?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notificacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_remetente_id_fkey"
            columns: ["remetente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notificacoes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamento_itens: {
        Row: {
          valor_pago_online: number
          clinica_id: string
          entregue_em: string | null
          entregue_por: string | null
          id: string
          nome: string
          orcamento_id: string
          ordem: number
          pacote_id: string | null
          produto_id: string | null
          quantidade: number
          servico_id: string | null
          servicos: Json
          tipo: string
          valor_bruto: number
          valor_final: number
          valor_unitario: number
          venda_id: string | null
        }
        ComputedFields: never
        Insert: {
          valor_pago_online?: number
          clinica_id: string
          entregue_em?: string | null
          entregue_por?: string | null
          id?: string
          nome: string
          orcamento_id: string
          ordem?: number
          pacote_id?: string | null
          produto_id?: string | null
          quantidade: number
          servico_id?: string | null
          servicos?: Json
          tipo: string
          valor_bruto: number
          valor_final: number
          valor_unitario: number
          venda_id?: string | null
        }
        Update: {
          valor_pago_online?: number
          clinica_id?: string
          entregue_em?: string | null
          entregue_por?: string | null
          id?: string
          nome?: string
          orcamento_id?: string
          ordem?: number
          pacote_id?: string | null
          produto_id?: string | null
          quantidade?: number
          servico_id?: string | null
          servicos?: Json
          tipo?: string
          valor_bruto?: number
          valor_final?: number
          valor_unitario?: number
          venda_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "orcamento_itens_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_entregue_por_fkey"
            columns: ["entregue_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_orcamento_id_fkey"
            columns: ["orcamento_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_pacote_id_fkey"
            columns: ["pacote_id"]
            isOneToOne: false
            referencedRelation: "pacotes_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamento_itens_venda_id_fkey"
            columns: ["venda_id"]
            isOneToOne: false
            referencedRelation: "vendas_produtos"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamentos: {
        Row: {
          valor_pago_online: number
          aceite_hash: string | null
          aceite_ip: string | null
          aceite_navegador: string | null
          aceite_nome: string | null
          atualizado_em: string
          cancelado_em: string | null
          cliente_id: string
          clinica_id: string
          conteudo_hash: string | null
          criado_em: string
          criado_por: string | null
          desconto_tipo: string | null
          desconto_valor: number
          enviado_em: string | null
          id: string
          nota_interna: string | null
          observacoes: string | null
          origem_id: string | null
          pacote_contratado_id: string | null
          pagamento_escolha: string | null
          profissional_id: string | null
          recusa_motivo: string | null
          respondido_em: string | null
          sinal_percentual: number | null
          status: string
          subtotal: number
          token: string
          total: number
          lembrete_enviado_em: string | null
          ultimo_envio_em: string | null
          validade: string
        }
        ComputedFields: never
        Insert: {
          valor_pago_online?: number
          aceite_hash?: string | null
          aceite_ip?: string | null
          aceite_navegador?: string | null
          aceite_nome?: string | null
          atualizado_em?: string
          cancelado_em?: string | null
          cliente_id: string
          clinica_id: string
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          desconto_tipo?: string | null
          desconto_valor?: number
          enviado_em?: string | null
          id?: string
          nota_interna?: string | null
          observacoes?: string | null
          origem_id?: string | null
          pacote_contratado_id?: string | null
          pagamento_escolha?: string | null
          profissional_id?: string | null
          recusa_motivo?: string | null
          respondido_em?: string | null
          sinal_percentual?: number | null
          status?: string
          subtotal?: number
          token?: string
          total?: number
          lembrete_enviado_em?: string | null
          ultimo_envio_em?: string | null
          validade: string
        }
        Update: {
          valor_pago_online?: number
          aceite_hash?: string | null
          aceite_ip?: string | null
          aceite_navegador?: string | null
          aceite_nome?: string | null
          atualizado_em?: string
          cancelado_em?: string | null
          cliente_id?: string
          clinica_id?: string
          conteudo_hash?: string | null
          criado_em?: string
          criado_por?: string | null
          desconto_tipo?: string | null
          desconto_valor?: number
          enviado_em?: string | null
          id?: string
          nota_interna?: string | null
          observacoes?: string | null
          origem_id?: string | null
          pacote_contratado_id?: string | null
          pagamento_escolha?: string | null
          profissional_id?: string | null
          recusa_motivo?: string | null
          respondido_em?: string | null
          sinal_percentual?: number | null
          status?: string
          subtotal?: number
          token?: string
          total?: number
          lembrete_enviado_em?: string | null
          ultimo_envio_em?: string | null
          validade?: string
        }
        Relationships: [
          {
            foreignKeyName: "orcamentos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_origem_id_fkey"
            columns: ["origem_id"]
            isOneToOne: false
            referencedRelation: "orcamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_pacote_contratado_id_fkey"
            columns: ["pacote_contratado_id"]
            isOneToOne: false
            referencedRelation: "pacotes_contratados"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orcamentos_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      orcamentos_config: {
        Row: {
          atualizado_em: string
          clinica_id: string
          lembrete_ativo: boolean
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          clinica_id: string
          lembrete_ativo?: boolean
        }
        Update: {
          atualizado_em?: string
          clinica_id?: string
          lembrete_ativo?: boolean
        }
        Relationships: []
      }
      pacote_servicos: {
        Row: {
          pacote_id: string
          quantidade_sessoes: number
          servico_id: string
        }
        ComputedFields: never
        Insert: {
          pacote_id: string
          quantidade_sessoes?: number
          servico_id: string
        }
        Update: {
          pacote_id?: string
          quantidade_sessoes?: number
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pacote_servicos_pacote_id_fkey"
            columns: ["pacote_id"]
            isOneToOne: false
            referencedRelation: "pacotes_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacote_servicos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      pacotes_contratados: {
        Row: {
          reembolsado_em: string | null
          reembolso_pendente: boolean
          valor_pago_online: number
          caixa_id: string | null
          cliente_id: string
          clinica_id: string
          comissao_percentual: number | null
          criado_em: string
          forma_pagamento: string | null
          id: string
          pago: boolean
          pago_em: string | null
          parcelas: number
          profissional_id: string | null
          sessoes_realizadas: number
          sessoes_totais: number
          status: string
          template_id: string | null
          valor_pago: number
          pago_online: boolean
          pagamento_escolha: string
        }
        ComputedFields: never
        Insert: {
          reembolsado_em?: string | null
          reembolso_pendente?: boolean
          valor_pago_online?: number
          caixa_id?: string | null
          cliente_id: string
          clinica_id: string
          comissao_percentual?: number | null
          criado_em?: string
          forma_pagamento?: string | null
          id?: string
          pago?: boolean
          pago_em?: string | null
          parcelas?: number
          profissional_id?: string | null
          sessoes_realizadas?: number
          sessoes_totais: number
          status?: string
          template_id?: string | null
          valor_pago: number
          pago_online?: boolean
          pagamento_escolha?: string
        }
        Update: {
          reembolsado_em?: string | null
          reembolso_pendente?: boolean
          valor_pago_online?: number
          caixa_id?: string | null
          cliente_id?: string
          clinica_id?: string
          comissao_percentual?: number | null
          criado_em?: string
          forma_pagamento?: string | null
          id?: string
          pago?: boolean
          pago_em?: string | null
          parcelas?: number
          profissional_id?: string | null
          sessoes_realizadas?: number
          sessoes_totais?: number
          status?: string
          template_id?: string | null
          valor_pago?: number
          pago_online?: boolean
          pagamento_escolha?: string
        }
        Relationships: [
          {
            foreignKeyName: "pacotes_contratados_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacotes_contratados_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacotes_contratados_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacotes_contratados_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "pacotes_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      pacotes_templates: {
        Row: {
          admin_promocao_id: string | null
          ativo: boolean
          categoria_id: string | null
          clinica_id: string
          comissao_percentual: number | null
          criado_em: string
          data_fim_promocao: string | null
          data_inicio_promocao: string | null
          descricao: string | null
          id: string
          imagem_url: string | null
          orcamento_id: string | null
          quantidade_sessoes: number
          titulo: string
          valor_promocional: number | null
          valor_total: number
        }
        ComputedFields: never
        Insert: {
          admin_promocao_id?: string | null
          ativo?: boolean
          categoria_id?: string | null
          clinica_id: string
          comissao_percentual?: number | null
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          descricao?: string | null
          id?: string
          imagem_url?: string | null
          orcamento_id?: string | null
          quantidade_sessoes: number
          titulo: string
          valor_promocional?: number | null
          valor_total: number
        }
        Update: {
          admin_promocao_id?: string | null
          ativo?: boolean
          categoria_id?: string | null
          clinica_id?: string
          comissao_percentual?: number | null
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          descricao?: string | null
          id?: string
          imagem_url?: string | null
          orcamento_id?: string | null
          quantidade_sessoes?: number
          titulo?: string
          valor_promocional?: number | null
          valor_total?: number
        }
        Relationships: [
          {
            foreignKeyName: "pacotes_templates_admin_promocao_id_fkey"
            columns: ["admin_promocao_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacotes_templates_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pacotes_templates_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamentos_config: {
        Row: {
          aceita_cartao: boolean
          aceita_pix: boolean
          ambiente: string
          ativo: boolean
          atualizado_em: string
          chave_api_final: string | null
          chave_api_secret_id: string | null
          chave_publica: string | null
          clinica_id: string
          criado_em: string
          id: string
          percentual_sinal: number
          permite_sinal: boolean
          provedor: string
          webhook_id: string | null
          webhook_registrado_em: string | null
          webhook_token_secret_id: string | null
        }
        ComputedFields: never
        Insert: {
          aceita_cartao?: boolean
          aceita_pix?: boolean
          ambiente?: string
          ativo?: boolean
          atualizado_em?: string
          chave_api_final?: string | null
          chave_api_secret_id?: string | null
          chave_publica?: string | null
          clinica_id: string
          criado_em?: string
          id?: string
          percentual_sinal?: number
          permite_sinal?: boolean
          provedor?: string
          webhook_id?: string | null
          webhook_registrado_em?: string | null
          webhook_token_secret_id?: string | null
        }
        Update: {
          aceita_cartao?: boolean
          aceita_pix?: boolean
          ambiente?: string
          ativo?: boolean
          atualizado_em?: string
          chave_api_final?: string | null
          chave_api_secret_id?: string | null
          chave_publica?: string | null
          clinica_id?: string
          criado_em?: string
          id?: string
          percentual_sinal?: number
          permite_sinal?: boolean
          provedor?: string
          webhook_id?: string | null
          webhook_registrado_em?: string | null
          webhook_token_secret_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_config_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: true
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      pagamentos_transacoes: {
        Row: {
          aplicacao: Json | null
          cobranca_avulsa_id: string | null
          orcamento_id: string | null
          agendamento_id: string | null
          pacote_contratado_id: string | null
          atualizado_em: string
          cliente_id: string | null
          clinica_id: string
          criado_em: string
          desconto: Json | null
          gateway_payment_id: string | null
          id: string
          link_pagamento: string | null
          mensagem: string | null
          metodo: string
          parcelas: number
          pix_payload: string | null
          pix_qr_base64: string | null
          provedor: string
          status: string
          tipo: string
          valor: number
        }
        ComputedFields: never
        Insert: {
          aplicacao?: Json | null
          cobranca_avulsa_id?: string | null
          orcamento_id?: string | null
          agendamento_id?: string | null
          pacote_contratado_id?: string | null
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id: string
          criado_em?: string
          desconto?: Json | null
          gateway_payment_id?: string | null
          id?: string
          link_pagamento?: string | null
          mensagem?: string | null
          metodo: string
          parcelas?: number
          pix_payload?: string | null
          pix_qr_base64?: string | null
          provedor?: string
          status?: string
          tipo?: string
          valor?: number
        }
        Update: {
          aplicacao?: Json | null
          cobranca_avulsa_id?: string | null
          orcamento_id?: string | null
          agendamento_id?: string | null
          pacote_contratado_id?: string | null
          atualizado_em?: string
          cliente_id?: string | null
          clinica_id?: string
          criado_em?: string
          desconto?: Json | null
          gateway_payment_id?: string | null
          id?: string
          link_pagamento?: string | null
          mensagem?: string | null
          metodo?: string
          parcelas?: number
          pix_payload?: string | null
          pix_qr_base64?: string | null
          provedor?: string
          status?: string
          tipo?: string
          valor?: number
        }
        Relationships: [
          {
            foreignKeyName: "pagamentos_transacoes_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_transacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pagamentos_transacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      perfis: {
        Row: {
          ativo: boolean
          avatar_url: string | null
          cargo: string | null
          comissao_agendamentos_percentual: number | null
          comissao_produtos_percentual: number | null
          cpf: string | null
          data_nascimento: string | null
          criado_em: string
          email: string
          id: string
          nome_completo: string
          observacoes_internas: string | null
          telefone: string | null
          tipo: string
          ultimo_login: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          avatar_url?: string | null
          cargo?: string | null
          comissao_agendamentos_percentual?: number | null
          comissao_produtos_percentual?: number | null
          cpf?: string | null
          data_nascimento?: string | null
          criado_em?: string
          email: string
          id: string
          nome_completo: string
          observacoes_internas?: string | null
          telefone?: string | null
          tipo?: string
          ultimo_login?: string | null
        }
        Update: {
          ativo?: boolean
          avatar_url?: string | null
          cargo?: string | null
          comissao_agendamentos_percentual?: number | null
          comissao_produtos_percentual?: number | null
          cpf?: string | null
          data_nascimento?: string | null
          criado_em?: string
          email?: string
          id?: string
          nome_completo?: string
          observacoes_internas?: string | null
          telefone?: string | null
          tipo?: string
          ultimo_login?: string | null
        }
        Relationships: []
      }
      planos_assinatura: {
        Row: {
          ativo: boolean
          atualizado_em: string
          criado_em: string
          descricao: string | null
          id: string
          max_admins: number | null
          max_clientes_ativos: number | null
          max_profissionais: number | null
          nome: string
          ordem: number
          preco_mensal: number
          preco_original: number | null
          recursos: Json | null
          recursos_codigos: string[]
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          max_admins?: number | null
          max_clientes_ativos?: number | null
          max_profissionais?: number | null
          nome: string
          ordem?: number
          preco_mensal?: number
          preco_original?: number | null
          recursos?: Json | null
          recursos_codigos?: string[]
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          criado_em?: string
          descricao?: string | null
          id?: string
          max_admins?: number | null
          max_clientes_ativos?: number | null
          max_profissionais?: number | null
          nome?: string
          ordem?: number
          preco_mensal?: number
          preco_original?: number | null
          recursos?: Json | null
          recursos_codigos?: string[]
        }
        Relationships: []
      }
      planos_precos_ciclo: {
        Row: {
          ativo: boolean
          ciclo: string
          id: string
          plano_id: string
          preco_mensal: number
          preco_mensal_original: number | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          ciclo: string
          id?: string
          plano_id: string
          preco_mensal: number
          preco_mensal_original?: number | null
        }
        Update: {
          ativo?: boolean
          ciclo?: string
          id?: string
          plano_id?: string
          preco_mensal?: number
          preco_mensal_original?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "planos_precos_ciclo_plano_id_fkey"
            columns: ["plano_id"]
            isOneToOne: false
            referencedRelation: "planos_assinatura"
            referencedColumns: ["id"]
          },
        ]
      }
      produtos: {
        Row: {
          ativo: boolean
          categoria: string | null
          clinica_id: string
          codigo_barras: string | null
          comissao_percentual: number | null
          criado_em: string
          data_fim_promocao: string | null
          data_inicio_promocao: string | null
          data_vencimento: string | null
          descricao: string | null
          estoque_atual: number | null
          estoque_minimo: number | null
          id: string
          imagem_url: string | null
          nome: string
          preco_custo: number | null
          preco_promocional: number | null
          preco_venda: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          categoria?: string | null
          clinica_id: string
          codigo_barras?: string | null
          comissao_percentual?: number | null
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          estoque_atual?: number | null
          estoque_minimo?: number | null
          id?: string
          imagem_url?: string | null
          nome: string
          preco_custo?: number | null
          preco_promocional?: number | null
          preco_venda: number
        }
        Update: {
          ativo?: boolean
          categoria?: string | null
          clinica_id?: string
          codigo_barras?: string | null
          comissao_percentual?: number | null
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          data_vencimento?: string | null
          descricao?: string | null
          estoque_atual?: number | null
          estoque_minimo?: number | null
          id?: string
          imagem_url?: string | null
          nome?: string
          preco_custo?: number | null
          preco_promocional?: number | null
          preco_venda?: number
        }
        Relationships: [
          {
            foreignKeyName: "produtos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      profissional_clinicas: {
        Row: {
          atende: boolean
          ativo: boolean
          clinica_id: string
          comissao_agendamentos_percentual: number
          comissao_produtos_percentual: number
          criado_em: string
          id: string
          observacoes_internas: string | null
          papel: string
          permissoes: NonNullable<Json>
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          atende?: boolean
          ativo?: boolean
          clinica_id: string
          comissao_agendamentos_percentual?: number
          comissao_produtos_percentual?: number
          criado_em?: string
          id?: string
          observacoes_internas?: string | null
          papel: string
          permissoes?: NonNullable<Json>
          profissional_id: string
        }
        Update: {
          atende?: boolean
          ativo?: boolean
          clinica_id?: string
          comissao_agendamentos_percentual?: number
          comissao_produtos_percentual?: number
          criado_em?: string
          id?: string
          observacoes_internas?: string | null
          papel?: string
          permissoes?: NonNullable<Json>
          profissional_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profissional_clinicas_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profissional_clinicas_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      profissional_pacotes: {
        Row: {
          pacote_id: string
          profissional_id: string
        }
        ComputedFields: never
        Insert: {
          pacote_id: string
          profissional_id: string
        }
        Update: {
          pacote_id?: string
          profissional_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profissional_pacotes_pacote_id_fkey"
            columns: ["pacote_id"]
            isOneToOne: false
            referencedRelation: "pacotes_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profissional_pacotes_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      profissional_servicos: {
        Row: {
          profissional_id: string
          servico_id: string
        }
        ComputedFields: never
        Insert: {
          profissional_id: string
          servico_id: string
        }
        Update: {
          profissional_id?: string
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profissional_servicos_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profissional_servicos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      promocoes: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          criado_em: string
          id: string
          imagem_url: string
          ordem: number
          pacote_id: string | null
          servico_id: string | null
          subtitulo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          criado_em?: string
          id?: string
          imagem_url: string
          ordem?: number
          pacote_id?: string | null
          servico_id?: string | null
          subtitulo: string
          titulo: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          criado_em?: string
          id?: string
          imagem_url?: string
          ordem?: number
          pacote_id?: string | null
          servico_id?: string | null
          subtitulo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "promocoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promocoes_pacote_id_fkey"
            columns: ["pacote_id"]
            isOneToOne: false
            referencedRelation: "pacotes_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promocoes_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string | null
          criado_em: string
          endpoint: string | null
          id: string
          p256dh: string | null
          plataforma: string
          token: string | null
          ultimo_uso: string | null
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth?: string | null
          criado_em?: string
          endpoint?: string | null
          id?: string
          p256dh?: string | null
          plataforma?: string
          token?: string | null
          ultimo_uso?: string | null
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string | null
          criado_em?: string
          endpoint?: string | null
          id?: string
          p256dh?: string | null
          plataforma?: string
          token?: string | null
          ultimo_uso?: string | null
          user_agent?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      aniversarios_config: {
        Row: {
          atualizado_em: string
          clinica_id: string
          presente_ativo: boolean
          presente_dias: number
          presente_tipo: string
          presente_valor: number
          texto_presente: string
          texto_sem_presente: string
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          clinica_id: string
          presente_ativo?: boolean
          presente_dias?: number
          presente_tipo?: string
          presente_valor?: number
          texto_presente?: string
          texto_sem_presente?: string
        }
        Update: {
          atualizado_em?: string
          clinica_id?: string
          presente_ativo?: boolean
          presente_dias?: number
          presente_tipo?: string
          presente_valor?: number
          texto_presente?: string
          texto_sem_presente?: string
        }
        Relationships: []
      }
      aniversarios_envios: {
        Row: {
          aniversario: string
          ano: number
          canal: string
          clinica_id: string
          cliente_id: string
          criado_em: string
          criado_por: string | null
          cupom_id: string | null
          email: boolean
          id: string
        }
        ComputedFields: never
        Insert: {
          aniversario: string
          ano: number
          canal: string
          clinica_id: string
          cliente_id: string
          criado_em?: string
          criado_por?: string | null
          cupom_id?: string | null
          email?: boolean
          id?: string
        }
        Update: {
          aniversario?: string
          ano?: number
          canal?: string
          clinica_id?: string
          cliente_id?: string
          criado_em?: string
          criado_por?: string | null
          cupom_id?: string | null
          email?: boolean
          id?: string
        }
        Relationships: []
      }
      orientacoes_modelo: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          compartilhado: boolean
          criado_em: string
          criado_por: string | null
          id: string
          produtos: Json
          texto: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          compartilhado?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: string
          produtos?: Json
          texto: string
          titulo: string
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          compartilhado?: boolean
          criado_em?: string
          criado_por?: string | null
          id?: string
          produtos?: Json
          texto?: string
          titulo?: string
        }
        Relationships: []
      }
      orientacoes_modelo_servicos: {
        Row: {
          clinica_id: string
          modelo_id: string
          servico_id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          modelo_id: string
          servico_id: string
        }
        Update: {
          clinica_id?: string
          modelo_id?: string
          servico_id?: string
        }
        Relationships: []
      }
      orientacoes_enviadas: {
        Row: {
          agendamento_id: string | null
          clinica_id: string
          clinica_nome: string
          cliente_id: string
          criado_em: string
          data_atendimento: string | null
          email: boolean
          enviado_por: string | null
          id: string
          lida_em: string | null
          modelo_id: string | null
          origem: string
          produtos: Json
          profissional_id: string | null
          profissional_nome: string | null
          servico_nome: string | null
          texto: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          clinica_id: string
          clinica_nome: string
          cliente_id: string
          criado_em?: string
          data_atendimento?: string | null
          email?: boolean
          enviado_por?: string | null
          id?: string
          lida_em?: string | null
          modelo_id?: string | null
          origem: string
          produtos?: Json
          profissional_id?: string | null
          profissional_nome?: string | null
          servico_nome?: string | null
          texto: string
          titulo: string
        }
        Update: {
          agendamento_id?: string | null
          clinica_id?: string
          clinica_nome?: string
          cliente_id?: string
          criado_em?: string
          data_atendimento?: string | null
          email?: boolean
          enviado_por?: string | null
          id?: string
          lida_em?: string | null
          modelo_id?: string | null
          origem?: string
          produtos?: Json
          profissional_id?: string | null
          profissional_nome?: string | null
          servico_nome?: string | null
          texto?: string
          titulo?: string
        }
        Relationships: []
      }
      retornos_config: {
        Row: {
          antecedencia_dias: number
          ativo: boolean
          atualizado_em: string
          canal_app: boolean
          canal_email: boolean
          clinica_id: string
          texto_retorno: string
          texto_sumida: string
        }
        ComputedFields: never
        Insert: {
          antecedencia_dias?: number
          ativo?: boolean
          atualizado_em?: string
          canal_app?: boolean
          canal_email?: boolean
          clinica_id: string
          texto_retorno?: string
          texto_sumida?: string
        }
        Update: {
          antecedencia_dias?: number
          ativo?: boolean
          atualizado_em?: string
          canal_app?: boolean
          canal_email?: boolean
          clinica_id?: string
          texto_retorno?: string
          texto_sumida?: string
        }
        Relationships: []
      }
      retornos_contatos: {
        Row: {
          agendamento_id: string
          canal: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          criado_por: string | null
          email: boolean
          id: string
          servico_id: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          canal: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          email?: boolean
          id?: string
          servico_id?: string | null
          tipo: string
        }
        Update: {
          agendamento_id?: string
          canal?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          email?: boolean
          id?: string
          servico_id?: string | null
          tipo?: string
        }
        Relationships: []
      }
      retornos_dispensados: {
        Row: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          criado_em: string
          criado_por: string | null
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          cliente_id: string
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          tipo: string
        }
        Update: {
          agendamento_id?: string
          cliente_id?: string
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          tipo?: string
        }
        Relationships: []
      }
      servicos: {
        Row: {
          admin_promocao_id: string | null
          ativo: boolean | null
          categoria_id: string | null
          clinica_id: string
          criado_em: string
          data_fim_promocao: string | null
          data_inicio_promocao: string | null
          descricao: string | null
          duracao_minutos: number | null
          id: string
          imagem_url: string | null
          nome: string
          preco: number
          preco_promocional: number | null
          retorno_dias: number | null
        }
        ComputedFields: never
        Insert: {
          admin_promocao_id?: string | null
          ativo?: boolean | null
          categoria_id?: string | null
          clinica_id: string
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          descricao?: string | null
          duracao_minutos?: number | null
          id?: string
          imagem_url?: string | null
          nome: string
          preco: number
          preco_promocional?: number | null
          retorno_dias?: number | null
        }
        Update: {
          admin_promocao_id?: string | null
          ativo?: boolean | null
          categoria_id?: string | null
          clinica_id?: string
          criado_em?: string
          data_fim_promocao?: string | null
          data_inicio_promocao?: string | null
          descricao?: string | null
          duracao_minutos?: number | null
          id?: string
          imagem_url?: string | null
          nome?: string
          preco?: number
          preco_promocional?: number | null
          retorno_dias?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "servicos_admin_promocao_id_fkey"
            columns: ["admin_promocao_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servicos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
      termos_assinados: {
        Row: {
          agendamento_id: string | null
          assinado_em: string
          assinante_nome: string
          assinatura_imagem: string
          cliente_id: string
          clinica_id: string
          conteudo_snapshot: string
          criado_em: string
          invalidado_em: string | null
          invalidado_por: string | null
          id: string
          modelo_id: string | null
          motivo_invalidacao: string | null
          profissional_id: string | null
          titulo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          assinado_em?: string
          assinante_nome: string
          assinatura_imagem: string
          cliente_id: string
          clinica_id: string
          conteudo_snapshot: string
          criado_em?: string
          invalidado_em?: string | null
          invalidado_por?: string | null
          id?: string
          modelo_id?: string | null
          motivo_invalidacao?: string | null
          profissional_id?: string | null
          titulo: string
        }
        Update: {
          agendamento_id?: string | null
          assinado_em?: string
          assinante_nome?: string
          assinatura_imagem?: string
          cliente_id?: string
          clinica_id?: string
          conteudo_snapshot?: string
          criado_em?: string
          invalidado_em?: string | null
          invalidado_por?: string | null
          id?: string
          modelo_id?: string | null
          motivo_invalidacao?: string | null
          profissional_id?: string | null
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "termos_assinados_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_assinados_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_assinados_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_assinados_modelo_id_fkey"
            columns: ["modelo_id"]
            isOneToOne: false
            referencedRelation: "termos_modelo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_assinados_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      termos_modelo: {
        Row: {
          ativo: boolean
          atualizado_em: string
          clinica_id: string
          compartilhado: boolean
          conteudo: string
          criado_em: string
          criado_por: string | null
          descricao: string | null
          id: string
          nome: string
          ordem: number
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id: string
          compartilhado?: boolean
          conteudo?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome: string
          ordem?: number
        }
        Update: {
          ativo?: boolean
          atualizado_em?: string
          clinica_id?: string
          compartilhado?: boolean
          conteudo?: string
          criado_em?: string
          criado_por?: string | null
          descricao?: string | null
          id?: string
          nome?: string
          ordem?: number
        }
        Relationships: [
          {
            foreignKeyName: "termos_modelo_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "termos_modelo_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      vendas_produtos: {
        Row: {
          valor_pago_antes: number
          caixa_id: string
          cliente_id: string | null
          clinica_id: string
          comissao_aplicada: number | null
          criado_em: string
          forma_pagamento: string | null
          id: string
          parcelas: number
          produto_id: string
          profissional_id: string | null
          quantidade: number
          usuario_id: string | null
          valor_comissao_bruta: number | null
          valor_comissao_liquida: number | null
          valor_total: number
          valor_unitario: number
        }
        ComputedFields: never
        Insert: {
          valor_pago_antes?: number
          caixa_id: string
          cliente_id?: string | null
          clinica_id: string
          comissao_aplicada?: number | null
          criado_em?: string
          forma_pagamento?: string | null
          id?: string
          parcelas?: number
          produto_id: string
          profissional_id?: string | null
          quantidade?: number
          usuario_id?: string | null
          valor_comissao_bruta?: number | null
          valor_comissao_liquida?: number | null
          valor_total: number
          valor_unitario: number
        }
        Update: {
          valor_pago_antes?: number
          caixa_id?: string
          cliente_id?: string | null
          clinica_id?: string
          comissao_aplicada?: number | null
          criado_em?: string
          forma_pagamento?: string | null
          id?: string
          parcelas?: number
          produto_id?: string
          profissional_id?: string | null
          quantidade?: number
          usuario_id?: string | null
          valor_comissao_bruta?: number | null
          valor_comissao_liquida?: number | null
          valor_total?: number
          valor_unitario?: number
        }
        Relationships: [
          {
            foreignKeyName: "vendas_produtos_caixa_id_fkey"
            columns: ["caixa_id"]
            isOneToOne: false
            referencedRelation: "caixas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_produtos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_produtos_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_produtos_produto_id_fkey"
            columns: ["produto_id"]
            isOneToOne: false
            referencedRelation: "produtos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_produtos_profissional_id_fkey"
            columns: ["profissional_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vendas_produtos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      insumo_consumos: {
        Row: {
          agendamento_id: string
          assinatura: Json
          atualizado_em: string
          clinica_id: string
          custo: number
        }
        ComputedFields: never
        Insert: {
          agendamento_id: string
          assinatura?: Json
          atualizado_em?: string
          clinica_id: string
          custo?: number
        }
        Update: {
          agendamento_id?: string
          assinatura?: Json
          atualizado_em?: string
          clinica_id?: string
          custo?: number
        }
        Relationships: [
          {
            foreignKeyName: "insumo_consumos_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
        ]
      }
      insumo_lotes: {
        Row: {
          clinica_id: string
          criado_em: string
          criado_por: string | null
          custo_unitario: number
          fornecedor: string | null
          id: string
          insumo_id: string
          lote: string | null
          quantidade_inicial: number
          saldo: number
          sem_lote: boolean
          validade: string | null
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number
          fornecedor?: string | null
          id?: string
          insumo_id: string
          lote?: string | null
          quantidade_inicial?: number
          saldo?: number
          sem_lote?: boolean
          validade?: string | null
        }
        Update: {
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number
          fornecedor?: string | null
          id?: string
          insumo_id?: string
          lote?: string | null
          quantidade_inicial?: number
          saldo?: number
          sem_lote?: boolean
          validade?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "insumo_lotes_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_lotes_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
        ]
      }
      insumo_movimentos: {
        Row: {
          agendamento_id: string | null
          clinica_id: string
          criado_em: string
          criado_por: string | null
          custo_unitario: number
          id: string
          insumo_id: string
          lote_id: string
          motivo: string | null
          observacao: string | null
          quantidade: number
          tipo: string
        }
        ComputedFields: never
        Insert: {
          agendamento_id?: string | null
          clinica_id: string
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number
          id?: string
          insumo_id: string
          lote_id: string
          motivo?: string | null
          observacao?: string | null
          quantidade: number
          tipo: string
        }
        Update: {
          agendamento_id?: string | null
          clinica_id?: string
          criado_em?: string
          criado_por?: string | null
          custo_unitario?: number
          id?: string
          insumo_id?: string
          lote_id?: string
          motivo?: string | null
          observacao?: string | null
          quantidade?: number
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "insumo_movimentos_agendamento_id_fkey"
            columns: ["agendamento_id"]
            isOneToOne: false
            referencedRelation: "agendamentos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_movimentos_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_movimentos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "insumo_movimentos_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "insumo_lotes"
            referencedColumns: ["id"]
          },
        ]
      }
      insumos: {
        Row: {
          ativo: boolean
          clinica_id: string
          conteudo_embalagem: number
          criado_em: string
          custo_ultimo: number | null
          embalagem: string | null
          estoque_minimo: number
          id: string
          nome: string
          unidade: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          clinica_id: string
          conteudo_embalagem?: number
          criado_em?: string
          custo_ultimo?: number | null
          embalagem?: string | null
          estoque_minimo?: number
          id?: string
          nome: string
          unidade: string
        }
        Update: {
          ativo?: boolean
          clinica_id?: string
          conteudo_embalagem?: number
          criado_em?: string
          custo_ultimo?: number | null
          embalagem?: string | null
          estoque_minimo?: number
          id?: string
          nome?: string
          unidade?: string
        }
        Relationships: [
        ]
      }
      servico_insumos: {
        Row: {
          clinica_id: string
          insumo_id: string
          quantidade: number
          servico_id: string
        }
        ComputedFields: never
        Insert: {
          clinica_id: string
          insumo_id: string
          quantidade: number
          servico_id: string
        }
        Update: {
          clinica_id?: string
          insumo_id?: string
          quantidade?: number
          servico_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "servico_insumos_insumo_id_fkey"
            columns: ["insumo_id"]
            isOneToOne: false
            referencedRelation: "insumos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "servico_insumos_servico_id_fkey"
            columns: ["servico_id"]
            isOneToOne: false
            referencedRelation: "servicos"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_fidelidade_saldos: {
        Row: {
          cliente_id: string | null
          clinica_id: string | null
          saldo: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "fidelidade_transacoes_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "perfis"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fidelidade_transacoes_clinica_id_fkey"
            columns: ["clinica_id"]
            isOneToOne: false
            referencedRelation: "clinicas"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      plano_da_clinica: {
        Args: { p_clinica: string }
        Returns: { nome: string; recursos_codigos: string[] }[]
      }
      clinica_primeiros_passos: { Args: { p_clinica: string }; Returns: Json }
      painel_resumo: {
        Args: { p_clinica: string; p_fim: string; p_inicio: string }
        Returns: Json
      }
      reabrir_caixa: {
        Args: { p_caixa: string; p_motivo: string }
        Returns: undefined
      }
      receber_atendimento: {
        Args: {
          p_agendamento: string
          p_caixa: string
          p_concluir?: boolean
          p_cupom?: string
          p_pagamento: Json
          p_recompensa?: string
        }
        Returns: number
      }
      receber_pacote: {
        Args: {
          p_agendamento?: string
          p_caixa: string
          p_concluir?: boolean
          p_contrato: string
          p_pagamento: Json
          p_recompensa?: string
        }
        Returns: number
      }
      registrar_reembolso_pacote: { Args: { p_contrato: string }; Returns: number }
      relatorio_clientes: {
        Args: {
          p_clinica: string
          p_fim: string
          p_fuso?: string
          p_inicio: string
        }
        Returns: Json
      }
      relatorio_financeiro_clinica: {
        Args: {
          p_clinica: string
          p_fim: string
          p_fuso?: string
          p_inicio: string
        }
        Returns: Json
      }
      relatorio_financeiro_profissional: {
        Args: {
          p_clinica: string
          p_fim: string
          p_fuso?: string
          p_inicio: string
          p_profissional: string
        }
        Returns: Json
      }
      relatorio_linhas_comissao: {
        Args: {
          p_clinica: string
          p_fim: string
          p_fuso?: string
          p_inicio: string
          p_origem: string
        }
        Returns: Json
      }
      relatorio_operacional: {
        Args: {
          p_clinica: string
          p_fim: string
          p_fuso?: string
          p_inicio: string
          p_profissional?: string | null
        }
        Returns: Json
      }
      relatorio_vendas_produtos: {
        Args: {
          p_clinica: string
          p_fim: string
          p_inicio: string
          p_profissional?: string | null
        }
        Returns: Json
      }
      relatorio_vendas_servicos: {
        Args: {
          p_clinica: string
          p_fim: string
          p_inicio: string
          p_profissional?: string | null
        }
        Returns: Json
      }
      salvar_politica_faltas: {
        Args: {
          p_bloqueio_ativo: boolean
          p_bloqueio_faltas: number
          p_clinica: string
          p_sinal_ativo: boolean
          p_sinal_faltas: number
          p_taxa_ativa: boolean
          p_taxa_na_falta: boolean
          p_taxa_tipo: string
          p_taxa_valor: number
        }
        Returns: undefined
      }
      confirmar_presenca: {
        Args: { p_agendamento: string }
        Returns: Json
      }
      confirmar_presenca_clinica: {
        Args: { p_agendamento: string }
        Returns: Json
      }
      sem_confirmacao: {
        Args: { p_clinica: string }
        Returns: {
          agendamento_id: string
          aviso_em: string
          cliente_id: string
          cliente_nome: string | null
          cliente_telefone: string | null
          data_hora: string
          lembrete_em: string | null
          profissional_id: string
          profissional_nome: string | null
          servico_id: string
          servico_nome: string | null
          status: string
        }[]
      }
      liberar_horario: {
        Args: { p_agendamento: string }
        Returns: Json
      }
      lista_espera_para_horario: {
        Args: { p_agendamento: string }
        Returns: {
          cliente_id: string
          cliente_nome: string | null
          cliente_telefone: string | null
          criado_em: string
          espera_id: string
          mesma_profissional: boolean
          mesmo_servico: boolean
          preferencia: string | null
          profissional_nome: string | null
          servico_nome: string | null
        }[]
      }
      minha_situacao_faltas: {
        Args: { p_clinica: string }
        Returns: Json
      }
      faltas_da_cliente: {
        Args: { p_clinica: string; p_cliente: string }
        Returns: Json
      }
      faltas_por_cliente: {
        Args: { p_clientes: string[]; p_clinica: string }
        Returns: { cliente_id: string; faltas: number }[]
      }
      desconsiderar_falta: {
        Args: { p_motivo: string; p_ocorrencia: string }
        Returns: undefined
      }
      liberar_cliente_faltas: {
        Args: { p_clinica: string; p_cliente: string }
        Returns: undefined
      }
      dispensar_taxa_falta: {
        Args: { p_motivo: string; p_ocorrencia: string }
        Returns: undefined
      }
      receber_taxa_falta: {
        Args: { p_forma: string; p_ocorrencia: string }
        Returns: string
      }
      taxa_no_link: {
        Args: { p_cobranca: string; p_ocorrencia: string }
        Returns: undefined
      }
      previa_cancelamento: {
        Args: { p_agendamento: string }
        Returns: Json
      }
      previa_cancelamento_token: {
        Args: { p_token: string }
        Returns: Json
      }
      cliente_cancelar_com_taxa: {
        Args: { p_agendamento: string; p_motivo?: string }
        Returns: Json
      }
      ajustar_estoque_insumo: {
        Args: { p_lote: string; p_motivo: string; p_observacao?: string; p_quantidade: number }
        Returns: undefined
      }
      excluir_entrada_insumo: { Args: { p_lote: string }; Returns: undefined }
      excluir_insumo: { Args: { p_id: string }; Returns: undefined }
      insumos_da_clinica: {
        Args: { p_clinica: string }
        Returns: {
          ativo: boolean
          baixo: boolean
          conteudo_embalagem: number
          custo_atual: number
          embalagem: string | null
          estoque_minimo: number
          id: string
          lotes_vencendo: number
          lotes_vencidos: number
          nome: string
          proxima_validade: string | null
          saldo: number
          unidade: string
        }[]
      }
      margem_procedimentos: {
        Args: { p_ate: string; p_clinica: string; p_de: string }
        Returns: {
          atendimentos: number
          comissao: number
          custo_insumos: number
          receita: number
          recebido: number
          servico_id: string
          servico_nome: string
        }[]
      }
      registrar_entrada_insumo: {
        Args: {
          p_embalagens: number
          p_fornecedor?: string
          p_insumo: string
          p_lancar_financeiro?: boolean
          p_lote?: string
          p_validade?: string
          p_valor_total: number
          p_vencimento?: string
        }
        Returns: string
      }
      salvar_insumo: {
        Args: {
          p_ativo?: boolean
          p_clinica: string
          p_conteudo?: number
          p_embalagem?: string
          p_id: string | null
          p_minimo?: number
          p_nome: string
          p_unidade: string
        }
        Returns: string
      }
      salvar_receita_servico: { Args: { p_itens: Json; p_servico: string }; Returns: undefined }
      aniversariantes: {
        Args: { p_ate: string; p_clinica: string; p_de: string }
        Returns: {
          app_em: string | null
          aniversario: string
          avatar_url: string | null
          cliente_id: string
          cupom_codigo: string | null
          data_nascimento: string
          idade: number
          nome: string
          recebe_app: boolean
          telefone: string | null
          tem_email: boolean
          ultima_visita: string | null
          whatsapp_em: string | null
        }[]
      }
      aniversariantes_sem_data: {
        Args: { p_clinica: string }
        Returns: number
      }
      avaliacoes_para_retornar: {
        Args: { p_clinica: string }
        Returns: {
          agendamento_id: string
          avaliacao_id: string
          cliente_id: string
          cliente_nome: string | null
          cliente_telefone: string | null
          comentario: string | null
          criado_em: string
          data_atendimento: string | null
          nota: number
          profissional_nome: string | null
          servico_nome: string | null
        }[]
      }
      resolver_avaliacao: {
        Args: { p_avaliacao: string; p_observacao: string }
        Returns: undefined
      }
      satisfacao_resumo: {
        Args: { p_ate: string; p_clinica: string; p_de: string; p_profissional?: string }
        Returns: {
          indice: number | null
          media: number | null
          nota1: number
          nota2: number
          nota3: number
          nota4: number
          nota5: number
          profissional_id: string
          profissional_nome: string | null
          total: number
        }[]
      }
      enviar_parabens: {
        Args: { p_canal: string; p_clinica: string; p_cliente: string }
        Returns: Json
      }
      salvar_orientacao_modelo: {
        Args: {
          p_ativo?: boolean
          p_clinica: string
          p_compartilhado?: boolean
          p_id: string | null
          p_produtos: Json
          p_servicos: string[]
          p_texto: string
          p_titulo: string
        }
        Returns: string
      }
      excluir_orientacao_modelo: { Args: { p_id: string }; Returns: undefined }
      enviar_orientacoes: {
        Args: {
          p_agendamento: string
          p_modelo: string | null
          p_produtos: Json
          p_texto: string
          p_titulo: string
        }
        Returns: string
      }
      marcar_orientacao_lida: { Args: { p_id: string }; Returns: undefined }
      preencher_nascimento_cliente: {
        Args: { p_cliente: string; p_clinica: string; p_data: string }
        Returns: undefined
      }
      listar_retornos: {
        Args: { p_clinica: string; p_mes: string }
        Returns: {
          agendado_em: string | null
          agendado_id: string | null
          agendamento_id: string
          aviso_em: string
          cliente_id: string
          cliente_nome: string
          cliente_telefone: string | null
          cliente_tem_email: boolean
          data_retorno: string
          feito_em: string
          recebe_retorno: boolean
          retorno_dias: number
          servico_id: string
          servico_nome: string
          situacao: string
          ultimo_contato_canal: string | null
          ultimo_contato_em: string | null
        }[]
      }
      listar_clientes_sumidas: {
        Args: { p_clinica: string; p_dias?: number }
        Returns: {
          cliente_id: string
          cliente_nome: string
          cliente_telefone: string | null
          cliente_tem_email: boolean
          recebe_retorno: boolean
          total_gasto: number
          ultima_visita: string
          ultimo_agendamento_id: string
          ultimo_contato_canal: string | null
          ultimo_contato_em: string | null
          ultimo_servico: string | null
          visitas: number
        }[]
      }
      dispensar_retorno: {
        Args: { p_agendamento: string; p_clinica: string; p_desfazer?: boolean; p_tipo: string }
        Returns: undefined
      }
      contatar_cliente_retorno: {
        Args: { p_agendamento: string; p_canal: string; p_clinica: string; p_tipo: string }
        Returns: string
      }
      definir_recebe_retorno: {
        Args: { p_cliente: string; p_clinica: string; p_recebe: boolean }
        Returns: undefined
      }
      retornos_da_cliente: {
        Args: { p_cliente: string; p_clinica: string }
        Returns: {
          agendado_em: string | null
          agendamento_id: string
          data_retorno: string
          feito_em: string
          servico_id: string
          servico_nome: string
          situacao: string
        }[]
      }
      retorno_info_token: {
        Args: { p_token: string }
        Returns: { clinica: string; recebe: boolean }[]
      }
      retorno_definir_por_token: {
        Args: { p_recebe: boolean; p_token: string }
        Returns: boolean
      }
      comissao_a_pagar: {
        Args: { p_clinica: string; p_fim: string; p_inicio: string; p_profissional: string }
        Returns: {
          cliente: string | null
          comissao: number
          data: string
          descricao: string | null
          id: string
          origem: string
          valor_base: number
        }[]
      }
      cancelar_pela_equipe: { Args: { p_agendamento: string; p_devolver?: boolean }; Returns: Json }
      registrar_reembolso_agendamento: { Args: { p_agendamento: string }; Returns: number }
      desfazer_sangria: { Args: { p_conta: string }; Returns: undefined }
      desfazer_fechamento_comissao: { Args: { p_id: string }; Returns: undefined }
      fechar_comissao: {
        Args: {
          p_clinica: string
          p_data: string
          p_fim: string
          p_forma: string
          p_inicio: string
          p_observacao?: string | null
          p_profissional: string
        }
        Returns: string
      }
      itens_fechamento_comissao: {
        Args: { p_id: string }
        Returns: {
          cliente: string | null
          comissao: number
          data: string
          descricao: string | null
          origem: string
          valor_base: number
        }[]
      }
      financeiro_resultado: {
        Args: { p_clinica: string; p_mes: string }
        Returns: { anterior: number; chave: string; mes: number }[]
      }
      financeiro_fluxo: {
        Args: { p_ate: string; p_clinica: string; p_de: string }
        Returns: {
          dia: string
          entradas: number
          entradas_previstas: number
          saidas: number
          saidas_previstas: number
        }[]
      }
      financeiro_a_receber: {
        Args: { p_clinica: string }
        Returns: {
          cliente_id: string | null
          cliente_nome: string | null
          data: string
          descricao: string | null
          id: string
          origem: string
          saldo: number
          situacao: string
          valor_pago: number
          valor_total: number
        }[]
      }
      atualizar_despesa: {
        Args: {
          p_categoria: string
          p_comprovante?: string | null
          p_escopo?: string
          p_forma?: string | null
          p_fornecedor?: string | null
          p_id: string
          p_observacao?: string | null
          p_titulo: string
          p_valor: number
          p_vencimento: string
        }
        Returns: undefined
      }
      criar_despesa: {
        Args: {
          p_categoria: string
          p_clinica: string
          p_comprovante?: string | null
          p_forma?: string | null
          p_fornecedor?: string | null
          p_observacao?: string | null
          p_vezes?: number
          p_titulo: string
          p_valor: number
          p_vencimento: string
        }
        Returns: string
      }
      desfazer_pagamento_despesa: { Args: { p_id: string }; Returns: undefined }
      excluir_despesa: {
        Args: { p_escopo?: string; p_id: string }
        Returns: string[]
      }
      pagar_despesa: {
        Args: {
          p_data: string | null
          p_do_caixa?: boolean
          p_forma: string
          p_id: string
        }
        Returns: undefined
      }
      agendamento_acao_token: {
        Args: { p_acao: string; p_token: string }
        Returns: Json
      }
      agendamento_por_token: { Args: { p_token: string }; Returns: Json }
      atualizar_ultimo_login: {
        Args: { p_user_id: string }
        Returns: undefined
      }
      auditoria_acesso_gravar: {
        Args: {
          p_acao: string
          p_cliente: string
          p_clinica: string
          p_recurso: string
          p_recurso_id: string
        }
        Returns: undefined
      }
      bloqueios_agenda_periodo: {
        Args: { p_ate?: string; p_clinica: string; p_desde: string }
        Returns: {
          clinica_id: string
          criado_em: string
          criado_por: string | null
          data: string
          dia_todo: boolean | null
          hora_fim: string | null
          hora_inicio: string | null
          id: string
          motivo: string | null
          profissional_id: string | null
          usuario_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "bloqueios_agenda"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      buscar_clientes: {
        Args: { p_clinica: string; p_termo?: string }
        Returns: {
          avatar_url: string
          criado_em: string
          email: string
          id: string
          nome_completo: string
          telefone: string
          tipo: string
          vinculado: boolean
        }[]
      }
      cadastrar_cliente_clinica: {
        Args: {
          p_avatar_url?: string
          p_clinica: string
          p_email: string
          p_nome: string
          p_observacoes?: string
          p_password: string
          p_telefone?: string
        }
        Returns: string
      }
      cadastro_clinica_tentativa: {
        Args: { p_email: string; p_ip_hash: string }
        Returns: boolean
      }
      clinicas_vitrine: {
        Args: Record<PropertyKey, never>
        Returns: {
          clinica_id: string
          nota_media: number | null
          servicos: string | null
          total_avaliacoes: number
        }[]
      }
      cliente_cancelar_agendamento: {
        Args: { p_agendamento: string; p_motivo?: string }
        Returns: Json
      }
      cliente_cancelar_pacote: { Args: { p_contrato: string }; Returns: Json }
      admin_cancelar_pacote: { Args: { p_contrato: string }; Returns: Json }
      cliente_reagendar_agendamento: {
        Args: { p_agendamento: string; p_nova_data: string }
        Returns: Json
      }
      config_financeira: {
        Args: { p_clinica: string }
        Returns: {
          desconto_maximo_percentual: number
          taxa_credito: number
          taxa_credito_parcelado: number
          taxa_debito: number
          taxa_pix: number
        }[]
      }
      edicao_da_cliente: { Args: { p_cliente: string; p_clinica: string }; Returns: Json }
      editar_cliente: {
        Args: { p_cliente: string; p_clinica: string; p_email?: string; p_nome: string; p_telefone: string }
        Returns: undefined
      }
      definir_email_cliente: {
        Args: { p_cliente: string; p_clinica: string; p_email: string }
        Returns: undefined
      }
      excluir_meus_dados: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      exportar_meus_dados: { Args: Record<PropertyKey, never>; Returns: Json }
      fidelidade_ajustar: {
        Args: {
          p_cliente: string
          p_clinica: string
          p_motivo?: string
          p_pontos: number
        }
        Returns: undefined
      }
      fidelidade_desfazer_resgate: {
        Args: { p_agendamento: string }
        Returns: boolean
      }
      fidelidade_resgatar: {
        Args: {
          p_agendamento?: string
          p_cliente: string
          p_clinica: string
          p_recompensa: string
        }
        Returns: {
          pontos_custo: number
          produto_id: string
          servico_id: string
          tipo: string
          titulo: string
          valor: number
        }[]
      }
      fn_avaliacao_valida: {
        Args: { p_agendamento: string; p_clinica: string }
        Returns: boolean
      }
      fn_caixa_da_clinica: {
        Args: { p_caixa: string; p_clinica: string }
        Returns: boolean
      }
      fn_checar_prazo_cliente: {
        Args: { p_agendamento: string }
        Returns: {
          acao_token: string
          caixa_id: string | null
          cliente_id: string
          clinica_id: string
          convenio_nome: string | null
          criado_em: string
          data_hora: string
          data_pagamento: string | null
          desconto_aplicado_em: string | null
          desconto_aplicado_por: string | null
          desconto_motivo: string | null
          desconto_tipo: string | null
          desconto_valor: number | null
          forma_pagamento: string | null
          id: string
          observacoes: string | null
          pacote_contratado_id: string | null
          pagamento_tipo: string | null
          pago: boolean | null
          parcelas: number | null
          profissional_id: string
          reembolso_pendente: boolean
          politica_taxa: Json | null
          sinal_exigido_ate: string | null
          presenca_confirmada_em: string | null
          presenca_confirmada_por: string | null
          presenca_aviso_em: string | null
          remarcado_em: string | null
          liberado_em: string | null
          liberado_por: string | null
          motivo_cancelamento: string | null
          servico_id: string
          sessao_numero: number | null
          sessao_pacote_consumida: boolean
          status: string
          valor_comissao: number | null
          valor_original: number | null
          valor_pago: number
          valor_total: number | null
        }
        SetofOptions: {
          from: "*"
          to: "agendamentos"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      fn_checar_registro_cliente: {
        Args: {
          p_agendamento: string
          p_cliente: string
          p_clinica: string
          p_old_agendamento: string
          p_old_profissional: string
          p_op: string
          p_profissional: string
        }
        Returns: undefined
      }
      fn_cliente_da_clinica: {
        Args: { p_cliente?: string; p_clinica: string }
        Returns: boolean
      }
      fn_clinic_has_feature: {
        Args: { p_clinica: string; p_feature: string }
        Returns: boolean
      }
      fn_clinic_plan_limits: {
        Args: { p_clinica: string }
        Returns: {
          max_admins: number
          max_profissionais: number
          recursos: Json
        }[]
      }
      fn_clinica_suspensa: { Args: { p_clinica: string }; Returns: boolean }
      fn_cpf_valido: { Args: { p_cpf: string }; Returns: boolean }
      ficha_fechada: {
        Args: { p_ficha: string }
        Returns: boolean
      }
      pode_ver_prontuario: {
        Args: { p_clinica: string; p_cliente: string }
        Returns: boolean
      }
      fn_contratacao_no_pagamento: {
        Args: { p_troca: string; p_valor: number; p_vencimento: string }
        Returns: Json
      }
      fn_cupom_plataforma_devolver: {
        Args: { p_clinica_id: string; p_cupom_id: string }
        Returns: undefined
      }
      fn_cupom_plataforma_resgatar: {
        Args: {
          p_ciclo: string
          p_clinica_id: string
          p_codigo: string
          p_plano_id: string
        }
        Returns: Json
      }
      fn_email_importado: { Args: { p_email: string }; Returns: boolean }
      fn_equipe_do_meu_atendimento: {
        Args: { p_prof: string }
        Returns: boolean
      }
      fn_fidelidade_notificar: {
        Args: { p_clinica: string; p_pts: number; p_user: string }
        Returns: undefined
      }
      fn_horario_bloqueado: {
        Args: {
          p_clinica: string
          p_data_hora: string
          p_profissional: string
          p_servico: string
        }
        Returns: boolean
      }
      fn_nome_abreviado: { Args: { p_nome: string }; Returns: string }
      fn_norm_token: { Args: { p: string }; Returns: string }
      fn_pagamento_confirmar: {
        Args: { p_transacao: string }
        Returns: boolean
      }
      fn_pagamento_estornar: { Args: { p_transacao: string }; Returns: boolean }
      fn_pasta_upload_permitida: {
        Args: { p_bucket: string; p_nome: string }
        Returns: boolean
      }
      fn_pode_notificar: {
        Args: { p_clinica: string; p_dest: string }
        Returns: boolean
      }
      fn_preco_vigente_servico: { Args: { p_servico: string }; Returns: number }
      fn_processar_assinaturas_vencidas: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      fn_produto_para_venda: {
        Args: { p_produto: string }
        Returns: {
          clinica_id: string
          estoque_atual: number
          preco_venda: number
        }[]
      }
      fn_profissional_atende: {
        Args: { p_clinica: string; p_profissional: string }
        Returns: boolean
      }
      fn_promo_vigente: {
        Args: {
          p_fim: string
          p_inicio: string
          p_preco: number
          p_promo: number
        }
        Returns: number
      }
      fn_requisicao_do_app: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      fn_resgate_ativo_no_agendamento: {
        Args: { p_agendamento: string }
        Returns: string
      }
      fn_telefone_em_uso: {
        Args: { p_perfil: string; p_telefone: string }
        Returns: boolean
      }
      fn_troca_plano_efetivar: {
        Args: { p_ciclo: string; p_clinica: string; p_plano: string }
        Returns: undefined
      }
      fn_troca_plano_no_pagamento: {
        Args: { p_clinica: string; p_payment_id: string; p_vencimento: string }
        Returns: Json
      }
      fn_vincular_a_mim: { Args: { p_clinica: string }; Returns: undefined }
      get_clinic_occupied_slots: {
        Args: { p_clinica: string; p_end_time: string; p_start_time: string }
        Returns: {
          data_hora: string
          duracao_minutos: number
        }[]
      }
      get_clinic_professionals: {
        Args: { p_clinica: string }
        Returns: {
          avatar_url: string
          cargo: string
          id: string
          nome: string
        }[]
      }
      get_clinic_reviews: {
        Args: { p_clinica: string; p_limit?: number }
        Returns: {
          cliente_avatar: string
          cliente_nome: string
          comentario: string
          criado_em: string
          id: string
          nota: number
          profissional_nome: string
          servico_nome: string
          tags: Json
        }[]
      }
      get_pagamento_config_publico: {
        Args: { p_clinica: string }
        Returns: {
          aceita_cartao: boolean
          aceita_pix: boolean
          ambiente: string
          ativo: boolean
          percentual_sinal: number
          permite_sinal: boolean
          provedor: string
        }[]
      }
      get_professional_occupied_slots: {
        Args: {
          p_end_time: string
          p_profissional: string
          p_start_time: string
        }
        Returns: {
          data_hora: string
          duracao_minutos: number
        }[]
      }
      has_permissao: {
        Args: { p_clinica: string; p_perm: string }
        Returns: boolean
      }
      importar_clientes: {
        Args: { p_clinica: string; p_linhas: Json }
        Returns: {
          cliente_id: string
          linha: number
          motivo: string
          resultado: string
        }[]
      }
      invoke_edge_function: {
        Args: { p_body?: Json; p_name: string }
        Returns: number
      }
      is_clinic_admin: { Args: { p_clinica: string }; Returns: boolean }
      is_clinic_member: { Args: { p_clinica: string }; Returns: boolean }
      is_profissional: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_super_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      invalidar_termo_assinado: {
        Args: { p_motivo: string; p_termo: string }
        Returns: undefined
      }
      limite_reserva_cliente: {
        Args: { p_clinica: string }
        Returns: string | null
      }
      limpar_dados_vencidos: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      adicionar_adendo_evolucao: {
        Args: { p_evolucao: string; p_texto: string }
        Returns: string
      }
      buscar_lote: {
        Args: { p_clinica: string; p_lote: string }
        Returns: {
          cliente_id: string
          cliente_nome: string
          data_atendimento: string
          evolucao_id: string
          lote: string
          produto: string
          profissional_nome: string
          quantidade: number
          unidade: string
          validade: string
        }[]
      }
      minhas_evolucoes: {
        Args: { p_clinica?: string }
        Returns: {
          adendos: Json
          agendamento_id: string
          areas: string[]
          clinica_id: string
          clinica_nome: string
          data_atendimento: string
          id: string
          intercorrencias: string
          orientacoes: string
          procedimento: string
          produtos: Json
          profissional_nome: string
          servico_nome: string
        }[]
      }
      cancelar_orcamento: { Args: { p_id: string }; Returns: undefined }
      cancelar_cobranca_avulsa: { Args: { p_id: string }; Returns: undefined }
      cobranca_por_token: { Args: { p_token: string }; Returns: Json }
      criar_cobranca_avulsa: {
        Args: {
          p_aceita_cartao?: boolean
          p_aceita_pix?: boolean
          p_cliente?: string | null
          p_clinica: string
          p_itens?: Json
          p_nome?: string | null
          p_observacoes?: string | null
          p_parcelas_max?: number
          p_profissional?: string | null
          p_telefone?: string | null
          p_validade?: string | null
        }
        Returns: Json
      }
      entregar_produto_cobranca: { Args: { p_item: string }; Returns: string }
      duplicar_orcamento: { Args: { p_id: string }; Returns: string }
      entregar_produto_orcamento: {
        Args: { p_forma: string; p_item: string; p_parcelas?: number }
        Returns: string
      }
      enviar_orcamento: { Args: { p_id: string }; Returns: string }
      meus_orcamentos: {
        Args: Record<PropertyKey, never>
        Returns: {
          clinica_id: string
          clinica_nome: string
          enviado_em: string
          id: string
          respondido_em: string
          status: string
          token: string
          total: number
          validade: string
        }[]
      }
      orcamento_por_token: { Args: { p_token: string }; Returns: Json }
      responder_orcamento: {
        Args: {
          p_aprovar: boolean
          p_motivo?: string
          p_nome?: string
          p_pagamento?: string
          p_token: string
        }
        Returns: string
      }
      salvar_orcamento: {
        Args: {
          p_cliente: string
          p_clinica: string
          p_desconto_tipo?: string
          p_desconto_valor?: number
          p_id: string | null
          p_itens?: Json
          p_nota_interna?: string
          p_observacoes?: string
          p_profissional?: string
          p_sinal_percentual?: number
          p_validade?: string
        }
        Returns: string
      }
      salvar_evolucao: {
        Args: {
          p_agendamento: string
          p_areas?: string[]
          p_intercorrencias?: string
          p_mapa?: Json
          p_orientacoes?: string
          p_parametros?: Json
          p_procedimento?: string
          p_produtos?: Json
        }
        Returns: string
      }
      listar_acessos_prontuario: {
        Args: { p_cliente: string; p_clinica: string; p_limite?: number }
        Returns: {
          acao: string
          criado_em: string
          recurso: string
          recurso_id: string
          usuario_id: string
          usuario_nome: string
        }[]
      }
      listar_clientes_clinica: {
        Args: { p_clinica: string }
        Returns: {
          ativo: boolean
          avatar_url: string
          cargo: string
          criado_em: string
          email: string
          id: string
          nome_completo: string
          proximo_agendamento: string
          telefone: string
          tem_concluido: boolean
          tipo: string
          ultimo_agendamento: string
        }[]
      }
      mfa_ok: { Args: Record<PropertyKey, never>; Returns: boolean }
      meus_pedidos_vinculo: {
        Args: Record<PropertyKey, never>
        Returns: {
          clinica_id: string
          clinica_logo: string
          clinica_nome: string
          criado_em: string
          id: string
        }[]
      }
      minhas_clinicas_promocao: {
        Args: Record<PropertyKey, never>
        Returns: {
          clinica_id: string
          prioridade: number
        }[]
      }
      minhas_compras_produtos: {
        Args: Record<PropertyKey, never>
        Returns: {
          clinica_id: string
          criado_em: string
          forma_pagamento: string
          id: string
          parcelas: number
          produto_id: string
          produto_imagem_url: string
          produto_nome: string
          profissional_id: string
          profissional_nome: string
          quantidade: number
          valor_total: number
          valor_unitario: number
        }[]
      }
      notificar_admins: {
        Args: {
          p_clinica: string
          p_mensagem: string
          p_metadata?: Json
          p_tipo?: string
          p_titulo: string
        }
        Returns: undefined
      }
      pagamento_remover_segredos: {
        Args: { p_clinica: string }
        Returns: undefined
      }
      pagamento_salvar_segredos: {
        Args: {
          p_ambiente: string
          p_chave_api: string
          p_clinica: string
          p_token: string
          p_webhook_id: string
        }
        Returns: undefined
      }
      pagamento_segredos: {
        Args: { p_clinica: string }
        Returns: {
          ambiente: string
          ativo: boolean
          chave_api: string
          provedor: string
          webhook_id: string
          webhook_token: string
        }[]
      }
      perfis_dados_internos: {
        Args: { p_clinica?: string; p_ids: string[] }
        Returns: {
          comissao_agendamentos_percentual: number
          comissao_produtos_percentual: number
          cpf: string
          id: string
          observacoes_internas: string
        }[]
      }
      perfis_publicos: {
        Args: { p_ids: string[] }
        Returns: {
          ativo: boolean
          avatar_url: string
          cargo: string
          criado_em: string
          id: string
          nome_completo: string
          tipo: string
        }[]
      }
      register_clinic_owner: {
        Args: {
          p_clinica_cidade: string
          p_clinica_descricao: string
          p_clinica_nome: string
          p_clinica_slug: string
          p_clinica_uf: string
          p_owner_email: string
          p_owner_nome: string
          p_owner_password: string
          p_owner_telefone: string
          p_plano_id: string
          p_trial_dias?: number
        }
        Returns: Json
      }
      register_user_as_admin: {
        Args: {
          p_ativo?: boolean
          p_avatar_url?: string
          p_cargo?: string
          p_clinica?: string
          p_comissao_agendamentos_percentual?: number
          p_comissao_produtos_percentual?: number
          p_email: string
          p_nome: string
          p_observacoes?: string
          p_papel?: string
          p_password: string
          p_telefone?: string
          p_tipo?: string
        }
        Returns: string
      }
      registrar_acesso_prontuario: {
        Args: { p_ids: string[]; p_recurso: string }
        Returns: undefined
      }
      registrar_atividade: {
        Args: {
          p_clinica: string
          p_descricao: string
          p_metadata?: Json
          p_tipo: string
          p_titulo: string
        }
        Returns: undefined
      }
      registrar_atividade_dashboard: {
        Args: {
          p_clinica: string
          p_descricao: string
          p_metadata?: Json
          p_tipo: string
          p_titulo: string
          p_user_id?: string
        }
        Returns: undefined
      }
      registrar_consentimento: {
        Args: {
          p_contexto?: string
          p_documento: string
          p_email: string
          p_user_agent?: string
          p_versao: string
        }
        Returns: string
      }
      registrar_push: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      registrar_push_nativo: {
        Args: { p_plataforma: string; p_token: string; p_user_agent?: string }
        Returns: undefined
      }
      registrar_visita_clinica: {
        Args: { p_clinica_id: string }
        Returns: undefined
      }
      relatorio_comissao_profissional: {
        Args: {
          p_clinica: string
          p_fim: string
          p_inicio: string
          p_profissional: string
        }
        Returns: Json
      }
      responder_vinculo_clinica: {
        Args: { p_aceitar: boolean; p_pedido: string }
        Returns: undefined
      }
      salvar_observacoes_cliente: {
        Args: { p_cliente: string; p_clinica: string; p_texto: string }
        Returns: undefined
      }
      solicitar_vinculo_cliente: {
        Args: { p_cliente: string; p_clinica: string }
        Returns: string
      }
      super_admin_clientes: { Args: { p_busca?: string }; Returns: Json }
      super_admin_dashboard: { Args: { p_desde?: string }; Returns: Json }
      super_iniciar_teste: {
        Args: { p_clinica: string; p_dias?: number; p_plano: string }
        Returns: string
      }
      super_remover_2fa: { Args: { p_usuario: string }; Returns: number }
      update_clinic_address: {
        Args: {
          p_cidade: string
          p_clinica: string
          p_endereco: string
          p_uf: string
        }
        Returns: undefined
      }
      aplicar_cupom_clinica: {
        Args: { p_agendamento: string; p_codigo: string }
        Returns: Json
      }
      aplicar_cupom_pacote: {
        Args: { p_codigo: string; p_contrato: string }
        Returns: Json
      }
      cupons_clinica_resumo: {
        Args: { p_clinica: string }
        Returns: {
          cupom_id: string
          desconto: number
          faturado: number
          usos: number
        }[]
      }
      excluir_cupom_clinica: { Args: { p_id: string }; Returns: undefined }
      remover_cupom_clinica: {
        Args: { p_agendamento: string }
        Returns: undefined
      }
      salvar_cupom_clinica: {
        Args: {
          p_ativo?: boolean
          p_cliente?: string
          p_clinica: string
          p_codigo?: string
          p_descricao?: string
          p_fim?: string
          p_id?: string
          p_inicio?: string
          p_max_por_cliente?: number
          p_max_usos?: number
          p_pacotes?: string[]
          p_primeira_visita?: boolean
          p_servicos?: string[]
          p_tipo?: string
          p_vale_avulso?: boolean
          p_vale_pacote?: boolean
          p_valor?: number
        }
        Returns: string
      }
      previa_cupom_clinica: {
        Args: {
          p_clinica: string
          p_codigo: string
          p_pacote?: string
          p_servico?: string
        }
        Returns: Json
      }
      validar_cupom_clinica: {
        Args: { p_agendamento: string; p_codigo: string }
        Returns: Json
      }
      validar_cupom: {
        Args: { p_ciclo?: string; p_codigo: string; p_plano_id?: string }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
