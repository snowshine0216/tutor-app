// The cat + speech bubble, shared by every page. Speech uses the browser until the Talk session (T19) exists.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getSettings, type Settings } from './api';
import type { CatMood } from './components/Cat';
import { t, type Lang } from './i18n';

type SayOpts = { speak?: boolean; lang?: Lang };
export type Tutor = {
  lang: Lang; tutorName: string; childName: string; bubble: string; mood: CatMood;
  say: (text: string, opts?: SayOpts) => void; think: (on: boolean) => void;
  applySettings: (s: Settings) => void; // hot reload after the parent saves Settings
};

const TutorCtx = createContext<Tutor | null>(null);

const speak = (text: string, lang: Lang, onStart: () => void, onEnd: () => void) => {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth || !text) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text.slice(0, 1500));
  u.lang = lang === 'en' ? 'en-US' : 'zh-CN';
  u.rate = 0.9;
  u.onstart = onStart;
  u.onend = onEnd;
  u.onerror = onEnd;
  synth.speak(u);
};

export const TutorProvider = ({ children }: { children: ReactNode }) => {
  const [prefs, setPrefs] = useState({ lang: 'zh' as Lang, tutorName: '喵老师', childName: '' });
  const [bubble, setBubble] = useState('');
  const [mood, setMood] = useState<CatMood>('idle');

  const applySettings = useCallback((s: Settings) => setPrefs({ lang: s.uiLang, tutorName: s.tutorName, childName: s.childName }), []);
  useEffect(() => { getSettings().then(({ settings }) => applySettings(settings)).catch(() => undefined); }, [applySettings]);

  const hello = useMemo(() => {
    const name = prefs.childName ? (prefs.lang === 'en' ? `${prefs.childName}! ` : `${prefs.childName}，`) : '';
    return name + t(prefs.lang, 'hello', { t: prefs.tutorName });
  }, [prefs]);

  const say = useCallback((text: string, opts: SayOpts = {}) => {
    setBubble(text);
    if (opts.speak) speak(text, opts.lang ?? prefs.lang, () => setMood('talk'), () => setMood('idle'));
  }, [prefs.lang]);
  const think = useCallback((on: boolean) => setMood(on ? 'think' : 'idle'), []);

  const value = useMemo<Tutor>(() => ({ ...prefs, bubble: bubble || hello, mood, say, think, applySettings }), [prefs, bubble, hello, mood, say, think, applySettings]);
  return <TutorCtx.Provider value={value}>{children}</TutorCtx.Provider>;
};

export const useTutor = (): Tutor => {
  const v = useContext(TutorCtx);
  if (!v) throw new Error('useTutor outside TutorProvider');
  return v;
};
