import { RoomPlacement } from '../../core/utils/ai-room.utils';

/**
 * صورة «بعد» قابلة للتنزيل: الصورة الأصلية مع علامة مرقّمة واسم كل قطعة في موضعها.
 * الألوان ثابتة هنا لأن الصورة تُحفظ خارج الثيم.
 */
export function renderAfterImage(src: string, placements: RoomPlacement[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      const r = Math.max(12, Math.round(canvas.width / 60));
      ctx.font = `600 ${Math.round(r * 0.9)}px system-ui, sans-serif`;
      ctx.textBaseline = 'middle';
      placements.forEach((p, i) => {
        const x = p.x * canvas.width;
        const y = p.y * canvas.height;
        // اسم القطعة في شريط تحت العلامة
        const label = `${p.item} × ${p.quantity}`;
        const tw = ctx.measureText(label).width;
        const lx = Math.min(Math.max(4, x - tw / 2 - 8), canvas.width - tw - 20);
        const ly = Math.min(y + r + 4, canvas.height - r * 1.6 - 4);
        ctx.fillStyle = 'rgba(76, 32, 48, 0.88)';
        ctx.beginPath();
        ctx.roundRect(lx, ly, tw + 16, r * 1.6, 8);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText(label, lx + 8, ly + r * 0.8);
        // العلامة المرقّمة
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#4c2030';
        ctx.fill();
        ctx.lineWidth = Math.max(2, r / 5);
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(String(i + 1), x, y);
      });
      resolve(canvas.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => reject(new Error('IMAGE'));
    img.src = src;
  });
}
