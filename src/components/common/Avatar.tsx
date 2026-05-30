import { cn } from '@/lib/cn';

const DEFAULT_AVATAR = 'https://cdn-icons-png.flaticon.com/512/149/149071.png';

export function Avatar({
  src,
  name,
  size = 40,
  className,
}: {
  src?: string | null;
  name?: string | null;
  size?: number;
  className?: string;
}) {
  const url = src && src.length > 0 ? src : DEFAULT_AVATAR;
  return (
    <img
      src={url}
      alt={name ?? 'Avatar'}
      className={cn('rounded-full object-cover', className)}
      style={{ width: size, height: size }}
      onError={(e) => {
        (e.currentTarget as HTMLImageElement).src = DEFAULT_AVATAR;
      }}
    />
  );
}
