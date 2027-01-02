// The cat + speech bubble, shared by every page. Spoken lines use Doubao read-aloud (or the browser voice, per Settings).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_GRADE } from '@tutor/shared';
import { getSettings, type Settings } from './api';
import type { CatMood } from './components/Cat';
import { t, type Lang } from './i18n';
import { readAloud } from './voice/playback';
import type { ReadAloud } from './voice/reader';
import { settleCarry } from './voice/settle-carry';
import type { Speech } from './components/ListenButton';

type SayOpts = { speak?: boolean; lang?: Lang; key?: string; onComplete?: () => void; onSettled?: () => void }; // key: which listen button asked (D33)
export type Tutor = {
  lang: Lang; tutorName: string; childName: string; grade: string; bubble: string; mood: CatMood; speech: Speech;
  clearBubble: (expected: string) => void;
  say: (text: string, opts?: SayOpts) => void; stopSpeech: () => void; think: (on: boolean) => void; talk: (on: boolean) => void;
  pushToTalk: boolean; // default true before settings resolve so UI never flashes always-on mode
  diaryMedia: boolean | undefined; // undefined while the initial settings request is pending
  applySettings: (s: Partial<Settings>) => void; // hot reload after the parent saves Settings
};

const TutorCtx = createContext<Tutor | null>(null);

const useInitialSettings = (applySettings: Tutor['applySettings']) => {
  const [diaryMedia, setDiaryMedia] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    let active = true;
    void getSettings().then(({ settings, diaryMedia: dm }) => {
      if (!active) return;
      applySettings(settings);
      setDiaryMedia(dm?.enabled === true);
    }).catch(() => { if (active) setDiaryMedia(false); });
    return () => { active = false; };
  }, [applySettings]);
  return diaryMedia;
};

type Prefs = { lang: Lang; tutorName: string; childName: string; readAloud: ReadAloud; grade: string; pushToTalk: boolean };
const mergePrefs = (prev: Prefs, s: Partial<Settings>): Prefs => ({
  lang: s.uiLang ?? prev.lang, tutorName: s.tutorName ?? prev.tutorName,
  childName: s.childName ?? prev.childName, readAloud: s.readAloud ?? prev.readAloud,
  grade: s.grade ?? prev.grade, pushToTalk: s.pushToTalk ?? prev.pushToTalk,
});
const greeting = ({ lang, childName, tutorName }: Pick<Tutor, 'lang' | 'childName' | 'tutorName'>) => {
  const name = childName ? (lang === 'en' ? `${childName}! ` : `${childName}，`) : '';
  return name + t(lang, 'hello', { t: tutorName });
};

const carry = settleCarry();
const outcomeOf = ({ onComplete, onSettled }: SayOpts) => {
  const settle = carry(onSettled);
  return (outcome: 'completed' | 'cancelled' | 'error') => { if (outcome === 'completed') onComplete?.(); settle(outcome); };
};

export const TutorProvider = ({ children }: { children: ReactNode }) => {
  const [prefs, setPrefs] = useState<Prefs>({ lang: 'zh', tutorName: '喵老师', childName: '', readAloud: 'doubao', grade: DEFAULT_GRADE, pushToTalk: true });
  const [bubble, setBubble] = useState('');
  const [mood, setMood] = useState<CatMood>('idle');
  const [speech, setSpeech] = useState<Speech>({ key: '', state: 'idle' });

  const preparing = useRef(false);
  const applySettings = useCallback((s: Partial<Settings>) => setPrefs((prev) => mergePrefs(prev, s)), []);
  const diaryMedia = useInitialSettings(applySettings);

  const hello = greeting(prefs);

  const stopSpeech = useCallback(() => {
    preparing.current = false;
    readAloud('', prefs.lang, prefs.readAloud, () => undefined, () => undefined);
    setMood('idle');
    setSpeech({ key: '', state: 'idle' });
  }, [prefs.lang, prefs.readAloud]);

  const say = useCallback((text: string, opts: SayOpts = {}) => {
    if (opts.speak && preparing.current) return;
    setBubble(text);
    if (!opts.speak || !text) return;
    preparing.current = true;
    const key = opts.key ?? '';
    const lang = opts.lang ?? prefs.lang;
    readAloud(
      text, lang, prefs.readAloud,
      () => setMood('talk'), () => setMood('idle'),
      (state) => { preparing.current = state === 'loading'; setSpeech({ key, state }); },
      outcomeOf(opts),
      () => setBubble(t(prefs.lang, 'noSound')),
    );
  }, [prefs.lang, prefs.readAloud]);
  const clearBubble = useCallback((expected: string) => setBubble((text) => text === expected ? '' : text), []);
  const think = useCallback((on: boolean) => setMood(on ? 'think' : 'idle'), []);
  const talk = useCallback((on: boolean) => setMood(on ? 'talk' : 'idle'), []);

  const value = useMemo<Tutor>(() => ({ ...prefs, diaryMedia, bubble: bubble || hello, mood, speech, say, clearBubble, stopSpeech, think, talk, applySettings }), [prefs, diaryMedia, bubble, hello, mood, speech, say, clearBubble, stopSpeech, think, talk, applySettings]);
  return <TutorCtx.Provider value={value}>{children}</TutorCtx.Provider>;
};

export const useDiaryMediaOn = () => useContext(TutorCtx)?.diaryMedia === true;
export const useTutor = (): Tutor => {
  const v = useContext(TutorCtx);
  if (!v) throw new Error('useTutor outside TutorProvider');
  return v;
};
