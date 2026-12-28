import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { Entry } from '@tutor/shared';
import type { AttemptRow } from '../api';
import { KeepProvider } from '../keep';
import { WorksheetOptions } from './WorksheetOptions';
import { WorksheetPhotosField } from './WorksheetPhotosField';

const entry: Entry = { id: 1, subject: 'math', topic: '凑十法', note: '', pitfalls: '', learnedOn: '2026-12-01', state: 'review', updated: 1 };
const mistakeRow = (id: string, question: string, url?: string): AttemptRow => ({
  id, ts: 1, day: '2026-12-28', source: 'homework', subject: 'math', skill: '加法',
  question, student: '1', correct: '2', right: false, err: 'careless',
  ...(url ? { photo: { url } } : {}),
});

describe('T158 WorksheetOptions & WorksheetPhotosField rendering', () => {
  it('shows 参考图片 group only for chosen questions, never for 知识库 topics', { meta: { guards: ['R395.9'] } }, () => {
    const fromTopics = renderToStaticMarkup(
      <MemoryRouter><KeepProvider><WorksheetOptions entries={[entry]} close={() => undefined} /></KeepProvider></MemoryRouter>,
    );
    expect(fromTopics).not.toContain('参考图片（可选，最多 6 张）');

    const fromMistakes = renderToStaticMarkup(
      <MemoryRouter><KeepProvider><WorksheetOptions mistakes={[mistakeRow('a1', '8 + 5 =', '/api/photos/p1.jpg'), mistakeRow('a2', '9 + 4 =', '/api/photos/p1.jpg')]} close={() => undefined} /></KeepProvider></MemoryRouter>,
    );
    expect(fromMistakes).toContain('参考图片（可选，最多 6 张）');
    expect(fromMistakes).toContain('拍照');
    expect(fromMistakes).toContain('从相册选');
    expect(fromMistakes).toContain('multiple=""');
    expect(fromMistakes).toContain('capture="environment"');
    // Shared page appears once, initially unticked.
    expect(fromMistakes.match(/src="\/api\/photos\/p1\.jpg"/g)).toHaveLength(1);
    expect(fromMistakes).not.toContain('会用看图的模型');
  });

  it('shows 移除, 最多 6 张。, model notice, and unreadable error in WorksheetPhotosField', { meta: { guards: ['R395.9'] } }, () => {
    const uploads = Array.from({ length: 5 }, (_, i) => ({ id: `u${i}`, dataUrl: `data:image/jpeg;base64,img${i}`, base64: `img${i}` }));
    const html = renderToStaticMarkup(
      <WorksheetPhotosField
        groups={[{ url: '/api/photos/p1.jpg', attemptId: 'a1', labels: ['8 + 5 ='] }, { url: '/api/photos/p2.jpg', attemptId: 'a2', labels: ['9 + 4 ='] }]}
        tickedUrls={['/api/photos/p1.jpg']}
        uploads={uploads}
        modelName="Qwen 3.8 Flash"
        error="这张照片打不开，换一张试试。"
        onToggle={() => undefined}
        onFiles={() => undefined}
        onRemove={() => undefined}
      />,
    );
    expect(html).toContain('最多 6 张。');
    expect(html).toContain('会用看图的模型（Qwen 3.8 Flash）来出题。');
    expect(html).toContain('这张照片打不开，换一张试试。');
    expect(html).toContain('移除');
    expect(html).toContain('disabled=""');
  });
});
