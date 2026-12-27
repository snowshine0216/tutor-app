import type { Lesson } from '@tutor/shared';
import { ReadOwnerContext } from './ReadButton';
import { FollowUp } from './FollowUp';
import { reportExplanation } from './explain-taps';
import { NotesOnly } from './NotesOnly';
import { VideoHelp } from './VideoHelp';
import { FigureCard } from '../figure/FigureCard';
import type { useFigures } from '../figure/useFigures';
import { forwardLabel, QuestionCard, StepPanel, StudyLater, Toggles } from './ReadParts';
import type { ReadStep } from './steps';
import { makeGo, nextTarget, useReadState, useReadVoice, type ReadState, type ReadVoice } from './useReadAlong';

type Figures = ReturnType<typeof useFigures>;
type ViewProps = { lesson: Lesson; figures?: Figures; s: ReadState; v: ReadVoice };

const FigureSlot = ({ figures, slot }: { figures?: Figures; slot: ReadState['slot'] }) =>
  figures && slot ? <FigureCard slot={slot} onStage={(r) => figures.stage(slot, r)} onUpload={(f) => figures.upload(slot, f)} onMissing={() => figures.markMissing(slot)} /> : null;

const backFromStep = (lesson: Lesson, steps: readonly ReadStep[], index: number, move: (i: number) => void) => {
  const prev = steps[index - 1];
  move(index - 1);
  if (prev?.kind === 'meaning') reportExplanation(lesson.id, lesson.questions[prev.q].n);
};

const Step = ({ lesson, s, v }: ViewProps) => {
  const go = makeGo(lesson, s, v);
  const points = s.steps.filter((x) => x.kind === 'point').length;
  const busy = s.tutor.speech.state === 'loading' || v.chat.activity === 'thinking';
  return <StepPanel step={s.step} index={s.index} points={points} current={s.current} subject={lesson.subject} busy={busy}
    forward={forwardLabel(s.step, s.steps[s.index + 1])} next={nextTarget(s)} onBack={() => backFromStep(lesson, s.steps, s.index, v.move)} onGo={go}
    onExplain={() => reportExplanation(lesson.id, s.current.n)} />;
};

const followNext = ({ lesson, s, v }: ViewProps) => (n: number) => {
  const i = s.steps.findIndex(step => step.kind === 'question' && lesson.questions[step.q]?.n === n);
  if (i >= 0) makeGo(lesson, s, v)(i, 'next');
};

const Help = ({ lesson, s, v }: ViewProps) => <>
  {s.tutor.followup && <FollowUp id={lesson.id} n={s.current.n} order={s.orderedNs} chat={v.chat} onNext={followNext({ lesson, s, v })} auto={s.autoMode} figure={s.figureRef} figureWait={s.figureWait} />}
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

const QuestionsView = ({ lesson, focus = '', figures }: { lesson: Lesson; focus?: string; figures?: Figures }) => {
  const s = useReadState(lesson, focus, figures);
  const v = useReadVoice(lesson, s);
  return <ReadOwnerContext.Provider value={v.owner}>
    <ReadView lesson={lesson} figures={figures} s={s} v={v} />
  </ReadOwnerContext.Provider>;
};

export const ReadAlong = ({ lesson, focus = '', figures }: { lesson: Lesson; focus?: string; figures?: Figures }) => (
  lesson.questions.length === 0
    ? <NotesOnly lesson={lesson} />
    : <QuestionsView lesson={lesson} focus={focus} figures={figures} />
);
