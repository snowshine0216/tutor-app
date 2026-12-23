// C2: the browser never holds a key or calls a model provider directly, and no key-like literal is committed.
import { isCode, isTest, matchLines, type Check } from './types';

const WEB_FORBIDDEN = /process\.env|_API_KEY|Authorization['"]?\s*:\s*['"`]Bearer|api\.deepseek\.com|dashscope|openspeech\.bytedance\.com/;
const KEY_LITERAL = /\bsk-[A-Za-z0-9]{20,}/;

const inWeb = (path: string) => path.startsWith('web/src/') && isCode(path) && !isTest(path);

export const webSecretsCheck: Check = {
  id: 'C2', guards: ['R17.2'],
  title: 'No keys or provider calls in web/src; no key-like literals anywhere',
  run: (files) => [
    ...files.filter((f) => inWeb(f.path)).flatMap((f) => matchLines('C2', f, WEB_FORBIDDEN,
      'the web app talks only to our backend (/api, /ws); keys and provider URLs live in backend/src/config.ts')),
    ...files.flatMap((f) => matchLines('C2', f, KEY_LITERAL,
      'remove the key-like literal; real keys belong in .env (git-ignored) and are read via backend/src/config.ts')),
  ],
};
