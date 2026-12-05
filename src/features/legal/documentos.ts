// Termos de Uso para clínicas (o contrato entre o Vellora e a clínica) e o
// Acordo de Tratamento de Dados (DPA). Fase 4, itens 4.2 e 4.3.
// Só em português: é o texto que vale entre as partes.
//
// Mudou o texto de forma relevante? Atualize VERSAO_TERMOS_CLINICA: os novos
// aceites passam a gravar a versão nova.
import { contatoDpo, EMPRESA, identificacao, type Empresa } from '@/config/empresa';

export const VERSAO_TERMOS_CLINICA = '2026-12-05';
/** Nome do documento no registro de aceite (tabela consentimentos). */
export const DOCUMENTO_TERMOS_CLINICA = 'termos_clinica_dpa';

export type Bloco = string | { lista: string[] };
export interface Secao {
  titulo: string;
  blocos: Bloco[];
}
export interface DocumentoLegal {
  titulo: string;
  versao: string;
  intro: string[];
  secoes: Secao[];
}

/** Prazo que a clínica tem para pedir os dados depois que o acesso acaba. */
export const DIAS_PARA_EXPORTAR = 90;

export function termosClinica(emp: Empresa = EMPRESA): DocumentoLegal {
  const foro = emp.foro
    ? `Fica eleito o foro da comarca de ${emp.foro} para resolver qualquer questão sobre estes Termos.`
    : 'Fica eleito o foro da comarca da sede do Vellora para resolver qualquer questão sobre estes Termos.';
  return {
    titulo: 'Termos de Uso para clínicas',
    versao: VERSAO_TERMOS_CLINICA,
    intro: [
      `Estes Termos são o contrato entre ${identificacao(emp)} ("Vellora") e a clínica que assina a plataforma ("Clínica").`,
      'Quem faz o cadastro da Clínica e marca o aceite declara que pode representá-la e concorda, em nome dela, com estes Termos e com o Acordo de Tratamento de Dados, que faz parte deles. Os Termos de Uso e a Política de Privacidade da plataforma continuam valendo para as clientes da Clínica.',
    ],
    secoes: [
      {
        titulo: '1. O serviço',
        blocos: [
          'O Vellora é um software de gestão para clínicas de estética. Ele inclui agenda, agendamento online pela página da Clínica, cadastro de clientes, prontuário (fichas de anamnese, termos assinados e fotos antes e depois), caixa e financeiro, pacotes, fidelidade, relatórios e lembretes. Também faz a cobrança online das clientes, quando a Clínica conecta a própria conta de pagamento.',
          'O Vellora fornece a ferramenta. Não presta serviço de saúde ou de estética e não é parte da relação entre a Clínica e as clientes dela.',
        ],
      },
      {
        titulo: '2. Conta, equipe e acesso',
        blocos: [
          {
            lista: [
              'A Clínica tem um ou mais administradores e cadastra a própria equipe. Cada pessoa usa o próprio login, e senhas não podem ser compartilhadas.',
              'A Clínica define as permissões de cada pessoa da equipe e responde pelo que é feito com os logins dela.',
              'A Clínica avisa o Vellora assim que souber de acesso indevido à conta.',
            ],
          },
        ],
      },
      {
        titulo: '3. Plano, teste grátis e cobrança',
        blocos: [
          {
            lista: [
              'Os primeiros 30 dias são de teste grátis, sem cobrança. Se a Clínica não assinar ao fim do teste, o painel fica bloqueado e os dados seguem a regra do item 5.',
              'Preço, limites (como o número de profissionais) e ciclo de cobrança são os do plano escolhido, mostrados na contratação e na tela de assinatura.',
              'A cobrança é antecipada e recorrente, feita pelo Asaas, nas formas de pagamento oferecidas na tela de assinatura.',
              'A troca de plano é feita na tela de assinatura, e o valor da troca é mostrado antes da confirmação.',
              'O preço é reajustado no máximo uma vez a cada 12 meses, com aviso de pelo menos 30 dias. A Clínica pode cancelar antes de o novo preço valer.',
            ],
          },
        ],
      },
      {
        titulo: '4. Atraso no pagamento',
        blocos: [
          'Com uma fatura em aberto, o acesso continua por 7 dias depois do vencimento. Depois disso, o painel e as novas reservas online ficam suspensos até a confirmação do pagamento. O atraso não apaga dados. Se a assinatura for encerrada, vale o item 5.',
        ],
      },
      {
        titulo: '5. Cancelamento e fim do contrato',
        blocos: [
          {
            lista: [
              'A Clínica pode cancelar quando quiser, pela tela de assinatura, sem multa.',
              'O acesso continua até o fim do período já pago. Não há devolução proporcional do período em curso.',
              `Quando o acesso acaba, a Clínica tem ${DIAS_PARA_EXPORTAR} dias para pedir a exportação dos dados (clientes, agenda, prontuário e financeiro). Depois desse prazo, os dados são apagados da base em uso e, no ciclo normal de rotação, das cópias de segurança. Fica guardado só o que a lei obriga, como os registros fiscais e de cobrança da assinatura.`,
              'O Vellora pode encerrar o contrato com aviso de 30 dias e devolver o valor pago por um período que não será usado. Em caso de violação grave destes Termos (fraude, uso ilícito ou ataque à plataforma), pode suspender a conta na hora.',
            ],
          },
        ],
      },
      {
        titulo: '6. Disponibilidade e suporte',
        blocos: [
          {
            lista: [
              'A meta é 99,5% de disponibilidade por mês, medida no acesso ao painel e à página de agendamento.',
              'Não entram na conta: manutenções avisadas com pelo menos 24 horas de antecedência, falhas na internet ou nos equipamentos da Clínica, falhas de serviços de terceiros fora do controle do Vellora (como o gateway de pagamento ou o WhatsApp) e casos de força maior.',
              'É uma meta de serviço. Se ela não for cumprida, não há crédito, desconto ou multa.',
              'A página /status mostra a situação da plataforma.',
              'O suporte atende pelo canal informado na plataforma, em dias úteis, no horário comercial de Brasília.',
              'O Vellora mantém cópias de segurança periódicas do banco de dados.',
            ],
          },
        ],
      },
      {
        titulo: '7. O que cabe à Clínica',
        blocos: [
          {
            lista: [
              'Ter as licenças, alvarás e habilitações exigidos para os serviços que presta, e seguir as normas da sua profissão, inclusive sobre o prazo de guarda do prontuário.',
              'Como controladora dos dados das clientes: ter base legal para tratá-los, colher o consentimento quando ele for necessário (por exemplo, para fotos), informar as clientes sobre o uso da plataforma e atender os pedidos delas.',
              'Responder pelo conteúdo que publica (textos, preços, fotos, modelos de ficha e de termo), que não pode violar direitos de terceiros.',
              'Manter atualizados os dados de cadastro e de cobrança.',
              'Responder pelos pagamentos das próprias clientes: a conta no gateway é da Clínica, e valores, estornos, contestações e notas fiscais dos serviços dela são responsabilidade dela.',
            ],
          },
        ],
      },
      {
        titulo: '8. Usos proibidos',
        blocos: [
          {
            lista: [
              'Revender, sublicenciar ou ceder o acesso a terceiros.',
              'Tentar acessar dados de outras clínicas ou contornar limites, travas e permissões.',
              'Enviar spam ou conteúdo ilícito pelas ferramentas de mensagem.',
              'Copiar, descompilar ou fazer engenharia reversa do software.',
              'Fazer testes de carga ou de invasão sem combinar antes por escrito.',
            ],
          },
        ],
      },
      {
        titulo: '9. O que cabe ao Vellora',
        blocos: [
          {
            lista: [
              'Manter a plataforma funcionando conforme estes Termos.',
              'Proteger os dados com as medidas descritas no Acordo de Tratamento de Dados.',
              'Usar os dados das clientes da Clínica só para prestar o serviço.',
              'Avisar a Clínica de mudanças relevantes no serviço.',
            ],
          },
        ],
      },
      {
        titulo: '10. Limite de responsabilidade',
        blocos: [
          'O Vellora responde pelos danos diretos que causar ao descumprir estes Termos, até o valor pago pela Clínica nos 12 meses anteriores ao fato. Não responde por lucros cessantes, perda de receita ou outros danos indiretos, por decisões clínicas, pela relação da Clínica com as clientes dela nem por falhas de serviços de terceiros contratados pela Clínica.',
          'Esse limite não vale em caso de dolo, de incidente com dados pessoais causado pelo Vellora nem nos casos em que a lei não permite limitar a responsabilidade.',
        ],
      },
      {
        titulo: '11. Propriedade intelectual',
        blocos: [
          'O software, a marca e o design são do Vellora. Durante a assinatura, a Clínica tem uma licença de uso não exclusiva e intransferível. Os dados que a Clínica insere continuam sendo dela.',
        ],
      },
      {
        titulo: '12. Dados pessoais',
        blocos: [
          'Para os dados das clientes e da equipe, a Clínica é a controladora e o Vellora é o operador. As regras estão no Acordo de Tratamento de Dados, que faz parte destes Termos, e na Política de Privacidade.',
        ],
      },
      {
        titulo: '13. Mudanças nestes Termos',
        blocos: [
          'Mudanças relevantes são avisadas com pelo menos 30 dias de antecedência, por e-mail ou no painel. Se a Clínica não concordar, pode cancelar sem multa antes de a mudança valer. Continuar usando depois dessa data vale como aceite.',
        ],
      },
      {
        titulo: '14. Disposições gerais e foro',
        blocos: [
          `Estes Termos seguem a lei brasileira. Se uma cláusula for considerada inválida, as demais continuam valendo. ${foro}`,
          `Contato sobre dados pessoais: encarregado, ${contatoDpo(emp)}.`,
        ],
      },
    ],
  };
}

export function acordoDados(emp: Empresa = EMPRESA): DocumentoLegal {
  return {
    titulo: 'Acordo de Tratamento de Dados (DPA)',
    versao: VERSAO_TERMOS_CLINICA,
    intro: [
      `Este Acordo faz parte dos Termos de Uso para clínicas. Ele trata dos dados pessoais que ${identificacao(emp)} ("Vellora") trata em nome da Clínica, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, "LGPD").`,
    ],
    secoes: [
      {
        titulo: '1. Papéis',
        blocos: [
          'A Clínica é a controladora dos dados das clientes e da equipe dela: é ela quem decide para que esses dados servem (atendimento, agenda, prontuário, cobrança e comunicação). O Vellora é o operador e trata esses dados por conta da Clínica.',
          'Para os dados de cadastro e de cobrança da própria Clínica, usados para gerir a assinatura, o Vellora é o controlador.',
        ],
      },
      {
        titulo: '2. Quais dados e de quem',
        blocos: [
          {
            lista: [
              'Titulares: as clientes da Clínica e as pessoas da equipe dela.',
              'Identificação e contato: nome, e-mail e telefone.',
              'Atendimento: agenda, histórico, pacotes, pontos de fidelidade e avaliações.',
              'Financeiro: valores, formas de pagamento e situação das cobranças. O número do cartão fica no gateway e não passa pelo Vellora.',
              'Dados sensíveis de saúde e imagem: fichas de anamnese, termos assinados (com a assinatura) e fotos antes e depois.',
            ],
          },
        ],
      },
      {
        titulo: '3. Instruções da Clínica',
        blocos: [
          'O Vellora trata os dados só para prestar o serviço: conforme os Termos, as configurações que a Clínica faz no painel e as instruções que ela der por escrito. Não vende esses dados, não os usa para publicidade própria e não os compartilha fora do que está descrito aqui. Se uma instrução parecer contrária à lei, o Vellora avisa a Clínica antes de cumpri-la.',
        ],
      },
      {
        titulo: '4. Sigilo',
        blocos: [
          'Pessoas do Vellora só acessam dados da Clínica quando isso é necessário para prestar o serviço: atender a um pedido de suporte, corrigir uma falha ou investigar um problema de segurança. Todas têm dever de sigilo.',
        ],
      },
      {
        titulo: '5. Medidas de segurança',
        blocos: [
          {
            lista: [
              'Cada clínica fica isolada no banco de dados por regras de acesso por linha (row-level security), testadas automaticamente a cada mudança no sistema.',
              'Toda conexão é criptografada (HTTPS/TLS).',
              'As fotos ficam em armazenamento privado e só abrem por links temporários.',
              'As senhas são guardadas com hash pelo serviço de autenticação, nunca em texto.',
              'Cada pessoa da equipe tem permissões próprias, definidas pela Clínica.',
              'Fica registrado quem da equipe abriu, criou, editou ou excluiu fichas, termos e fotos. A Clínica consulta esse registro no painel, e ninguém pode alterá-lo.',
              'O banco de dados tem cópias de segurança periódicas.',
            ],
          },
        ],
      },
      {
        titulo: '6. Suboperadores',
        blocos: [
          'A Clínica autoriza o Vellora a usar estes fornecedores, cada um só para a função indicada:',
          {
            lista: [
              'Supabase: banco de dados, autenticação, armazenamento de arquivos e funções do servidor.',
              'Vercel: hospedagem do site.',
              'Asaas: cobrança da assinatura e, quando a Clínica conecta a conta dela, pagamentos das clientes.',
              'Cloudflare: verificação anti-robô no cadastro.',
              'Sentry: registro de erros técnicos.',
              'PostHog: métricas de uso, quando ativadas.',
              'Provedor de WhatsApp: envio dos lembretes, quando a Clínica ativa esse recurso.',
            ],
          },
          'O Vellora avisa a Clínica com pelo menos 30 dias de antecedência antes de incluir ou trocar um suboperador. Se a Clínica não concordar, pode cancelar sem multa. Alguns desses fornecedores guardam ou processam dados fora do Brasil. Nesses casos, a transferência segue o art. 33 da LGPD, com as garantias contratuais oferecidas por eles.',
        ],
      },
      {
        titulo: '7. Incidentes de segurança',
        blocos: [
          'Se confirmar um incidente de segurança que afete dados da Clínica, o Vellora avisa a Clínica em até 48 horas. O aviso diz o que se sabe até então: quais dados e titulares foram afetados, a provável causa e as medidas já tomadas. O Vellora também ajuda a Clínica a comunicar a ANPD e as titulares no prazo da regulamentação, que hoje é de 3 dias úteis.',
        ],
      },
      {
        titulo: '8. Direitos das titulares',
        blocos: [
          'No painel, a Clínica consulta e corrige os dados das clientes. A própria cliente também pode baixar os dados dela e encerrar a conta pelo aplicativo. Para o que o painel não cobre, como uma exportação completa, o Vellora ajuda a Clínica a atender o pedido. Se um pedido de titular chegar direto ao Vellora, ele é repassado à Clínica em até 5 dias úteis.',
        ],
      },
      {
        titulo: '9. Retenção e fim do contrato',
        blocos: [
          {
            lista: [
              'Enquanto o contrato vale, os dados ficam guardados pelo prazo que a Clínica decidir, seguindo as normas da profissão dela.',
              `Quando o acesso acaba, a Clínica tem ${DIAS_PARA_EXPORTAR} dias para pedir a exportação dos dados. Depois disso, eles são apagados da base em uso e, no ciclo de rotação, das cópias de segurança.`,
              'O registro de acesso ao prontuário é guardado por 5 anos.',
              'Notificações já lidas, lembretes de WhatsApp enviados e eventos técnicos de pagamento são guardados por 1 ano.',
            ],
          },
        ],
      },
      {
        titulo: '10. Comprovação',
        blocos: [
          'Se a Clínica pedir por escrito, o Vellora fornece as informações necessárias para demonstrar que cumpre este Acordo, no máximo uma vez por ano e sem expor dados de outras clínicas.',
        ],
      },
      {
        titulo: '11. Encarregado (DPO)',
        blocos: [`O encarregado pelo tratamento de dados pessoais do Vellora atende ${contatoDpo(emp)}.`],
      },
    ],
  };
}
