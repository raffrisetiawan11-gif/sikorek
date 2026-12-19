export interface PreparedImage {
  dataUrl: string;
  mimeType: string;
  thumbnailDataUrl: string;
}

const MAX_UPLOAD_DIM = 1024;
const UPLOAD_QUALITY = 0.75;
const MAX_THUMB_DIM = 540;
const THUMB_QUALITY = 0.65;

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat file gambar.'));
    img.src = src;
  });
}

function fitDimensions(srcW: number, srcH: number, maxDim: number) {
  let width = srcW;
  let height = srcH;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  return { width, height };
}

function encodeFromDrawable(
  source: CanvasImageSource,
  srcW: number,
  srcH: number
): PreparedImage {
  const { width, height } = fitDimensions(srcW, srcH, MAX_UPLOAD_DIM);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung pemrosesan gambar.');
  }
  ctx.drawImage(source, 0, 0, width, height);
  const uploadDataUrl = canvas.toDataURL('image/jpeg', UPLOAD_QUALITY);

  // Buat thumbnail langsung dari canvas yang sudah diperkecil agar jauh lebih cepat di HP
  const thumbSize = fitDimensions(width, height, MAX_THUMB_DIM);
  let thumbnailDataUrl = uploadDataUrl;
  if (thumbSize.width < width || thumbSize.height < height) {
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbSize.width;
    thumbCanvas.height = thumbSize.height;
    const thumbCtx = thumbCanvas.getContext('2d');
    if (thumbCtx) {
      thumbCtx.drawImage(canvas, 0, 0, thumbSize.width, thumbSize.height);
      thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', THUMB_QUALITY);
    }
  }

  return {
    dataUrl: uploadDataUrl,
    mimeType: 'image/jpeg',
    thumbnailDataUrl,
  };
}

export function prepareImageFromVideo(video: HTMLVideoElement): PreparedImage {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
  }
  return encodeFromDrawable(video, video.videoWidth, video.videoHeight);
}

export async function prepareImageFromFile(file: File): Promise<PreparedImage> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    return encodeFromDrawable(
      img,
      img.naturalWidth || img.width,
      img.naturalHeight || img.height
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function prepareImageForUpload(sourceDataUrl: string): Promise<PreparedImage> {
  const img = await loadImageElement(sourceDataUrl);
  return encodeFromDrawable(
    img,
    img.naturalWidth || img.width,
    img.naturalHeight || img.height
  );
}
