import * as pdfjsLib from 'pdfjs-dist';
import { api } from '../lib/api.ts';
import { arrayBufferToBase64, hasReadableTextLayer } from './fileText.ts';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const MAX_OCR_FILE_BYTES = 10 * 1024 * 1024;
const MAX_CLIENT_OCR_PAGES = 6;


function detectImageMimeType(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  if (file.type === 'image/png' || lowerName.endsWith('.png')) return 'image/png';
  if (
    file.type === 'image/jpeg' ||
    file.type === 'image/jpg' ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg')
  ) {
    return 'image/jpeg';
  }
  if (file.type === 'image/webp' || lowerName.endsWith('.webp')) return 'image/webp';
  return null;
}

async function extractTextViaServerOcr(
  buffer: ArrayBuffer,
  mimeType: string,
): Promise<string> {
  if (buffer.byteLength > MAX_OCR_FILE_BYTES) {
    throw new Error(
      'This scanned PDF exceeds the 10 MB OCR limit. Try a smaller file or paste the resume text directly.',
    );
  }

  const data = await api<{ text?: string }>('POST', '/extract-pdf', {
    mimeType,
    base64Data: arrayBufferToBase64(buffer),
  });
  if (!data.text?.trim()) throw new Error('Cloud text extraction is not available.');
  return data.text.trim();
}

/** The OCR engine is served from this site; only its language model is downloaded. */
async function createOcrWorker() {
  const { createWorker, OEM } = await import('tesseract.js');
  return createWorker('eng', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr',
    workerBlobURL: false,
  });
}

async function extractPdfViaClientOcr(
  buffer: ArrayBuffer,
  onProgress?: (status: string) => void,
): Promise<string> {
  if (typeof document === 'undefined') {
    throw new Error('Browser canvas unavailable for client-side PDF OCR.');
  }

  onProgress?.('Running local OCR...');
  const workerCopy = new Uint8Array(buffer).slice();
  const pdf = await pdfjsLib.getDocument({
    data: workerCopy,
    useSystemFonts: true,
    verbosity: 0,
  }).promise;

  const worker = await createOcrWorker();
  const pageTexts: string[] = [];

  try {
    const pageLimit = Math.min(pdf.numPages, MAX_CLIENT_OCR_PAGES);
    for (let pageNum = 1; pageNum <= pageLimit; pageNum += 1) {
      onProgress?.(`OCR page ${pageNum}/${pageLimit}...`);
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetScale = baseViewport.width > 0
        ? Math.min(2.2, Math.max(1.4, 1800 / baseViewport.width))
        : 2.0;
      const viewport = page.getViewport({ scale: targetScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) {
        continue;
      }

      try {
        await page.render({ canvas, canvasContext, viewport }).promise;
        const result = await worker.recognize(canvas);
        const text = result.data?.text?.trim() || '';
        if (text) pageTexts.push(text);
      } finally {
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    await worker.terminate();
  }

  return pageTexts.join('\n\n').trim();
}

async function extractImageViaClientOcr(
  file: File,
  onProgress?: (status: string) => void,
): Promise<string> {
  onProgress?.('Running local OCR...');
  const worker = await createOcrWorker();
  try {
    const result = await worker.recognize(file);
    return result.data?.text?.trim() || '';
  } finally {
    await worker.terminate();
  }
}

async function extractEmbeddedPdfText(buffer: ArrayBuffer): Promise<string> {
  // Clone bytes because pdfjs transfers the underlying ArrayBuffer to its worker thread.
  const workerCopy = new Uint8Array(buffer).slice();
  const loadingTask = pdfjsLib.getDocument({
    data: workerCopy,
    useSystemFonts: true,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent({ includeMarkedContent: false });
    const lineItems: string[] = [];
    let lastY: number | null = null;
    let currentLine = '';

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lineItems.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine && item.str ? ' ' : '') + item.str;
      }
      if (y !== null) lastY = y;
    }
    if (currentLine.trim()) lineItems.push(currentLine.trim());

    // Include fillable form / widget annotation text if present
    try {
      const annotations = await page.getAnnotations();
      for (const ann of annotations) {
        const fieldVal =
          typeof ann.fieldValue === 'string'
            ? ann.fieldValue.trim()
            : typeof ann.contentsObj?.str === 'string'
              ? ann.contentsObj.str.trim()
              : '';
        if (fieldVal && !lineItems.includes(fieldVal)) {
          lineItems.push(fieldVal);
        }
      }
    } catch {
      // ignore annotation extraction failures
    }

    pages.push(lineItems.join('\n'));
  }

  return pages.join('\n\n').trim();
}

export async function extractTextFromResumeFile(
  file: File,
  onProgress?: (status: string) => void,
): Promise<string> {
  const lowerName = file.name.toLowerCase();
  const imageMime = detectImageMimeType(file);
  if (imageMime) {
    const buffer = await file.arrayBuffer();
    try {
      onProgress?.('Reading image text...');
      const serverText = await extractTextViaServerOcr(buffer, imageMime);
      if (hasReadableTextLayer(serverText)) return serverText;
    } catch {
      // Fall back to local browser OCR when server OCR is unavailable
    }

    const clientText = await extractImageViaClientOcr(file, onProgress);
    if (hasReadableTextLayer(clientText)) {
      return clientText;
    }
    throw new Error('Could not read text from this image. Try pasting the resume text directly.');
  }

  if (file.type === 'application/pdf' || lowerName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    try {
      const embeddedText = await extractEmbeddedPdfText(buffer);
      if (hasReadableTextLayer(embeddedText)) {
        return embeddedText;
      }
    } catch {
      // Fall through to OCR extraction for non-standard or image-only PDFs
    }

    let serverError: unknown = null;
    try {
      onProgress?.('Reading scanned PDF...');
      const serverText = await extractTextViaServerOcr(buffer, 'application/pdf');
      if (hasReadableTextLayer(serverText)) {
        return serverText;
      }
    } catch (err) {
      serverError = err;
    }

    try {
      const clientOcrText = await extractPdfViaClientOcr(buffer, onProgress);
      if (hasReadableTextLayer(clientOcrText)) {
        return clientOcrText;
      }
    } catch (clientErr) {
      if (serverError instanceof Error && clientErr instanceof Error) {
        throw new Error(
          'Unable to extract text from this scanned PDF. Try pasting the resume text directly or uploading a clearer PDF.',
        );
      }
      throw clientErr;
    }

    if (serverError instanceof Error) {
      throw serverError;
    }
    throw new Error(
      'No readable text layer found in this PDF. Try pasting the resume text directly or uploading a text-based PDF.',
    );
  }

  return await file.text();
}
