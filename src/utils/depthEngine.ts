import { pipeline, RawImage } from '@huggingface/transformers';

type DepthPipeline = Awaited<ReturnType<typeof pipeline<'depth-estimation'>>>;

let cachedDepthPipe: DepthPipeline | null = null;

async function getDepthPipeline(): Promise<DepthPipeline> {
  if (cachedDepthPipe) return cachedDepthPipe;
  try {
    cachedDepthPipe = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', {
      device: 'webgpu',
    });
  } catch {
    cachedDepthPipe = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small');
  }
  return cachedDepthPipe;
}

export interface DepthMapResult {
  previewDataUrl: string;
  pointCount: number;
}

export async function runInBrowserDepthMap(
  source: HTMLImageElement | HTMLVideoElement,
): Promise<DepthMapResult> {
  // Sample 200x200 = 40,000 3D depth points
  const size = 200;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const octx = off.getContext('2d');
  if (!octx) throw new Error('Canvas unavailable');
  octx.drawImage(source, 0, 0, size, size);

  const rawImg = RawImage.fromCanvas(off);
  const pipe = await getDepthPipeline();
  const output = await pipe(rawImg);
  const depthImg = Array.isArray(output) ? output[0].depth : output.depth;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = depthImg.width;
  outCanvas.height = depthImg.height;
  const ctx = outCanvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  const imgData = ctx.createImageData(depthImg.width, depthImg.height);
  const src = depthImg.data;
  const dst = imgData.data;

  // Render glowing cyan-to-emerald TrueDepth dot cloud look
  for (let i = 0; i < src.length; i++) {
    const v = src[i]; // 0..255 depth
    const x = i % depthImg.width;
    const y = Math.floor(i / depthImg.width);
    const isDot = x % 2 === 0 && y % 2 === 0;
    const idx = i * 4;
    if (isDot && v > 35) {
      dst[idx] = Math.round(v * 0.12);
      dst[idx + 1] = Math.min(255, Math.round(140 + v * 0.45));
      dst[idx + 2] = Math.min(255, Math.round(180 + v * 0.3));
      dst[idx + 3] = Math.round(110 + (v / 255) * 130);
    } else {
      dst[idx] = 10;
      dst[idx + 1] = 25;
      dst[idx + 2] = 45;
      dst[idx + 3] = 75;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  return {
    previewDataUrl: outCanvas.toDataURL('image/png'),
    pointCount: depthImg.width * depthImg.height,
  };
}
