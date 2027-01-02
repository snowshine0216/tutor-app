// Two scripted picks through the app's own path (free, fake model), for what the made-up cases cannot show (F08).
// There the keyword search finds nothing where nothing fits, so a pick of none that was replaced by the search left
// every case as recorded, and only a case or two shows a note that was added or an order that was changed.
import type { Entry } from '@tutor/shared';
import { fakeProvider } from '../../../backend/src/brain/fake';
import { notePicker } from '../../../backend/src/brain/pick';
import { chooseForItems, chooseNotes } from '../../../backend/src/memory/notes';

const entry = (id: number, topic: string, note: string): Entry =>
  ({ id, subject: 'math', topic, note, pitfalls: '', state: 'learned', grade: '一年级', semester: '上半学期', term: '一年级 上半学期', learnedOn: '', updated: 0 });
// The keyword search finds note 1 for the question and neither of the others.
const NOTES = [entry(1, '凑十法', '看大数，分小数，先凑成十'), entry(2, '认识钟表', '分针指十二是几时'), entry(3, '量词', '一只鸟')];
const QUESTION = { question: '8 + 5 =', skill: '进位加法' };
const PICKS = [
  { reply: [], failure: 'a pick of none did not leave the question without notes' },
  { reply: [3, 2], failure: 'a pick of two notes did not give those two in its order' },
];

const chosenFor = async (reply: readonly number[]) => {
  const provider = fakeProvider([JSON.stringify({ items: [{ i: 0, notes: reply }] })]);
  const pick = notePicker({ provider, effort: 'low', record: () => {}, now: () => new Date() }, 'eval');
  const [chosen] = await chooseForItems(NOTES, 'math', [QUESTION], pick);
  return chosen.notes.map((n) => n.id);
};

export const probeFailures = async (): Promise<string[]> => {
  const searched = chooseNotes(NOTES, { subject: 'math', ...QUESTION }).notes.map((n) => n.id);
  if (String(searched) !== '1') return ['FAIL scripted: the keyword search no longer finds its one note, so the scripted picks check nothing'];
  const got = await Promise.all(PICKS.map(({ reply }) => chosenFor(reply)));
  return PICKS.flatMap(({ reply, failure }, k) => (String(got[k]) === String(reply) ? [] : [`FAIL scripted: ${failure}`]));
};
