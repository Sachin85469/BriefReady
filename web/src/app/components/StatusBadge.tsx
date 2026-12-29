import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  X,
} from 'lucide-react';

export type BadgeVariant =
  | 'confirmed'
  | 'excluded'
  | 'unclear'
  | 'missing'
  | 'accepted'
  | 'declined'
  | 'pending';

interface StatusBadgeProps {
  readonly variant: BadgeVariant;
  readonly label: string;
}

export function StatusBadge({ variant, label }: StatusBadgeProps) {
  const icon = (() => {
    switch (variant) {
      case 'confirmed':
        return <CheckCircle2 size={13} aria-hidden="true" />;
      case 'excluded':
        return <Ban size={13} aria-hidden="true" />;
      case 'unclear':
        return <HelpCircle size={13} aria-hidden="true" />;
      case 'missing':
        return <AlertCircle size={13} aria-hidden="true" />;
      case 'accepted':
        return <Check size={13} aria-hidden="true" />;
      case 'declined':
        return <X size={13} aria-hidden="true" />;
      case 'pending':
        return <Clock size={13} aria-hidden="true" />;
    }
  })();

  return (
    <span className={`status-badge status-badge--${variant}`}>
      {icon}
      <span>{label}</span>
    </span>
  );
}
