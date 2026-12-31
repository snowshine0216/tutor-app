import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { beginCheckMic } from '../check/check-mic';
import { openTalkMic, type TalkMic } from '../voice/talk-mic';
import { reportExplanation } from './explain-taps';
import { NotesOnly } from './NotesOnly';
import { QuestionList } from './QuestionList';
import { VideoHelp } from './VideoHelp';
import { FigureCard } from '../figure/FigureCard';
import type { useFigures } from '../figure/useFigures';
import { forwardLabel, QuestionCard, StepPanel, StudyLater, Toggles } from './ReadParts';
import { UnderstandTalk } from './UnderstandTalk';
import { useQuestionList, type QuestionListCtrl } from './useQuestionList';
import { nextTarget, useReadState, useReadVoice, type ReadState } from './useReadAlong';
import { pageBusy } from './read-busy';
import { nextTalk, type TalkSlot } from './talk-slot';

type Figures = ReturnType<typeof useFigures>;
type Talk = TalkSlot;
type Retake = (label: string, file: File) => void;
type ViewProps = {
  lesson: Lesson; figures?: Figures; s: ReadState; talk?: Talk;
  openTalk: () => void; closeTalk: () => void; renewTalkMic: () => TalkMic | undefined;
  list: QuestionListCtrl; seen: readonly number[]; onRetake?: Retake;
};

const FigureSlot = ({ figures, slot }: { figures?: Figures; slot: ReadState['slot'] }) =>
  figures && slot ? <FigureCard slot={slot} onStage={(r) => figures.stage(slot, r)} onUpload={(f) => figures.upload(slot, f)} onMissing={() => figures.markMissing(slot)} /> : null;

const Step = ({ lesson, s, talk, openTalk, renewTalkMic, list }: ViewProps) => {
  const points = s.steps.filter((x) => x.kind === 'point').length;
  const busy = pageBusy(s.tutor.speech);
  return <>
    <StepPanel step={s.step} index={s.index} points={points} current={s.current} subject={lesson.subject} busy={busy}
      forward={forwardLabel(s.step, s.steps[s.index + 1])} next={nextTarget(s)} onBack={list.goBack} onGo={list.moveTo}
      onExplain={() => reportExplanation(lesson.id, s.current.n)} onUnderstand={openTalk} />
    {talk && talk.n === s.current.n && <UnderstandTalk key={talk.opened} target={{ id: lesson.id, n: s.current.n }} subject={lesson.subject} mic={talk.mic} talkMic={talk.talkMic} onRenewTalkMic={renewTalkMic} />}
  </>;
};

const QuestionExtras = ({ lesson, s, list, hide }: ViewProps & { hide?: { display: 'none' } }) => (
  <div className="read-question-extras" style={hide}>
    <StudyLater lesson={lesson} current={s.current} figureRef={s.figureRef} figureWait={s.figureWait} receipt={s.savedMistakes[s.current.n]} onMistake={s.handleMistakeSaved} />
    <VideoHelp key={`v${s.current.n}`} topic={s.current.sentence} enabledOverride={s.videoEnabled} paused={list.showList} />
  </div>
);

const CurrentQuestion = ({ lesson, figures, s, list }: ViewProps) => <>
  {list.hasList && <button type="button" className="btn back-to-list" onClick={list.backToList}>回到题目列表</button>}
  <QuestionCard key={`q${s.current.n}`} q={s.current} at={lesson.questions.indexOf(s.current) + 1} of={lesson.questions.length} subject={lesson.subject} headingRef={list.headingRef} />
  <FigureSlot figures={figures} slot={s.slot} />
</>;

const ReadView = (props: ViewProps) => {
  const { lesson, s, list, seen, onRetake } = props;
  const showPoint = list.showList && s.step.kind === 'point';
  const hideQ = list.showList ? { display: 'none' as const } : undefined;
  return <div className="read-along">
    <Toggles videoEnabled={s.videoEnabled} videoBusy={s.videoBusy} onVideo={(on) => void s.toggleVideo(on)} />
    {showPoint && <Step {...props} />}
    {list.showList && <QuestionList lesson={lesson} seen={seen} busy={pageBusy(s.tutor.speech)} onOpen={list.openRow} onRetake={onRetake} rowRef={list.setRowRef} />}
    <div className="read-question-pane">
      <div className="read-question-main" style={hideQ}>
        <CurrentQuestion {...props} />
        {!showPoint && <Step {...props} />}
      </div>
      <QuestionExtras {...props} hide={hideQ} />
    </div>
  </div>;
};

const openTalkSlot = (lesson: Lesson, s: ReadState, opened: number) => {
  s.tutor.stopSpeech();
  reportExplanation(lesson.id, s.current.n);
  const mic = s.tutor.pushToTalk ? undefined : beginCheckMic();
  const talkMic = s.tutor.pushToTalk ? openTalkMic() : undefined;
  return nextTalk(s.current.n, opened, mic, talkMic);
};

const replaceTalkMic = (live: React.MutableRefObject<Talk | undefined>, pushToTalk: boolean, setTalk: (t: Talk) => void) => {
  if (!pushToTalk || !live.current) return undefined;
  live.current.talkMic?.retire();
  const talkMic = openTalkMic();
  const next = { ...live.current, talkMic };
  live.current = next; setTalk(next);
  return talkMic;
};

const useTalkSlot = (lesson: Lesson, s: ReadState) => {
  const [talk, setTalk] = useState<Talk>();
  const live = useRef<Talk | undefined>(undefined);
  const opened = useRef(0);
  const closeTalk = () => { live.current?.mic?.close(); live.current?.talkMic?.retire(); live.current = undefined; setTalk(undefined); };
  const openTalk = () => {
    closeTalk();
    const next = openTalkSlot(lesson, s, opened.current);
    opened.current = next.opened; live.current = next; setTalk(next);
  };
  const renewTalkMic = () => replaceTalkMic(live, s.tutor.pushToTalk, setTalk);
  useEffect(() => { closeTalk(); }, [lesson.id, s.current.n]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => closeTalk, []); // eslint-disable-line react-hooks/exhaustive-deps
  return { talk, openTalk, closeTalk, renewTalkMic };
};

type ReadAlongProps = {
  lesson: Lesson; focus?: string; figures?: Figures; seen?: readonly number[];
  onMarkSeen?: (n: number) => void; onRetake?: Retake;
};

const QuestionsView = ({ lesson, focus = '', figures, seen = [], onMarkSeen, onRetake }: ReadAlongProps) => {
  const s = useReadState(lesson, focus, figures);
  const v = useReadVoice(s);
  const slot = useTalkSlot(lesson, s);
  const list = useQuestionList({ lesson, focus, s, v, closeTalk: slot.closeTalk, onMarkSeen });
  return <ReadView lesson={lesson} figures={figures} s={s} talk={slot.talk} openTalk={slot.openTalk} closeTalk={slot.closeTalk} renewTalkMic={slot.renewTalkMic} list={list} seen={seen} onRetake={onRetake} />;
};

export const ReadAlong = ({ lesson, focus = '', figures, seen = [], onMarkSeen, onRetake }: ReadAlongProps) => (
  lesson.questions.length === 0
    ? <NotesOnly lesson={lesson} onRetake={onRetake} />
    : <QuestionsView lesson={lesson} focus={focus} figures={figures} seen={seen} onMarkSeen={onMarkSeen} onRetake={onRetake} />
);
