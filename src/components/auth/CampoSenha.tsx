import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Input } from '@/components/ui/Input';
import { useT } from '@/i18n';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label?: string; hint?: string; error?: string };

/** Campo de senha com cadeado e o botão de mostrar/esconder. */
export const CampoSenha = forwardRef<HTMLInputElement, Props>(function CampoSenha(props, ref) {
  const t = useT();
  const [ver, setVer] = useState(false);
  return (
    <Input
      ref={ref}
      {...props}
      type={ver ? 'text' : 'password'}
      leftIcon={<Lock className="h-4 w-4" />}
      rightIcon={
        <button
          type="button"
          onClick={() => setVer((v) => !v)}
          className="-mr-1 rounded-full p-1 hover:text-primary"
          aria-label={ver ? t('autenticacao.hidePassword') : t('autenticacao.showPassword')}
          aria-pressed={ver}
        >
          {ver ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      }
    />
  );
});
