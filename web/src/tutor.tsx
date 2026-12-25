// The cat + speech bubble, shared by every page. Spoken lines use Doubao read-aloud (or the browser voice, per Settings).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getSettings, type Settings } from './api';
import type { CatMood } from './components/Cat';
import { t, type Lang } from './i18n';
import { readAloud } from './voice/playback';
import type { ReadAloud } from './voice/reader';
import type { Speech } from './components/ListenButton';

type SayOpts = { speak?: boolean; lang?: Lang; key?: string; onComplete?: () => void }; // key: which listen button asked (D33)
export type Tutor = {
  lang: Lang; tutorName: string; childName: string; bubble: string; mood: CatMood; speech: Speech;
  say: (text: string, opts?: SayOpts) => void; stopSpeech: () => void; think: (on: boolean) => void; talk: (on: boolean) => void;
  applySettings: (s: Settings) => void; // hot reload after the parent saves Settings
};

const TutorCtx = createContext<Tutor | null>(null);

export const TutorProvider = ({ children }: { children: ReactNode }) => {
  const [prefs, setPrefs] = useState({ lang: 'zh' as Lang, tutorName: '喵老师', childName: '', readAloud: 'doubao' as ReadAloud });
  const [bubble, setBubble] = useState('');
  const [mood, setMood] = useState<CatMood>('idle');
  const [speech, setSpeech] = useState<Speech>({ key: '', state: 'idle' });

  const preparing = useRef(false);
  const applySettings = useCallback((s: Settings) => setPrefs({ lang: s.uiLang, tutorName: s.tutorName, childName: s.childName, readAloud: s.readAloud }), []);
  useEffect(() => { getSettings().then(({ settings }) => applySettings(settings)).catch(() => undefined); }, [applySettings]);

  const hello = useMemo(() => {
    const name = prefs.childName ? (prefs.lang === 'en' ? `${prefs.childName}! ` : `${prefs.childName}，`) : '';
    return name + t(prefs.lang, 'hello', { t: prefs.tutorName });
  }, [prefs]);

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
      (outcome) => { if (outcome === 'completed') opts.onComplete?.(); },
      () => setBubble(t(prefs.lang, 'noSound')),
    );
  }, [prefs.lang, prefs.readAloud]);
  const think = useCallback((on: boolean) => setMood(on ? 'think' : 'idle'), []);
  const talk = useCallback((on: boolean) => setMood(on ? 'talk' : 'idle'), []);

  const value = useMemo<Tutor>(() => ({ ...prefs, bubble: bubble || hello, mood, speech, say, stopSpeech, think, talk, applySettings }), [prefs, bubble, hello, mood, speech, say, stopSpeech, think, talk, applySettings]);
  return <TutorCtx.Provider value={value}>{children}</TutorCtx.Provider>;
};

export const useTutor = (): Tutor => {
  const v = useContext(TutorCtx);
  if (!v) throw new Error('useTutor outside TutorProvider');
  return v;
};
