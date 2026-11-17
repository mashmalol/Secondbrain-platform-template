import { useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Copy01Icon, Tick02Icon } from '@hugeicons/core-free-icons';

export function Spinner({ large }: { large?: boolean }) {
  return <span className={`spinner${large ? ' spinner--lg' : ''}`} aria-hidden="true" />;
}

export function EmptyState({
  icon,
  title,
  description,
  action
}: {
  icon: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty__icon">{icon}</div>
      <h3>{title}</h3>
      {description ? <p>{description}</p> : null}
      {action}
    </div>
  );
}

export function CopyButton({
  value,
  label = 'Copy',
  className = 'icon-btn'
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <button type="button" className={className} onClick={copy} aria-label={label} title={label}>
      <HugeiconsIcon icon={copied ? Tick02Icon : Copy01Icon} size={14} strokeWidth={2} />
    </button>
  );
}

export function LoadingBlock({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="row" style={{ padding: '40px 0', justifyContent: 'center', color: 'var(--faint)' }}>
      <Spinner />
      <span style={{ fontSize: 12 }}>{label}</span>
    </div>
  );
}
