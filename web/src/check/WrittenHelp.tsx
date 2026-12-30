import { useEffect, useRef, useState } from 'react';
import type { GradedItem, Subject } from '@tutor/shared';
import { t, type Lang } from '../i18n';
import { useTutor } from '../tutor';
import { ListenButton, listenState } from '../components/ListenButton';
import { VideoHelp } from '../reading/VideoHelp';
import { teachingSteps } from './steps';

type Props = { it: GradedItem; subject: Subject; lang: Lang; index: number };

const useWritten = ({ it, lang, subject, index }: Props) => {
  const { say, speech, stopSpeech } = useTutor();
  const main = subject === 'english' ? 'en' : lang;
  const [shown, setShown] = useState({ lang: main, step: 0 });
  const started = useRef(false);
  const key = (l: Lang) => `written:${index}:${l}`;
  const open = (l: Lang, n = 0) => {
    setShown({ lang: l, step: n });
    const line = teachingSteps(it, l)[n];
    if (line) { stopSpeech(); say(line, { speak: true, lang: l, key: key(l) }); }
  };
  useEffect(() => { if (!started.current) { started.current = true; open(main); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const listen = (l: Lang, label: string) => <ListenButton state={listenState(speech, key(l))}
    label={label} loading={t(lang, 'preparing')} playing={t(lang, 'speaking')} onClick={() => open(l)} />;
  return { ...shown, steps: teachingSteps(it, shown.lang), listen, open, main };
};

export const WrittenHelp = (props: Props) => {
  const { lang, subject, it } = props;
  const { listen, main, steps, step, open, lang: spoken } = useWritten(props);
  return <>
    <div className="row">{steps.length > 0 && listen(main, t(lang, 'listen'))}{steps.length > 0 && subject === 'english' && listen('zh', t(lang, 'listenZh'))}</div>
    <div className="ex">
      {steps[step] || '这次没拿到讲解。我们可以先看答案。'}
      <div className="row">
        {step > 0 && <button className="btn sm" onClick={() => open(spoken, step - 1)}>上一步</button>}
        {step + 1 < steps.length && <button className="btn sm" onClick={() => open(spoken, step + 1)}>我试过了，下一步</button>}
      </div>
    </div>
    <VideoHelp topic={it.question} />
  </>;
};
