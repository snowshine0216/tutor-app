// Direct speech can be dropped when a provider cancellation races the end of ASR.
// Wait for the first audio frame, not an acknowledgement of the canceled response.
export const directSpeech = (warn: () => void) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => { clearTimeout(timer); timer = undefined; };
  const start = (say: () => void) => {
    cancel();
    timer = setTimeout(() => {
      timer = setTimeout(warn, 3000);
      say();
    }, 3000);
    say();
  };
  return { start, cancel };
};
