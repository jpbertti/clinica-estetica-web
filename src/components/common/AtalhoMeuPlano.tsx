import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { subscriptionsRepo } from '@/repositories/subscriptions';
import { fmtData } from '@/pages/admin/assinatura/assinaturaDados';
import { IconeFormaPagamento } from '@/pages/admin/assinatura/IconeFormaPagamento';
import { MenuItem, MenuList } from '@/components/ui/MenuList';
import { useI18n, useT } from '@/i18n';

/** Atalho para Meu plano no Painel, no lugar dos primeiros passos depois de fechados. */
export function AtalhoMeuPlano({ clinicaId }: { clinicaId: string }) {
  const t = useT();
  const lang = useI18n((s) => s.lang);
  const navigate = useNavigate();
  const { data: assinatura } = useQuery({
    queryKey: ['admin', 'assinatura-resumo', clinicaId],
    queryFn: () => subscriptionsRepo.getByClinica(clinicaId),
  });

  const quando =
    assinatura?.status === 'trial' && assinatura.trialAte
      ? t('primeirosPassos.planoTrialAte', { data: fmtData(assinatura.trialAte, lang) })
      : assinatura?.proximoVencimento
        ? t('primeirosPassos.planoProxima', { data: fmtData(assinatura.proximoVencimento, lang) })
        : null;
  // Sem o nome do plano, o texto geral vira o título (o "Meu plano" já está no cabeçalho).
  const titulo = assinatura?.planoNome || t('primeirosPassos.planoGeral');
  const descricao = assinatura?.planoNome ? (quando ?? t('primeirosPassos.planoGeral')) : (quando ?? undefined);

  return (
    <section>
      <p className="eyebrow">{t('primeirosPassos.planoEyebrow')}</p>
      <h2 className="mb-4 font-display text-xl font-bold text-primary md:text-2xl">{t('primeirosPassos.planoTitle')}</h2>
      <MenuList>
        <MenuItem
          icone={<IconeFormaPagamento forma={assinatura?.formaPagamento} />}
          titulo={titulo}
          descricao={descricao}
          onClick={() => navigate('/admin/assinatura')}
        />
      </MenuList>
    </section>
  );
}
