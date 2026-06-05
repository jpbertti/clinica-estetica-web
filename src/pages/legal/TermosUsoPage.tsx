import { Link } from 'react-router-dom';
import { ChevronLeft, FileText } from 'lucide-react';
import { CONSENT_VERSION } from '@/features/lgpd/consent';

export default function TermosUsoPage() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-divider bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link to="/login" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" /> Voltar
          </Link>
          <span className="ml-auto inline-flex items-center gap-2 text-primary">
            <FileText className="h-5 w-5" />
            <span className="font-display text-lg font-bold">Termos de Uso</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <p className="mb-6 text-sm text-ink-muted">Versão {CONSENT_VERSION}</p>

        <article className="space-y-6 text-[15px] leading-relaxed text-ink">
          <p>
            Estes Termos regem o uso da plataforma de gestão e agendamento de clínicas
            estéticas (“Plataforma”). Ao criar uma conta ou utilizar os serviços, você concorda
            com estes Termos e com a{' '}
            <Link to="/privacidade" className="font-semibold text-primary hover:underline">Política de Privacidade</Link>.
          </p>

          <Section title="1. Conta e cadastro">
            Você é responsável pela veracidade dos dados informados e por manter a
            confidencialidade da sua senha. É necessário ter capacidade legal para contratar.
          </Section>

          <Section title="2. Uso do serviço">
            A Plataforma permite agendar, gerenciar atendimentos, registrar fichas/termos,
            efetuar pagamentos e emitir documentos. Você se compromete a usar o serviço de forma
            lícita e a não prejudicar seu funcionamento ou outros usuários.
          </Section>

          <Section title="3. Pagamentos">
            Pagamentos online são processados pelo gateway escolhido pela clínica; os valores são
            de responsabilidade da clínica. Pagamentos presenciais seguem as regras da clínica.
            Políticas de cancelamento/reembolso são definidas por cada clínica.
          </Section>

          <Section title="4. Conteúdo e privacidade">
            Os dados de saúde/estética e imagens são tratados conforme a Política de Privacidade.
            Fotos antes/depois só são registradas mediante autorização e ficam em armazenamento
            privado.
          </Section>

          <Section title="5. Planos e assinatura (clínicas)">
            Para clínicas, o uso pode envolver período de teste e plano pago. Os detalhes de
            preço e limites são apresentados na contratação.
          </Section>

          <Section title="6. Responsabilidades e limitações">
            A Plataforma é fornecida “no estado em que se encontra”. Empenhamo-nos pela
            disponibilidade e segurança, mas não garantimos operação ininterrupta. A relação de
            atendimento é entre cliente e clínica.
          </Section>

          <Section title="7. Encerramento">
            Você pode encerrar sua conta a qualquer momento. Podemos suspender contas que violem
            estes Termos ou a legislação.
          </Section>

          <Section title="8. Legislação aplicável">
            Aplica-se a legislação brasileira, incluindo a LGPD e o Código de Defesa do
            Consumidor, quando cabível.
          </Section>

          <p className="text-sm text-ink-muted">
            Veja também a{' '}
            <Link to="/privacidade" className="font-semibold text-primary hover:underline">Política de Privacidade</Link>.
          </p>
        </article>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-display text-lg font-bold text-primary">{title}</h2>
      <div className="text-ink">{children}</div>
    </section>
  );
}
