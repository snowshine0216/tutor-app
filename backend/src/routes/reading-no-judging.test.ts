import { expect, it } from 'vitest';
import { done, setup } from './learning-support';

const page = { subject: 'english', questions: [
  { kind: 'fill', sentence: 'Write the missing letter. cu_.', answer: 'p', evidence: 'cup', meaning: '补全单词。', prompt: '请补字母？' },
  { kind: 'fill', sentence: 'What do you taste with? I taste with my ___.', answer: 'tongue', meaning: '这题在问你用什么尝味道。', prompt: '你想填什么？' },
  { kind: 'choose', sentence: 'Choose the matching phrase.', options: ['a. How do you do?', 'b. Fine, thanks!'],
    answer: 'b. Fine, thanks!', meaning: '选对应的句子。', prompt: '应该选哪句？' },
] };

it('the photo prompt carries the question she asked to read', { meta: { guards: ['R373.11'] } }, async () => {
  const h = await setup([JSON.stringify(page)]);
  await h.post('/api/read', { image: 'synthetic', focus: '第1题' });
  expect(h.provider.calls[0].prompt).toContain('第1题');
  await done(h.app, h.db);
});
