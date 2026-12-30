import { useEffect, useRef, type RefObject } from 'react';

const FIELD_SELECTOR = 'input:not([disabled]):not([type=hidden]):not([type=file]), select:not([disabled]), textarea:not([disabled])';

export const focusFieldOrFirst = (root: HTMLElement | null, field: HTMLElement | null) => {
  const valid = field && root?.contains(field) && !(field as HTMLInputElement).disabled ? field : null;
  const target = valid ?? root?.querySelector<HTMLElement>(FIELD_SELECTOR) ?? root?.querySelector<HTMLElement>('button:not([disabled])');
  target?.focus();
};

export const useLastFieldFocus = (ref: RefObject<HTMLElement | null>) => {
  const lastRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    const onFocus = (e: FocusEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && target.matches(FIELD_SELECTOR)) lastRef.current = target;
    };
    root.addEventListener('focusin', onFocus);
    return () => root.removeEventListener('focusin', onFocus);
  }, [ref]);
  return () => focusFieldOrFirst(ref.current, lastRef.current);
};

export const DirtyConfirm = ({ onContinue, onDiscard }: { onContinue: () => void; onDiscard: () => void }) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div ref={ref} tabIndex={-1} className="dirty-confirm" role="alertdialog" aria-label="确认关闭">
      <span>不保存就关闭吗？</span>
      <div className="row">
        <button type="button" className="btn sm" onClick={onContinue}>继续编辑</button>
        <button type="button" className="btn sm pri" onClick={onDiscard}>不保存关闭</button>
      </div>
    </div>
  );
};

export const useBeforeUnload = (active: boolean) => {
  useEffect(() => {
    if (!active) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, [active]);
};

export const useFocusFirst = (ref: RefObject<HTMLElement | null>) => {
  useEffect(() => {
    const el = ref.current;
    el?.scrollIntoView({ block: 'start' });
    el?.querySelector<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus();
  }, [ref]);
};
