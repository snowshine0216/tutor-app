// Original character: orange kitten with a pencil (ported from reference/prototype.html).
export type CatMood = 'idle' | 'talk' | 'think';

export const Cat = ({ mood = 'idle', label = '猫咪老师' }: { mood?: CatMood; label?: string }) => (
  <svg className={`cat ${mood === 'idle' ? '' : mood}`} viewBox="0 0 220 200" role="img" aria-label={label}>
    <ellipse cx="110" cy="196" rx="80" ry="8" fill="#000" opacity=".12" />
    <path d="M38 88 L52 18 L98 56 Z" fill="#f28a2e" /><path d="M50 74 L58 36 L84 58 Z" fill="#ffb3c4" />
    <path d="M182 88 L168 18 L122 56 Z" fill="#f28a2e" /><path d="M170 74 L162 36 L136 58 Z" fill="#ffb3c4" />
    <g transform="rotate(28 176 40)">
      <rect x="168" y="6" width="12" height="62" rx="2" fill="#ffcf33" /><rect x="168" y="6" width="12" height="10" fill="#ff8fa8" />
      <path d="M168 68 L174 82 L180 68 Z" fill="#f4d7a8" /><path d="M172 76 L174 82 L176 76 Z" fill="#2a241d" />
    </g>
    <ellipse cx="110" cy="116" rx="84" ry="72" fill="#ff9f43" />
    <ellipse cx="96" cy="110" rx="62" ry="52" fill="#ffb36b" opacity=".45" />
    <path d="M100 48 q10 14 0 26 M112 46 q10 14 0 28 M124 50 q8 12 0 22" stroke="#e07824" strokeWidth="5" fill="none" strokeLinecap="round" />
    <ellipse cx="110" cy="146" rx="42" ry="30" fill="#fff4e3" />
    <ellipse cx="62" cy="136" rx="13" ry="8" fill="#ff7d95" opacity=".45" /><ellipse cx="158" cy="136" rx="13" ry="8" fill="#ff7d95" opacity=".45" />
    <g className="eyes">
      <ellipse cx="80" cy="110" rx="14" ry="16" fill="#2a1d14" /><circle cx="85" cy="104" r="5" fill="#fff" /><circle cx="76" cy="116" r="2.4" fill="#fff" />
      <ellipse cx="140" cy="110" rx="14" ry="16" fill="#2a1d14" /><circle cx="145" cy="104" r="5" fill="#fff" /><circle cx="136" cy="116" r="2.4" fill="#fff" />
    </g>
    <path d="M103 130 h14 l-7 8 Z" fill="#ff6b8a" stroke="#d94d6c" strokeWidth="2" strokeLinejoin="round" />
    <path className="mc" d="M96 146 q7 8 14 0 q7 8 14 0" stroke="#5a3a22" strokeWidth="3" fill="none" strokeLinecap="round" />
    <path className="mo" d="M98 144 h24 q0 18 -12 18 q-12 0 -12 -18 Z" fill="#a8324a" />
    <g stroke="#5a3a22" strokeWidth="2.4" strokeLinecap="round" opacity=".7">
      <path d="M66 146 l-34 -6" /><path d="M66 152 l-34 4" /><path d="M154 146 l34 -6" /><path d="M154 152 l34 4" />
    </g>
    <g className="dots" fill="var(--ink)"><circle cx="196" cy="100" r="6" /><circle cx="208" cy="82" r="5" /><circle cx="214" cy="64" r="4" /></g>
  </svg>
);
