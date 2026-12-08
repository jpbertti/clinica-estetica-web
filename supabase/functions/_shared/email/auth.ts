// ============================================================================
// E-mails do login (Supabase Auth), no mesmo layout dos transacionais.
// ----------------------------------------------------------------------------
// O Supabase Auth é quem envia (pelo SMTP do Resend). Aqui só se monta o HTML,
// com as variáveis dele ({{ .ConfirmationURL }}, {{ .Email }}, ...). Os
// arquivos em supabase/templates/ são gerados daqui:
//   node scripts/email/gerar-modelos-auth.mts
// e um teste (src/edge/sendEmail.test.ts) falha se ficarem diferentes.
//
// O app usa três: confirmação do cadastro (signUp), redefinir senha
// (resetPasswordForEmail) e troca de e-mail (updateUser).
// ============================================================================
import { montarHtml, type Conteudo } from './layout.ts';

export interface ModeloAuth {
  /** Chave em [auth.email.template.<tipo>] do config.toml. */
  tipo: 'confirmation' | 'recovery' | 'email_change';
  /** Nome do arquivo em supabase/templates/. */
  arquivo: string;
  assunto: string;
  html: string;
}

const RODAPE = 'Você recebeu este e-mail porque este endereço foi usado numa conta do Lembrê.';

const CONTEUDOS: Array<Omit<ModeloAuth, 'html'> & { conteudo: Omit<Conteudo, 'assunto' | 'rodape'> }> = [
  {
    tipo: 'confirmation',
    arquivo: 'confirmacao.html',
    assunto: 'Confirme o seu e-mail no Lembrê',
    conteudo: {
      resumo: 'Falta só confirmar o seu e-mail para ativar a conta.',
      titulo: 'Confirme o seu e-mail',
      paragrafos: ['Olá! Para ativar a sua conta no Lembrê, confirme que este e-mail é seu.'],
      botao: { texto: 'Confirmar e-mail', link: '{{ .ConfirmationURL }}' },
      observacoes: ['Se não foi você quem criou a conta, ignore este e-mail.'],
    },
  },
  {
    tipo: 'recovery',
    arquivo: 'recuperacao.html',
    assunto: 'Redefinir a sua senha do Lembrê',
    conteudo: {
      resumo: 'Use o botão para criar uma nova senha.',
      titulo: 'Redefinir senha',
      paragrafos: ['Olá! Recebemos um pedido para redefinir a senha da conta {{ .Email }} no Lembrê.'],
      botao: { texto: 'Criar nova senha', link: '{{ .ConfirmationURL }}' },
      observacoes: ['Se não foi você, ignore este e-mail: a senha atual continua valendo.'],
    },
  },
  {
    tipo: 'email_change',
    arquivo: 'troca_email.html',
    assunto: 'Confirme o seu novo e-mail no Lembrê',
    conteudo: {
      resumo: 'Confirme a troca do e-mail da sua conta.',
      titulo: 'Confirme o novo e-mail',
      paragrafos: ['Olá! Recebemos um pedido para trocar o e-mail da sua conta no Lembrê.'],
      detalhes: [
        ['E-mail atual', '{{ .Email }}'],
        ['Novo e-mail', '{{ .NewEmail }}'],
      ],
      botao: { texto: 'Confirmar troca', link: '{{ .ConfirmationURL }}' },
      observacoes: ['Se não foi você, ignore este e-mail e troque a sua senha.'],
    },
  },
];

export function modelosAuth(): ModeloAuth[] {
  return CONTEUDOS.map(({ conteudo, ...m }) => ({
    ...m,
    html: montarHtml({ ...conteudo, assunto: m.assunto, rodape: RODAPE }) + '\n',
  }));
}
