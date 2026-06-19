import mammoth from 'mammoth/mammoth.browser';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';

type PdfTextItem = { str?: string };

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export async function extractResumeText(file: File): Promise<string> {
  const extension = file.name.split('.').pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();
  let text: string;

  if (extension === 'docx') {
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    text = normalizeText(result.value);
  } else if (extension === 'pdf') {
    text = await extractPdfText(buffer);
  } else if (extension === 'txt' || file.type.startsWith('text/')) {
    text = normalizeText(new TextDecoder().decode(buffer));
  } else {
    throw new Error('Unsupported file type. Please upload a PDF, DOCX, or TXT resume.');
  }

  return assertResumeText(text, file.name);
}

async function extractPdfText(buffer: ArrayBuffer): Promise<string> {
  const documentTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  } as unknown as Parameters<typeof pdfjsLib.getDocument>[0]);
  const pdf = await documentTask.promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => (item as PdfTextItem).str || '').join(' '));
  }

  return normalizeText(pages.join('\n\n'));
}

function normalizeText(value: string): string {
  return value.replace(/\s+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
}

function assertResumeText(text: string, fileName: string): string {
  const compactText = normalizeText(text);
  const meaningfulChars = compactText.replace(/\s/g, '');
  if (meaningfulChars.length >= 30 && /[A-Za-z\u4e00-\u9fa5]/.test(meaningfulChars)) {
    return compactText;
  }

  throw new Error(
    `没有从 ${fileName} 抽取到可解析的简历文本。` +
    '如果这是扫描版/图片版 PDF，请先导出为可复制文字的 PDF、DOCX 或 TXT 后再上传。',
  );
}
