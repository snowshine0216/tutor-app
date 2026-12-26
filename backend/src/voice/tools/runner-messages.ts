// Static Chinese reply strings for voice tools (runner.ts).
export const VIDEO_OFF = '家长没有打开“视频小演示”，现在不能做视频。可以用积木或手指来演示。';

export const WRITING_NEXT = {
  hanzi: '屏幕上正在播放笔顺动画。跟着动画一笔一笔讲：先说是什么结构、什么偏旁，再说先写哪部分，最后组一个词。这是她在提问，不要判断对错。',
  word: '屏幕上显示了这个单词。慢慢读两三遍，再一个音一个音地读，请她跟着读。这是她在提问，不要判断对错。',
};

// D29: a question she asks is never graded or saved.
export const NOT_AN_ANSWER = {
  not_an_answer: true,
  next: '她是在提问，不是在回答。先回答她的问题（讲题意、读音或写法），不要判断对错，也不要记录；讲完再请她自己回答这道题。',
};

export const NO_PHOTO: Record<string, string> = {
  cancelled: '她还没有拍照片。问问她要不要现在拍，准备好了再调用 check_homework。',
  timeout: '等了很久没有收到照片。问问她是不是还要检查作业。',
  superseded: '这次调用已经被后面一次 check_homework 代替了，不用回应它。',
};
