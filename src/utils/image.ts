export interface PreparedImage {
  dataUrl: string;
  mimeType: string;
  thumbnailDataUrl: string;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat file gambar.'));
    img.src = src;
  });
}

export async function prepareImageForUpload(sourceDataUrl: string): Promise<PreparedImage> {
  const img = await loadImageElement(sourceDataUrl);

  const maxUploadDim = 1280;
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxUploadDim || height > maxUploadDim) {
    const ratio = Math.min(maxUploadDim / width, maxUploadDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }
  ctx.drawImage(img, 0, 0, width, height);
  const uploadDataUrl = canvas.toDataURL('image/jpeg', 0.80);

  // Thumbnail ringan untuk disimpan di riwayat localStorage
  const maxThumbDim = 540;
  let thumbW = img.naturalWidth || img.width;
  let thumbH = img.naturalHeight || img.height;
  if (thumbW > maxThumbDim || thumbH > maxThumbDim) {
    const ratio = Math.min(maxThumbDim / thumbW, maxThumbDim / thumbH);
    thumbW = Math.round(thumbW * ratio);
    thumbH = Math.round(thumbH * ratio);
  }
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = thumbW;
  thumbCanvas.height = thumbH;
  const thumbCtx = thumbCanvas.getContext('2d');
  let thumbnailDataUrl = uploadDataUrl;
  if (thumbCtx) {
    thumbCtx.drawImage(img, 0, 0, thumbW, thumbH);
    thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.65);
  }

  return {
    dataUrl: uploadDataUrl,
    mimeType: 'image/jpeg',
    thumbnailDataUrl,
  };
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file foto.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file foto.'));
    reader.readAsDataURL(file);
  });
}
