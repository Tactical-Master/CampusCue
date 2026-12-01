import { useEffect, useId, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle, ChevronRight, Search, X } from 'lucide-react';
import type { RiskLevel } from '../types';

export function Button({ variant = 'secondary', size = 'normal', icon, children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; size?: 'small' | 'normal'; icon?: ReactNode }) {
  return <button className={`button button-${variant} button-${size} ${className}`} {...props}>{icon}{children}</button>;
}

export function Badge({ children, tone = 'neutral', dot = false }: { children: ReactNode; tone?: 'neutral' | 'blue' | 'green' | 'orange' | 'red' | 'purple'; dot?: boolean }) {
  return <span className={`badge badge-${tone}`}>{dot && <span className="badge-dot" />}{children}</span>;
}

export function RiskBadge({ level }: { level: RiskLevel }) {
  return <Badge tone={level === '紧急' ? 'red' : level === '关注' ? 'orange' : 'green'} dot>{level}</Badge>;
}

export function Avatar({ src, name, size = 'medium', status = '' }: { src?: string; name: string; size?: 'tiny' | 'small' | 'medium' | 'large' | 'portrait'; status?: string }) {
  return <span className={`avatar avatar-${size} ${status ? 'avatar-missing' : ''}`}>
    {src ? <AvatarImage key={src} src={src} name={name} /> : <span className="avatar-initial">{name.slice(0, 1)}</span>}
    {status && <span className="avatar-status">{status}</span>}
  </span>;
}

function AvatarImage({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="avatar-initial">{name.slice(0, 1)}</span> : <img src={src} alt={`${name}照片`} onError={() => setFailed(true)} />;
}

export function Modal({ title, subtitle, children, footer, onClose, width = 'medium', side = false }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode; onClose: () => void; width?: 'small' | 'medium' | 'large' | 'wide'; side?: boolean }) {
  const titleId = useId();
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', handler);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', handler); document.body.style.overflow = previous; };
  }, [onClose]);
  return <div className={`modal-backdrop ${side ? 'modal-side-backdrop' : ''}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className={`modal modal-${width} ${side ? 'modal-side' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div><button className="icon-button" aria-label="关闭" onClick={onClose}><X size={20} /></button></header>
      <div className="modal-body">{children}</div>
      {footer && <footer className="modal-footer">{footer}</footer>}
    </section>
  </div>;
}

export function ConfirmDialog({ title, description, confirmText = '确认', danger = false, onConfirm, onClose }: { title: string; description: string; confirmText?: string; danger?: boolean; onConfirm: () => void; onClose: () => void }) {
  return <Modal title={title} onClose={onClose} width="small" footer={<><Button onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={() => { onConfirm(); onClose(); }}>{confirmText}</Button></>}>
    <div className={`confirm-message ${danger ? 'confirm-danger' : ''}`}><AlertCircle size={22} /><p>{description}</p></div>
  </Modal>;
}

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return <div className="page-header"><div>{eyebrow && <div className="page-eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{actions && <div className="page-actions">{actions}</div>}</div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Search size={26} /></div><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function Steps({ steps, current }: { steps: string[]; current: number }) {
  return <div className="steps">{steps.map((step, index) => <div key={step} className={`step ${index + 1 === current ? 'step-current' : ''} ${index + 1 < current ? 'step-done' : ''}`}><span>{index + 1 < current ? '✓' : index + 1}</span><strong>{step}</strong>{index < steps.length - 1 && <i />}</div>)}</div>;
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="info-row"><span>{label}</span><div>{children}</div></div>;
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button className="link-button" onClick={onClick}>{children}<ChevronRight size={15} /></button>;
}
