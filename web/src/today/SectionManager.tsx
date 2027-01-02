import { useState, type FormEvent } from 'react';
import { isValidSectionName, RESERVED_SECTION_NAMES } from '@tutor/shared';
import type { SectionMutationResult } from './store-layout';

export const validateSectionNameClient = (raw: string): string | undefined => {
  const trimmed = raw.trim();
  if (!trimmed) return '请填分区名称。';
  if (trimmed.length > 30) return '分区名称最多 30 个字。';
  if ((RESERVED_SECTION_NAMES as readonly string[]).includes(trimmed)) return '不能叫「待完成」或「已完成」。';
  return isValidSectionName(trimmed) ? undefined : '分区名称不对。';
};

type Props = {
  onCreate: (name: string) => Promise<SectionMutationResult>;
  disabled?: boolean;
};

const useCreateState = (onCreate: Props['onCreate'], onClose: () => void) => {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const invalid = validateSectionNameClient(name);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError(undefined);
    const res = await onCreate(name.trim());
    setBusy(false);
    if (res.ok) { setName(''); onClose(); } else setError(res.message);
  };
  return { name, busy, error, submit, change: (v: string) => { setName(v); setError(undefined); } };
};

const CreateSectionForm = ({ onCreate, onClose, disabled }: Props & { onClose: () => void }) => {
  const f = useCreateState(onCreate, onClose);
  return <form className="today-section-form" aria-label="添加分区" onSubmit={(e) => void f.submit(e)}>
    <input type="text" className="today-section-input" aria-label="分区名称" maxLength={30}
      placeholder="例如：晨读" value={f.name} disabled={f.busy || disabled} onChange={(e) => f.change(e.target.value)} />
    <div className="today-row">
      <button type="submit" className="today-button today-primary" disabled={f.busy || disabled}>保存</button>
      <button type="button" className="today-button" disabled={f.busy} onClick={onClose}>取消</button>
    </div>
    {f.error && <p className="today-parent-error" role="alert">{f.error}</p>}
  </form>;
};

export const SectionManager = ({ onCreate, disabled }: Props) => {
  const [open, setOpen] = useState(false);
  return <div className="today-section-manager">
    <button type="button" className="today-button" aria-expanded={open} disabled={disabled}
      onClick={() => setOpen((v) => !v)}>＋ 添加分区</button>
    {open && <CreateSectionForm onCreate={onCreate} onClose={() => setOpen(false)} disabled={disabled} />}
  </div>;
};
