import { useEffect, useRef, type ReactNode } from 'react';

/**
 * A pop-up panel: a sheet from the bottom on phones, a centered box on desktop.
 * Closes with ×, Escape, or a tap on the dimmed background.
 */
export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', key); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);
  return (
    <div className="modalbg" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={box} className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header>
          <h2>{title}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </header>
        <div className="modalbody">{children}</div>
      </div>
    </div>
  );
}
