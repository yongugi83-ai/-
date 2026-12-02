/**
 * Client-side JPEG image compressor so smartphone photos remain crisp yet
 * lightweight enough to store safely inside Firestore documents (< 180 KB).
 */
export async function compressImageFileToDataUrl(
  file: File,
  options?: { maxDimension?: number; maxChars?: number }
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('이미지 파일(JPG, PNG 등)만 첨부할 수 있습니다.');
  }

  const maxDim = options?.maxDimension ?? 840;
  const maxChars = options?.maxChars ?? 180_000;

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('이미지를 읽을 수 없습니다.'));
      }
    };
    reader.onerror = () => reject(new Error('이미지 파일 읽기에 실패했습니다.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('올바른 이미지 형식이 아닙니다.'));
    el.src = rawDataUrl;
  });

  const renderAttempt = (limit: number, quality: number): string => {
    const scale = Math.min(1, limit / Math.max(img.width, img.height, 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('이미지 처리 컨텍스트를 생성하지 못했습니다.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/jpeg', quality);
  };

  const attempts: Array<[number, number]> = [
    [maxDim, 0.76],
    [Math.round(maxDim * 0.8), 0.65],
    [600, 0.56],
    [480, 0.48],
  ];

  for (const [dim, quality] of attempts) {
    const result = renderAttempt(dim, quality);
    if (result.length <= maxChars) {
      return result;
    }
  }

  const finalResult = renderAttempt(380, 0.42);
  if (finalResult.length > maxChars) {
    throw new Error('사진 용량이 너무 큽니다. 더 작은 사진으로 다시 시도해 주세요.');
  }
  return finalResult;
}
