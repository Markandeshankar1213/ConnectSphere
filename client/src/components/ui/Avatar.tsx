import { cn, getInitials } from '@/lib/utils';
import { UserStatus } from '@/types';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  status?: UserStatus;
  size?: 'sm' | 'md' | 'lg';
}

const statusColors: Record<UserStatus, string> = {
  ONLINE: 'bg-emerald-500',
  AWAY: 'bg-amber-400',
  BUSY: 'bg-red-500',
  OFFLINE: 'bg-slate-400',
};

export function Avatar({ name, avatarUrl, status, size = 'md' }: AvatarProps) {
  const sizes = {
    sm: 'h-7 w-7 text-xs',
    md: 'h-9 w-9 text-sm',
    lg: 'h-12 w-12 text-base',
  };

  return (
    <div className="relative inline-flex shrink-0">
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt={name}
          className={cn('rounded-full object-cover ring-1 ring-slate-200', sizes[size])}
        />
      ) : (
        <div
          className={cn(
            'flex items-center justify-center rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 font-semibold text-white ring-1 ring-teal-600/20',
            sizes[size],
          )}
        >
          {getInitials(name)}
        </div>
      )}
      {status && (
        <span
          className={cn(
            'absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-white',
            statusColors[status],
          )}
          title={status}
        />
      )}
    </div>
  );
}
