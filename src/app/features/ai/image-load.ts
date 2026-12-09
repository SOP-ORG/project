import { downscaleDims } from '../../core/utils/ai-room.utils';

/**
 * يقرأ ملف صورة ويصغّره على Canvas إلى max بكسل كحد أقصى (أطول ضلع)، ويعيد data URL بصيغة JPEG.
 * الصور الكبيرة تجعل نموذج الرؤية بطيئاً جداً.
 */
export function loadAndDownscale(file: File, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const { w, h } = downscaleDims(img.naturalWidth, img.naturalHeight, max);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('IMAGE'));
    };
    img.src = url;
  });
}
