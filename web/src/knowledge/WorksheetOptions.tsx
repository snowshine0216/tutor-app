import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import type { Entry } from '@tutor/shared';
import { deleteCustomPrompt, getSavedPrompts, saveCustomPrompt, type AttemptRow, type SavedPrompt } from '../api';
import { practiceForSelection, selectionCountText } from '../dashboard/selection';
import { useWorksheetPhotos } from './useWorksheetPhotos';
import { WorksheetPhotosField } from './WorksheetPhotosField';
import './worksheet-options.css';

type Difficulty = 'basic' | 'medium' | 'challenge' | 'progressive';
const initial = { includeSummary: true, includeHints: true, includeExamples: false, usePitfalls: true, useMistakes: true, useMethods: true };
const labels: Record<keyof typeof initial, string> = {
  includeSummary: '知识点总结', includeHints: '解题方法提示', includeExamples: '示例讲解',
  usePitfalls: '结合知识库中的易错点', useMistakes: '参考孩子以前的错题', useMethods: '使用孩子熟悉的方法',
};

type Props = { close: () => void; allDeleted?: boolean } & ({ entries: Entry[]; mistakes?: never } | { mistakes: AttemptRow[]; entries?: never });

const SavedPromptsBar = ({ list, onApply, onDelete }: { list: SavedPrompt[]; onApply: (p: string) => void; onDelete: (id: string) => void }) => (
  list.length > 0 ? <div className="saved-prompts" aria-label="已保存的出题要求">
    <span className="saved-prompts-label">已保存的出题要求：</span>
    <div className="saved-prompt-chips">{list.map((p) => (
      <span key={p.id} className="saved-prompt-chip">
        <button type="button" className="btn sm" onClick={() => onApply(p.prompt)} title={p.prompt}>{p.name}</button>
        <button type="button" className="btn sm danger-x" aria-label={`删除常用要求 ${p.name}`} onClick={() => onDelete(p.id)}>×</button>
      </span>
    ))}</div>
  </div> : null
);

const SavePromptRow = ({ requirements, promptName, setPromptName, saving, onSave }: {
  requirements: string; promptName: string; setPromptName: (v: string) => void; saving: boolean; onSave: () => void;
}) => (
  <div className="save-prompt-bar">
    <input type="text" maxLength={80} value={promptName} onChange={(e) => setPromptName(e.target.value)} placeholder="起个名称保存此要求（可选）" aria-label="常用要求名称" />
    <button type="button" className="btn sm" disabled={!requirements.trim() || saving} onClick={onSave}>{saving ? '正在保存…' : '保存自定义要求'}</button>
  </div>
);

const OptionFieldsets = ({ options, setOptions }: { options: typeof initial; setOptions: (o: typeof initial) => void }) => (
  <>
    <fieldset><legend>练习重点</legend>{(['usePitfalls', 'useMistakes', 'useMethods'] as const).map((k) => <label key={k}><input type="checkbox" checked={options[k]} onChange={(e) => setOptions({ ...options, [k]: e.target.checked })} />{labels[k]}</label>)}</fieldset>
    <fieldset><legend>卷首内容</legend>{(['includeSummary', 'includeHints', 'includeExamples'] as const).map((k) => <label key={k}><input type="checkbox" checked={options[k]} onChange={(e) => setOptions({ ...options, [k]: e.target.checked })} />{labels[k]}</label>)}</fieldset>
  </>
);

const savePromptReq = async (subject: string | undefined, requirements: string, promptName: string) => {
  const text = requirements.trim();
  return saveCustomPrompt({ name: promptName.trim() || text.slice(0, 16), prompt: text, subject: (subject ?? '') as never });
};

const useSavedPrompts = (subject: string | undefined, requirements: string) => {
  const [savedList, setSavedList] = useState<SavedPrompt[]>([]);
  const [promptName, setPromptName] = useState('');
  const [savingPrompt, setSavingPrompt] = useState(false);
  const [promptStatus, setPromptStatus] = useState('');
  useEffect(() => {
    let active = true;
    getSavedPrompts().then(({ prompts }) => { if (active) setSavedList(prompts); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const save = async () => {
    if (!requirements.trim() || savingPrompt) return;
    setSavingPrompt(true); setPromptStatus('');
    try { const s = await savePromptReq(subject, requirements, promptName); setSavedList((p) => [s, ...p.filter((x) => x.id !== s.id)]); setPromptName(''); setPromptStatus(`已保存常用要求“${s.name}”`); }
    catch { setPromptStatus('保存失败，请检查网络连接后重试。'); } finally { setSavingPrompt(false); }
  };
  const remove = (id: string) => deleteCustomPrompt(id).then(() => setSavedList((p) => p.filter((x) => x.id !== id))).catch(() => setPromptStatus('删除失败，请稍后重试。'));
  return { savedList, promptName, setPromptName, savingPrompt, promptStatus, save, remove };
};

export const WorksheetOptions = ({ entries = [], mistakes, close, allDeleted = true }: Props) => {
  const source = mistakes ? practiceForSelection(mistakes) : { subject: entries[0]?.subject, skill: '知识库综合练习', knowledgeIds: entries.map(k => k.id) };
  const labelsList = mistakes?.map(m => ({ id: m.id, topic: m.question })) ?? entries;
  const navigate = useNavigate();
  const photos = useWorksheetPhotos(mistakes);
  const [localCount, setLocalCount] = useState(Math.max(6, labelsList.length));
  const [localDifficulty, setLocalDifficulty] = useState<Difficulty>('progressive');
  const [localRequirements, setLocalRequirements] = useState('');
  const [localOptions, setLocalOptions] = useState(initial);
  const count = mistakes ? (photos.restore?.count ?? localCount) : localCount;
  const difficulty = mistakes ? (photos.restore?.difficulty ?? localDifficulty) : localDifficulty;
  const requirements = mistakes ? (photos.restore?.requirements ?? localRequirements) : localRequirements;
  const options = mistakes ? (photos.restore?.options ?? localOptions) : localOptions;
  const setCount = (v: number) => { setLocalCount(v); if (mistakes) photos.setMeta({ count: v }); };
  const setDifficulty = (v: Difficulty) => { setLocalDifficulty(v); if (mistakes) photos.setMeta({ difficulty: v }); };
  const setRequirements = (v: string) => { setLocalRequirements(v); if (mistakes) photos.setMeta({ requirements: v }); };
  const setOptions = (v: typeof initial) => { setLocalOptions(v); if (mistakes) photos.setMeta({ options: v }); };
  const saved = useSavedPrompts(source?.subject, requirements);
  const sameSubject = mistakes ? Boolean(source) : entries.length > 0 && entries.every(k => k.subject === entries[0].subject);
  const valid = sameSubject && count >= Math.max(1, entries.length) && count <= 50 && Number.isInteger(count);
  const submit = () => {
    if (!valid || !source || photos.readingPhotos) return;
    const prepared = photos.prepareSubmit({ count, difficulty, requirements, options });
    navigate('/practice', { state: { ...source, count, difficulty, requirements, ...options, ...(prepared?.photoToken ? { photoToken: prepared.photoToken } : {}), ...(prepared?.draftId ? { draftId: prepared.draftId } : {}) } });
  };
  return <section className="worksheet-options" aria-label="生成练习单设置">
    <h3>生成练习单</h3>
    {mistakes ? <p>已选择 {selectionCountText(mistakes)}。取消参考以前的错题仍会保留本次选择。</p>
      : <p>已选择 {entries.length} 个知识点。每个知识点至少安排一道题。</p>}
    <ul>{labelsList.map(k => <li key={k.id}>{k.topic.length > 80 ? k.topic.slice(0, 80) + '…' : k.topic}</li>)}</ul>
    <form onSubmit={e => { e.preventDefault(); submit(); }}>
      <div className="worksheet-fields">
        <label>难度<select value={difficulty} onChange={e => setDifficulty(e.target.value as Difficulty)}>
          <option value="basic">基础</option><option value="medium">中等</option><option value="challenge">挑战</option><option value="progressive">由易到难</option>
        </select></label>
        <label>题目数量<input type="number" min={Math.max(1, entries.length)} max={50} value={count} onChange={e => setCount(Number(e.target.value))} required /></label>
      </div>
      {mistakes && <WorksheetPhotosField groups={photos.photoGroups} tickedUrls={photos.tickedUrls} uploads={photos.uploads} modelName={photos.gradingModel} error={photos.photoError} busy={photos.readingPhotos} onToggle={photos.togglePhoto} onFiles={(f) => void photos.uploadFiles(f)} onRemove={photos.removeUpload} />}
      <OptionFieldsets options={options} setOptions={setOptions} />
      <SavedPromptsBar list={saved.savedList} onApply={setRequirements} onDelete={(id) => void saved.remove(id)} />
      <label className="worksheet-requirements">其他出题要求（可选）<textarea rows={4} maxLength={5000} value={requirements} onChange={e => setRequirements(e.target.value)} placeholder="例如：数字控制在20以内，最后三题增加难度。" /><small>{requirements.length} / 5000</small></label>
      <SavePromptRow requirements={requirements} promptName={saved.promptName} setPromptName={saved.setPromptName} saving={saved.savingPrompt} onSave={() => void saved.save()} />
      {saved.promptStatus && <p className="note" role="status">{saved.promptStatus}</p>}
      {count > 50 && <p role="alert">每张练习单最多 50 道题。</p>}
      {!sameSubject && !(mistakes && !mistakes.length) && <p role="alert">请选择同一科目的知识点。</p>}
      {mistakes && !mistakes.length && <p role="alert">{allDeleted ? '选中的题目已被删除，没有剩下的题目。你的难度、要求和上传图片都还在，再选题目就能继续出练习。' : '选中的题目已改成做对了，没有剩下的错题或收藏题。你的难度、要求和上传图片都还在，再选题目就能继续出练习。'}</p>}
      {count < entries.length && <p role="alert">题目数至少等于知识点数。</p>}
      <div className="row"><button type="button" className="btn" onClick={() => { photos.clearDraft(); close(); }}>取消</button><button className="btn pri" disabled={!valid || photos.readingPhotos}>生成练习单</button></div>
    </form>
  </section>;
};
