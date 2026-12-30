import { useEffect, useRef, useState } from 'react';
import { getVideo, pendingVideo, startVideo, videoAvailable, videoMessage, type VideoAvailability, type VideoTask } from './video';
import { useFollowupOn } from '../tutor';
import './video.css';

type Props = { topic: string; started?: VideoTask; initialAvailability?: VideoAvailability; enabledOverride?: boolean; paused?: boolean };

export const pauseVideoOnHide = (paused: boolean | undefined, el: HTMLVideoElement | null) => {
  if (paused) el?.pause();
};

const usePauseVideo = (paused: boolean | undefined) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => { pauseVideoOnHide(paused, videoRef.current); }, [paused]);
  return videoRef;
};

const useVideoAvailability = (initial?: VideoAvailability) => {
  const [availability, setAvailability] = useState<VideoAvailability | null>(initial ?? null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    videoAvailable().then(value => { if (active) setAvailability(value); })
      .catch(() => { if (active) setError('视频服务暂时用不了，可以先继续学。'); });
    return () => { active = false; };
  }, []);
  return { availability, error, setError };
};

const VideoStatus = ({ task }: { task: VideoTask }) => <p role="status">{videoMessage(task, useFollowupOn())}</p>;

// B2: the priced button exists only while the parent's 视频小演示 toggle is on; a clip the voice tutor started is always shown.
export const VideoHelp = ({ topic, started, initialAvailability, enabledOverride, paused }: Props) => {
  const { availability, error, setError } = useVideoAvailability(initialAvailability);
  const [task, setTask] = useState<VideoTask | null>(started ?? null);
  const [busy, setBusy] = useState(false);
  const [poll, setPoll] = useState(0);
  const generation = useRef(0);
  const videoRef = usePauseVideo(paused);
  useEffect(() => {
    generation.current += 1;
    setTask(started ?? null); setBusy(false); setError('');
    return () => { generation.current += 1; };
  }, [topic, started]);
  useEffect(() => {
    if (!task || !pendingVideo(task)) return;
    let active = true;
    const timer = setTimeout(() => {
      getVideo(task.taskId).then(value => { if (active) { setTask(value); setError(''); } })
        .catch(() => { if (active) setError('暂时查不到视频。可以先继续学，稍后再查看。'); });
    }, 15_000);
    return () => { active = false; clearTimeout(timer); };
  }, [task, poll]);
  const make = async () => {
    const mine = generation.current;
    setBusy(true); setError('');
    try { const value = await startVideo(topic); if (mine === generation.current) setTask(value); }
    catch (e) { if (mine === generation.current) setError((e as Error).message); }
    finally { if (mine === generation.current) setBusy(false); }
  };
  const enabled = enabledOverride ?? availability?.enabled ?? false;
  if (!task && !enabled) return null;
  return (
    <aside className="video-help" aria-label="可选的小演示">
      {!started && <button className="btn sm" disabled={!topic.trim() || !availability?.available || busy || Boolean(task && pendingVideo(task))}
        onClick={() => void make()}>生成 5 秒小演示 · 约 ¥{(availability?.estimateCny ?? 1.5).toFixed(2)}</button>}
      {!started && <p className="note">请家长一起点。最低清晰度 480P，生成需要等一会儿。</p>}
      {availability && !availability.available && !started && <details>
        <summary>给家长的设置说明</summary>
        <p className="note">在服务器的 .env 中配置 {availability.missing}，再重新启动服务。视频使用北京的百炼业务空间。</p>
      </details>}
      {task && <VideoStatus task={task} />}
      {task?.status === 'SUCCEEDED' && task.url && <video ref={videoRef} controls playsInline preload="metadata" src={task.url} aria-label="五秒教学小演示" />}
      {error && <p className="note" role="alert">{error}</p>}
      {error && task && pendingVideo(task) && <button className="btn sm" onClick={() => { setError(''); setPoll(n => n + 1); }}>稍后再查看</button>}
    </aside>
  );
};
