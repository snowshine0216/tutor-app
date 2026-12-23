// These are utterance shapes, not verdicts: the current prompt decides whether Yes/No is an action or an answer.
export const AFFIRMATION = /^(?:yes|yeah|yep|yup|ok|okay|sure|got it|i understand|understand|next|next one|go on|好|好的|要|行|嗯|对|是的|懂了|明白了|明白|知道了|继续|下一题|可以)(?:[，,\s]*(?:please|next(?: one)?|请继续))?[.!。！？\s]*$/i;
export const DECLINE = /^(?:no|nope|not yet|wait|nah|不|不是|不要|不用|不对|等一下|先不做|先不要)(?:[，,\s]*(?:thanks|thank you|please))?[.!。！？\s]*$/i;
export const REREAD = /^(?:please\s+)?(?:repeat(?:\s+(?:it|that|the question))?|(?:read|say)(?:\s+(?:it|that|the question))?\s+again)(?:[，,\s]+please)?[.!。！？\s]*$|^(?:请)?(?:再读(?:一遍|一次)?|重读(?:一遍|一次)?|再说一遍)(?:这题)?[.!。！？\s]*$/i;
// A skip on its own, and the bare words that are a command when spoken to an open question.
export const CLEAR_SKIP = /^(?:(?:耶|好|嗯|那|走吧|继续)[，,\s]*)*(?:下一题|换下一题|跳过|跳过这题|next|next one|skip|go to the next one)(?:[，,\s]*(?:下一题|next|next one))*[.!。！？\s]*$/i;
export const COMMANDS = [CLEAR_SKIP, AFFIRMATION, DECLINE] as const;
