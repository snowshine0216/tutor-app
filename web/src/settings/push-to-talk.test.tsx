import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PushToTalkSection } from './PushToTalkSection';

describe('PushToTalkSection (T176 FLAG)', () => {
  it('renders the 按住说话 toggle with description and checked state', () => {
    const onToggle = vi.fn();
    const html = renderToStaticMarkup(<PushToTalkSection checked onToggle={onToggle} />);
    expect(html).toContain('按住说话');
    expect(html).toContain('打开后，在检查作业讲题和拍照读题里按住按钮说话、松开发送，也可以直接打字。讲题时麦克风会保持就绪，只有按住期间说的话会被发送；关闭后恢复持续收音。');
    expect(html).toContain('checked=""');

    const offHtml = renderToStaticMarkup(<PushToTalkSection checked={false} onToggle={onToggle} />);
    expect(offHtml).not.toContain('checked=""');
  });
});
