type Speaker = {
  stopSpeech?: () => void;
  say: (text: string, opts?: { speak?: boolean; lang?: 'zh' | 'en'; key?: string; onComplete?: () => void }) => void;
};

export const tapListen = (tutor: Speaker, text: string, opts: { speak?: boolean; lang?: 'zh' | 'en'; key?: string; onComplete?: () => void }) => {
  tutor.stopSpeech?.();
  tutor.say(text, opts);
};
