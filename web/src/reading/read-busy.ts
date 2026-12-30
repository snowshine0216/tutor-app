import type { Speech } from '../components/ListenButton';

export const pageBusy = (speech: Speech, activity?: string) =>
  (speech.state === 'loading' && Boolean(speech.key)) || activity === 'thinking';
