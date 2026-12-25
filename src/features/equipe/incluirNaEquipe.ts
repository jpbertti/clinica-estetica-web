import toast from 'react-hot-toast';
import { professionalsRepo } from '@/repositories/professionals';
import { atualizarTelas } from '@/lib/queryClient';
import { humanizeError } from '@/lib/errors';
import { t } from '@/i18n';

/** Põe o admin entre quem atende: ele entra na agenda e na página com os serviços da clínica. */
export async function incluirNaEquipe(profId: string, clinicaId: string): Promise<boolean> {
  try {
    await professionalsRepo.definirAtende(profId, clinicaId, true);
    void atualizarTelas();
    toast.success(t('equipe.voceAtende.pronto'));
    return true;
  } catch (e) {
    toast.error(humanizeError(e, t('equipe.voceAtende.erro')));
    return false;
  }
}
