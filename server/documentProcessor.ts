import { createRequire } from 'module';
import { DocumentChunk } from './db.js';

const require = createRequire(import.meta.url);

export function chunkText(
  text: string,
  fileName: string,
  documentId: string,
  maxChunkSize: number = 450,
  overlap: number = 60
): { id: string; text: string; chunkIndex: number }[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // If the document contains section headers like "== COURSES ==" or "## Section",
  // split by major blocks first to keep semantic units together
  const sectionSplitRegex = /\n(?=== [A-Z0-9\s]+ ==|\n## |\n### )/g;
  const sections = normalized.split(sectionSplitRegex);
  const chunks: { id: string; text: string; chunkIndex: number }[] = [];
  let chunkIndex = 0;

  for (const section of sections) {
    const trimmedSection = section.trim();
    if (!trimmedSection) continue;

    if (trimmedSection.length <= maxChunkSize) {
      chunks.push({
        id: `chunk_${documentId}_${chunkIndex}`,
        text: trimmedSection,
        chunkIndex: chunkIndex++,
      });
      continue;
    }

    // Split section into paragraphs or lines
    const lines = trimmedSection.split('\n');
    let currentChunk = '';

    for (const line of lines) {
      const trimmedLine = line.trim();
      if (!trimmedLine) continue;

      if ((currentChunk + '\n' + trimmedLine).length > maxChunkSize) {
        if (currentChunk.trim()) {
          chunks.push({
            id: `chunk_${documentId}_${chunkIndex}`,
            text: currentChunk.trim(),
            chunkIndex: chunkIndex++,
          });
          // Keep a short overlap
          const lastWords = currentChunk.slice(-overlap);
          currentChunk = lastWords + ' ' + trimmedLine;
        } else {
          // Extremely long line, slice directly
          chunks.push({
            id: `chunk_${documentId}_${chunkIndex}`,
            text: trimmedLine.slice(0, maxChunkSize),
            chunkIndex: chunkIndex++,
          });
          currentChunk = trimmedLine.slice(maxChunkSize - overlap);
        }
      } else {
        currentChunk = currentChunk ? currentChunk + '\n' + trimmedLine : trimmedLine;
      }
    }

    if (currentChunk.trim()) {
      chunks.push({
        id: `chunk_${documentId}_${chunkIndex}`,
        text: currentChunk.trim(),
        chunkIndex: chunkIndex++,
      });
    }
  }

  return chunks;
}

export async function extractTextFromPdf(buffer: Buffer): Promise<string> {
  try {
    const pdfModule = require('pdf-parse');
    if (typeof pdfModule === 'function') {
      const data = await pdfModule(buffer);
      return data.text || '';
    } else if (pdfModule.PDFParse) {
      const parser = new pdfModule.PDFParse(buffer);
      if (typeof parser.getText === 'function') {
        const text = await parser.getText();
        return typeof text === 'string' ? text : JSON.stringify(text);
      }
    }
  } catch (err: any) {
    console.warn('PDFParse primary method failed, attempting fallback text extraction:', err.message);
  }

  // Fallback text extraction for basic PDF streams
  const raw = buffer.toString('binary');
  const textMatches = raw.match(/\(([^()]+)\)[\s]*T[jJ]/g) || [];
  if (textMatches.length > 0) {
    return textMatches
      .map((m) => m.replace(/^[(\s]*|[)\s]*T[jJ]$/g, ''))
      .join(' ');
  }

  return buffer.toString('utf-8').replace(/[^\x20-\x7E\n\r\t]/g, ' ');
}

export async function processDocumentAndGenerateEmbeddings({
  documentId,
  fileName,
  rawText,
}: {
  documentId: string;
  fileName: string;
  rawText: string;
}): Promise<DocumentChunk[]> {
  const textChunks = chunkText(rawText, fileName, documentId);
  const now = new Date().toISOString();

  console.log(
    `Processing "${fileName}": extracted ${textChunks.length} chunks for Pinecone indexing (llama-text-embed-v2).`
  );

  return textChunks.map((tc) => ({
    id: tc.id,
    documentId,
    fileName,
    chunkIndex: tc.chunkIndex,
    text: tc.text,
    createdAt: now,
  }));
}
