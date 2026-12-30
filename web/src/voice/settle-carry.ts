type Outcome = 'completed' | 'cancelled' | 'error';

// A tutor line cut off by 读题目 has not told the talk that it is over. The reading that replaced it does so when it ends,
// or the talk would wait in silence with the microphone open. A newer tutor line replaces what is owed.
export const settleCarry = () => {
  let owed: (() => void) | undefined;
  return (onSettled?: () => void) => (outcome: Outcome) => {
    if (outcome === 'cancelled') { owed = onSettled ?? owed; return; }
    const settle = onSettled ?? owed;
    owed = undefined;
    settle?.();
  };
};
