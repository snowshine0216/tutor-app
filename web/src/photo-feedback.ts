import { useEffect, useState } from 'react';
import { ApiError } from './api';

const RETAKE = '照片有点模糊，请拍近一点再试。';
const TIMEOUT = '识别超时了，请稍等一下再试。';

export const photoErrorText = (error: unknown): string => {
  if (error instanceof TypeError) return '连不上服务器，请检查网络连接后重试。';
  if (error instanceof DOMException && error.name === 'TimeoutError') return TIMEOUT;
  if (!(error instanceof ApiError)) return '喵老师这次没能开始识别，请再试一次。';
  switch (error.body.code) {
    case 'unreadable': return RETAKE;
    case 'no_items': return '照片里没找到完整的题目，请把题目拍全再试。';
    case 'bad_reply': return '喵老师这次没读好，照片没问题，请再试一次';
    case 'timeout': return TIMEOUT;
    case 'provider_error': return '识别服务暂时忙不过来，请稍后再试。';
    case 'provider_unavailable':
      return `识别服务还没设置好，请家长检查${error.body.missing ? ` ${error.body.missing}` : '模型设置'}。`;
    default: return '识别遇到了一点问题，请稍后再试。';
  }
};

export const usePhotoProgress = (status: string): string => {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!status) return;
    const timer = setTimeout(() => setSlow(true), 15_000);
    return () => clearTimeout(timer);
  }, [status]);
  return status && slow ? `${status} 整页题目可能需要一分钟左右。` : status;
};
