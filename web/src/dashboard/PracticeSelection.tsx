import type { AttemptRow } from '../api';
import { selectionCountText } from './selection';
import './selection.css';

type Props = { selected: readonly AttemptRow[]; valid: boolean; clear: () => void; practise: () => void };

export const PracticeSelection = ({ selected, valid, clear, practise }: Props) => {
  const hasSaved = selected.some((x) => x.added === 'saved');
  const onlySaved = selected.length > 0 && selected.every((x) => x.added === 'saved');
  const target = onlySaved ? '收藏的题' : hasSaved ? '错题和收藏的题' : '错题';
  return (
    <div className="mistake-selection" aria-live="polite">
      <div>
        <b>{onlySaved ? '选收藏的题，练不同变式' : hasSaved ? '选错题和收藏的题，练不同变式' : '选错题，练不同变式'}</b>
        <p className="note">同一科目最多选 50 道。新练习会变化题意、所求量和呈现方式，也可以打印。</p>
        {!valid && <p className="bad">请在同一科目中选择不超过 50 道{target}。</p>}
        <span>已选 {selectionCountText(selected)}</span>
      </div>
      <div className="row">
        <button className="btn pri" disabled={!valid || !selected.length} onClick={practise}>用选中的{target}出练习</button>
        {selected.length > 0 && <button className="btn" onClick={clear}>清空选择</button>}
      </div>
    </div>
  );
};
