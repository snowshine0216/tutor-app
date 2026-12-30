import { useEffect, useRef, useState } from 'react';
import type { Lesson } from '@tutor/shared';
import { beginCheckMic } from '../check/check-mic';
import { ReadOwnerContext } from './ReadButton';
import { FollowUp } from './FollowUp';
import { reportExplanation } from './explain-taps';
import { NotesOnly } from './NotesOnly';
import { VideoHelp } from './VideoHelp';
import { FigureCard } from '../figure/FigureCard';
import type { useFigures } from '../figure/useFigures';
import { forwardLabel, QuestionCard, StepPanel, StudyLater, Toggles } from './ReadParts';
import { UnderstandTalk } from './UnderstandTalk';
import { makeGo, nextTarget, useReadState, useReadVoice, type ReadState, type ReadVoice } from './useReadAlong';
import { pageBusy } from './read-busy';
import { nextTalk, type TalkSlot } from './talk-slot';

type Figures = ReturnType<typeof useFigures>;
type Talk = TalkSlot;
type ViewProps = { lesson: Lesson; figures?: Figures; s: ReadState; v: ReadVoice; talk?: Talk; openTalk: () => void; closeTalk: () => void };

const FigureSlot = ({ figures, slot }: { figures?: Figures; slot: ReadState['slot'] }) =>
  figures && slot ? <FigureCard slot={slot} onStage={(r) => figures.stage(slot, r)} onUpload={(f) => figures.upload(slot, f)} onMissing={() => figures.markMissing(slot)} /> : null;

const Step = ({ lesson, s, v, talk, openTalk, closeTalk }: ViewProps) => {
  const go = makeGo(lesson, s, v);
  const points = s.steps.filter((x) => x.kind === 'point').length;
  const busy = pageBusy(s.tutor.speech, v.chat.activity);
  const move = (i: number, via?: 'forward' | 'next') => { closeTalk(); go(i, via); };
  return <>
    <StepPanel step={s.step} index={s.index} points={points} current={s.current} subject={lesson.subject} busy={busy}
      forward={forwardLabel(s.step, s.steps[s.index + 1])} next={nextTarget(s)} onBack={() => { closeTalk(); v.move(s.index - 1); }} onGo={move}
      onExplain={() => reportExplanation(lesson.id, s.current.n)} onUnderstand={openTalk} />
    {talk && talk.n === s.current.n && <UnderstandTalk key={talk.opened} target={{ id: lesson.id, n: s.current.n }} subject={lesson.subject} mic={talk.mic} />}
  </>;
};

const followNext = ({ lesson, s, v, closeTalk }: ViewProps) => (n: number) => {
  const i = s.steps.findIndex(step => step.kind === 'question' && lesson.questions[step.q]?.n === n);
  if (i >= 0) { closeTalk(); makeGo(lesson, s, v)(i, 'next'); }
};

const Help = ({ lesson, s, v, closeTalk, openTalk }: ViewProps) => <>
  {s.tutor.followup && <FollowUp id={lesson.id} n={s.current.n} order={s.orderedNs} chat={v.chat} onNext={followNext({ lesson, s, v, closeTalk, openTalk })} auto={s.autoMode} figure={s.figureRef} figureWait={s.figureWait} />}
  <StudyLater lesson={lesson} current={s.current} figureRef={s.figureRef} figureWait={s.figureWait} receipt={s.savedMistakes[s.current.n]} onMistake={s.handleMistakeSaved} />
  <VideoHelp key={`v${s.current.n}`} topic={v.chat.tools.video?.topic ?? s.current.sentence} started={v.chat.tools.video?.task} enabledOverride={s.videoEnabled} />
</>;

const ReadView = (props: ViewProps) => {
  const { lesson, figures, s, v } = props;
  return <div className="read-along">
    <Toggles autoMode={s.tutor.followup ? s.autoMode : undefined} videoEnabled={s.videoEnabled} videoBusy={s.videoBusy} onAuto={s.toggleAuto} onVideo={(on) => void s.toggleVideo(on)} />
    <QuestionCard key={`q${s.current.n}`} q={s.current} at={lesson.questions.indexOf(s.current) + 1} of={lesson.questions.length} subject={lesson.subject}
      completion={() => v.onQuestionReadComplete(s.current)} />
    <FigureSlot figures={figures} slot={s.slot} />
    <Step {...props} />
    <Help {...props} />
  </div>;
};

const useTalkSlot = (lesson: Lesson, s: ReadState, v: ReadVoice) => {
  const [talk, setTalk] = useState<Talk>();
  const live = useRef<Talk | undefined>(undefined);
  const opened = useRef(0);
  const closeTalk = () => { live.current?.mic?.close(); live.current = undefined; setTalk(undefined); };
  const openTalk = () => {
    closeTalk();
    s.tutor.stopSpeech();
    v.stopChatBeforeRead();
    reportExplanation(lesson.id, s.current.n);
    const next = nextTalk(s.current.n, opened.current, beginCheckMic());
    opened.current = next.opened;
    live.current = next;
    setTalk(next);
  };
  useEffect(() => { closeTalk(); }, [lesson.id, s.current.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { talk, openTalk, closeTalk };
};

const QuestionsView = ({ lesson, focus = '', figures }: { lesson: Lesson; focus?: string; figures?: Figures }) => {
  const s = useReadState(lesson, focus, figures);
  const v = useReadVoice(lesson, s);
  const slot = useTalkSlot(lesson, s, v);
  return <ReadOwnerContext.Provider value={v.owner}>
    <ReadView lesson={lesson} figures={figures} s={s} v={v} talk={slot.talk} openTalk={slot.openTalk} closeTalk={slot.closeTalk} />
  </ReadOwnerContext.Provider>;
};

export const ReadAlong = ({ lesson, focus = '', figures }: { lesson: Lesson; focus?: string; figures?: Figures }) => (
  lesson.questions.length === 0
    ? <NotesOnly lesson={lesson} />
    : <QuestionsView lesson={lesson} focus={focus} figures={figures} />
);
