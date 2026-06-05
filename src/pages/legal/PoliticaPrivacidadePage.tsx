import { Link } from 'react-router-dom';
import { ChevronLeft, ShieldCheck } from 'lucide-react';
import { CONSENT_VERSION } from '@/features/lgpd/consent';

export default function PoliticaPrivacidadePage() {
  return (
    <div className="min-h-screen bg-bg">
      <header className="border-b border-divider bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-6">
          <Link to="/login" className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            <ChevronLeft className="h-4 w-4" /> Voltar
          </Link>
          <span className="ml-auto inline-flex items-center gap-2 text-primary">
            <ShieldCheck className="h-5 w-5" />
            <span className="font-display text-lg font-bold">Política de Privacidade</span>
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-8 md:px-6">
        <p className="mb-6 text-sm text-ink-muted">Versão {CONSENT_VERSION}</p>

        <article className="space-y-6 text-[15px] leading-relaxed text-ink">
          <p>
            Esta Política descreve como tratamos os dados pessoais no uso da plataforma de
            gestão e agendamento de clínicas estéticas (“Plataforma”), em conformidade com a
            <strong> Lei nº 13.709/2018 (LGPD)</strong>. Cada clínica é a <strong>controladora</strong>
            dos dados de seus clientes; a Plataforma atua como <strong>operadora</strong>,
            tratando os dados conforme as instruções da clínica.
          </p>

          <Section title="1. Dados que coletamos">
            <ul className="list-disc space-y-1 pl-5">
              <li><strong>Cadastro:</strong> nome, e-mail, telefone/WhatsApp e senha (armazenada de forma segura).</li>
              <li><strong>Atendimento:</strong> agendamentos, histórico, fichas de anamnese, termos assinados e fotos antes/depois (quando aplicável).</li>
              <li><strong>Financeiro:</strong> pagamentos, formas de pagamento e valores. Dados de cartão são processados pelo gateway de pagamento — a Plataforma não armazena o número do cartão.</li>
              <li><strong>Uso:</strong> dados técnicos de acesso (dispositivo, navegador) para segurança e melhoria do serviço.</li>
            </ul>
          </Section>

          <Section title="2. Para que usamos">
            Para criar e gerenciar sua conta, realizar agendamentos e atendimentos, processar
            pagamentos, enviar lembretes e comunicações, emitir documentos (recibos, termos,
            notas) e cumprir obrigações legais.
          </Section>

          <Section title="3. Bases legais">
            Tratamos dados com base em: execução de contrato, consentimento (quando aplicável),
            cumprimento de obrigação legal/regulatória e legítimo interesse, sempre respeitando
            os seus direitos.
          </Section>

          <Section title="4. Compartilhamento">
            Compartilhamos dados apenas com a clínica responsável pelo seu atendimento e com
            provedores que viabilizam o serviço (hospedagem, gateway de pagamento, emissor de
            nota fiscal, envio de mensagens). Não vendemos seus dados.
          </Section>

          <Section title="5. Seus direitos (titular)">
            Você pode, a qualquer momento, solicitar: confirmação e acesso aos dados, correção,
            anonimização, portabilidade, eliminação dos dados tratados com base no consentimento
            e informação sobre compartilhamentos. Para exercer seus direitos, fale com a clínica
            ou com o canal de contato abaixo.
          </Section>

          <Section title="6. Retenção e segurança">
            Mantemos os dados pelo tempo necessário às finalidades e obrigações legais. Adotamos
            medidas técnicas e organizacionais para proteger os dados (controle de acesso,
            criptografia em trânsito e isolamento por clínica).
          </Section>

          <Section title="7. Cookies">
            Utilizamos armazenamento local e cookies essenciais para autenticação e
            funcionamento. Ferramentas de análise, quando ativadas, ajudam a melhorar o produto.
          </Section>

          <Section title="8. Contato / Encarregado (DPO)">
            Dúvidas ou solicitações sobre privacidade podem ser encaminhadas ao responsável pela
            clínica ou ao canal de suporte da Plataforma.
          </Section>

          <Section title="9. Alterações">
            Esta Política pode ser atualizada. Mudanças relevantes serão comunicadas e a versão
            vigente fica sempre disponível nesta página.
          </Section>

          <p className="text-sm text-ink-muted">
            Veja também os{' '}
            <Link to="/termos" className="font-semibold text-primary hover:underline">Termos de Uso</Link>.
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
