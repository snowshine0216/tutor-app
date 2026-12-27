export type VideoTask = { taskId: string; status: string; url?: string; estimateCny: number };
export type VideoAvailability = { available: boolean; enabled: boolean; missing?: string; estimateCny: number };

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(path, init);
  if (!response.ok) throw new Error('视频服务暂时用不了，可以先继续学。');
  return response.json() as Promise<T>;
};
export const videoAvailable = () => request<VideoAvailability>('/api/video/status');
export const startVideo = (topic: string) => request<VideoTask>('/api/video', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic: topic.slice(0, 600) }),
});
export const getVideo = (taskId: string) => request<VideoTask>('/api/video/' + encodeURIComponent(taskId));
export const pendingVideo = (task: VideoTask | null) => Boolean(task && ['PENDING', 'RUNNING'].includes(task.status));
export const videoMessage = (task: VideoTask | null, followup = true) => {
  if (!task) return '';
  if (pendingVideo(task)) return `小演示正在制作，可能要等几分钟。我们可以先接着${followup ? '聊' : '学'}。`;
  if (task.status === 'SUCCEEDED') return '演示做好了，点播放看看。看完说说你看到了什么？';
  return '这次演示没做好。我们可以继续用实物试一试。';
};
