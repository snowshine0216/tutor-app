// Scripted HappyWan transport for the fake-mode server: a task is created and stays PENDING, so no clip URL is
// ever fetched. Nothing leaves the machine.
export const QA_VIDEO_WORKSPACE = 'qa-fake-workspace';

export const scriptedVideoFetch: typeof fetch = async (url) => {
  const isCreate = String(url).endsWith('/video-synthesis');
  return Response.json({ output: { ...(isCreate ? { task_id: 'qa-video-1' } : {}), task_status: 'PENDING' } });
};
