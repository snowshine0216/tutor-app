import type { AttemptRow } from '../api';
import './selection.css';

type Props = { selected: readonly AttemptRow[]; clear: () => void; practise: () => void };

export const PracticeSelection = ({ selected, clear, practise }: Props) => (
  <div className="mistake-selection" aria-live="polite">
    <div>
      <b>选错题，练不同变式</b>
      <p className="note">同一科目最多选 10 道。新练习会变化题意、所求量和呈现方式，也可以打印。</p>
      <span>已选 {selected.length} 道错题</span>
    </div>
    <div className="row">
      <button className="btn pri" disabled={!selected.length} onClick={practise}>用选中的错题出练习</button>
      {selected.length > 0 && <button className="btn" onClick={clear}>清空选择</button>}
    </div>
  </div>
);
