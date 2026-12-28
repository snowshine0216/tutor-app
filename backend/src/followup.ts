import type { Config } from './config';

export type FollowupSession = 'talk' | 'reading';

// Permission for the session's purpose. Both current kinds are follow-up chats.
export const allowsFollowup = (config: Config, session: FollowupSession): boolean => {
  switch (session) {
    case 'talk':
    case 'reading':
      return config.followupEnabled;
  }
};
