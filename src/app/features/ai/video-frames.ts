import { downscaleDims, frameTimes } from '../../core/utils/ai-room.utils';

/** أكبر فيديو نقبله (يُعالج على الجهاز فقط ولا يُرفع). */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024;

/**
 * يستخرج إطارات من فيديو القاعة على الجهاز (video + Canvas) ويعيدها JPEG مصغّرة.
 * الفيديو لا يُرسل لأي خادم: النموذج يرى الإطارات فقط.
 */
export function extractVideoFrames(file: File, count = 4, max = 1024): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    const frames: string[] = [];
    let times: number[] = [];
    let settled = false;

    function done(err?: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      if (err) reject(err);
      else resolve(frames);
    }

    function grab(): void {
      if (settled) return;
      const { w, h } = downscaleDims(video.videoWidth, video.videoHeight, max);
      if (!w || !h) return done(new Error('VIDEO'));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')!.drawImage(video, 0, 0, w, h);
      frames.push(canvas.toDataURL('image/jpeg', 0.85));
      if (frames.length < times.length) video.currentTime = times[frames.length];
      else done();
    }

    // فيديو تالف أو ترميز لا يدعمه المتصفح قد لا يطلق أي حدث.
    const timer = setTimeout(() => done(new Error('VIDEO')), 20_000);
    video.onloadedmetadata = () => {
      times = frameTimes(video.duration, count);
      // الانتقال إلى 0 والفيديو عند 0 قد لا يطلق seeked.
      if (times[0] <= 0) video.onloadeddata = grab;
      else video.currentTime = times[0];
    };
    video.onseeked = grab;
    video.onerror = () => done(new Error('VIDEO'));
    video.src = url;
  });
}
