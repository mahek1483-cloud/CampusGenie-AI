import { Pinecone } from '@pinecone-database/pinecone';
import type { DocumentChunk } from './db.js';

export interface PineconeSearchResult {
  id: string;
  documentId: string;
  fileName: string;
  chunkIndex: number;
  text: string;
  score: number;
}

export interface PineconeIndexInfo {
  configured: boolean;
  connected: boolean;
  indexName: string | null;
  indexSource: 'env' | 'auto-discovered' | 'none';
  host: string | null;
  deploymentType: string | null;
  dimension: number | null;
  model: string | null;
  metric: string | null;
  embedField: string;
  titleField: string;
  writeInputType: string | null;
  readInputType: string | null;
  schemaFields: string[];
  recordCount: number;
  ready: boolean;
  envWarning: string | null;
  error: string | null;
}

const DEFAULT_EMBED_FIELD = 'chunk_text';
const DEFAULT_TITLE_FIELD = 'title';
const UPSERT_BATCH_SIZE = 96; // Pinecone integrated-embedding documents limit per request

interface CachedIndexContext {
  client: Pinecone;
  name: string;
  indexSource: 'env' | 'auto-discovered';
  host: string;
  deploymentType: string | null;
  dimension: number | null;
  model: string | null;
  metric: string | null;
  embedField: string;
  titleField: string;
  writeInputType: string | null;
  readInputType: string | null;
  schemaFields: string[];
  ready: boolean;
  envWarning: string | null;
}

let cachedContext: CachedIndexContext | null = null;
let lastPineconeError: string | null = null;

function sanitizeError(err: any): string {
  const raw = err?.message || String(err);
  const key = process.env.PINECONE_API_KEY;
  if (key && raw.includes(key)) {
    return raw.split(key).join('****');
  }
  return raw;
}

export function isPineconeConfigured(): boolean {
  return Boolean(process.env.PINECONE_API_KEY && process.env.PINECONE_API_KEY.trim().length > 0);
}

async function resolveIndexContext(forceRefresh = false): Promise<CachedIndexContext> {
  if (cachedContext && !forceRefresh) {
    return cachedContext;
  }

  const apiKey = process.env.PINECONE_API_KEY?.trim();
  if (!apiKey) {
    lastPineconeError = 'PINECONE_API_KEY secret is not configured.';
    throw new Error(lastPineconeError);
  }

  const client = new Pinecone({ apiKey });
  const envIndexName = process.env.PINECONE_INDEX?.trim() || '';

  let targetName = envIndexName;
  let indexSource: 'env' | 'auto-discovered' = 'env';
  let envWarning: string | null = null;

  if (!targetName) {
    const listed = await client.listIndexes();
    const indexes = listed.indexes || [];
    if (indexes.length === 0) {
      lastPineconeError = 'PINECONE_INDEX is not set and no Pinecone indexes exist in this project.';
      throw new Error(lastPineconeError);
    }
    if (indexes.length === 1 && indexes[0].name) {
      targetName = indexes[0].name;
      indexSource = 'auto-discovered';
      envWarning = `PINECONE_INDEX secret is not set; using your existing index "${targetName}". Please set PINECONE_INDEX=${targetName} in Secrets.`;
      console.warn(`⚠️ ${envWarning}`);
    } else {
      const names = indexes.map((i) => i.name).filter(Boolean).join(', ');
      lastPineconeError = `PINECONE_INDEX secret is not set. Available indexes: ${names}`;
      throw new Error(lastPineconeError);
    }
  }

  const desc = (await client.describeIndex(targetName)) as any;
  const host: string = desc?.host;
  if (!host) {
    lastPineconeError = `Pinecone index "${targetName}" did not return a host URL.`;
    throw new Error(lastPineconeError);
  }

  const schemaFieldsObj: Record<string, any> = desc?.schema?.fields || {};
  const schemaFields = Object.keys(schemaFieldsObj);

  let embedField = DEFAULT_EMBED_FIELD;
  let embedConfig: any = null;
  for (const fieldName of schemaFields) {
    const def = schemaFieldsObj[fieldName];
    if (def?.embed) {
      embedField = fieldName;
      embedConfig = def.embed;
      break;
    }
  }

  const titleField = schemaFields.includes(DEFAULT_TITLE_FIELD)
    ? DEFAULT_TITLE_FIELD
    : schemaFields.find((f) => f !== embedField) || DEFAULT_TITLE_FIELD;

  const ctx: CachedIndexContext = {
    client,
    name: targetName,
    indexSource,
    host,
    deploymentType: desc?.deploymentType || null,
    dimension: typeof embedConfig?.dimension === 'number' ? embedConfig.dimension : desc?.dimension ?? null,
    model: embedConfig?.model || desc?.embed?.model || null,
    metric: embedConfig?.metric || desc?.metric || null,
    embedField,
    titleField,
    writeInputType: embedConfig?.writeParameters?.input_type || null,
    readInputType: embedConfig?.readParameters?.input_type || null,
    schemaFields,
    ready: Boolean(desc?.status?.ready),
    envWarning,
  };

  cachedContext = ctx;
  lastPineconeError = null;
  return ctx;
}

function getDocumentsClient(ctx: CachedIndexContext) {
  return ctx.client.index({ host: ctx.host }).documents;
}

export async function getPineconeRecordCount(): Promise<number> {
  const ctx = await resolveIndexContext();
  const stats = await ctx.client.index({ host: ctx.host }).describeIndexStats();
  return typeof stats.totalRecordCount === 'number' ? stats.totalRecordCount : 0;
}

export async function getPineconeStatus(forceRefresh = false): Promise<PineconeIndexInfo> {
  if (!isPineconeConfigured()) {
    return {
      configured: false,
      connected: false,
      indexName: process.env.PINECONE_INDEX?.trim() || null,
      indexSource: 'none',
      host: null,
      deploymentType: null,
      dimension: null,
      model: null,
      metric: null,
      embedField: DEFAULT_EMBED_FIELD,
      titleField: DEFAULT_TITLE_FIELD,
      writeInputType: null,
      readInputType: null,
      schemaFields: [],
      recordCount: 0,
      ready: false,
      envWarning: null,
      error: 'PINECONE_API_KEY secret is not configured.',
    };
  }

  try {
    const ctx = await resolveIndexContext(forceRefresh);
    const stats = await ctx.client.index({ host: ctx.host }).describeIndexStats();
    const recordCount = typeof stats.totalRecordCount === 'number' ? stats.totalRecordCount : 0;
    const dimension =
      ctx.dimension ?? (typeof stats.dimension === 'number' ? stats.dimension : null);

    return {
      configured: true,
      connected: true,
      indexName: ctx.name,
      indexSource: ctx.indexSource,
      host: ctx.host,
      deploymentType: ctx.deploymentType,
      dimension,
      model: ctx.model,
      metric: ctx.metric,
      embedField: ctx.embedField,
      titleField: ctx.titleField,
      writeInputType: ctx.writeInputType,
      readInputType: ctx.readInputType,
      schemaFields: ctx.schemaFields,
      recordCount,
      ready: ctx.ready,
      envWarning: ctx.envWarning,
      error: null,
    };
  } catch (err: any) {
    lastPineconeError = sanitizeError(err);
    return {
      configured: true,
      connected: false,
      indexName: process.env.PINECONE_INDEX?.trim() || cachedContext?.name || null,
      indexSource: cachedContext?.indexSource || 'none',
      host: cachedContext?.host || null,
      deploymentType: cachedContext?.deploymentType || null,
      dimension: cachedContext?.dimension || null,
      model: cachedContext?.model || null,
      metric: cachedContext?.metric || null,
      embedField: cachedContext?.embedField || DEFAULT_EMBED_FIELD,
      titleField: cachedContext?.titleField || DEFAULT_TITLE_FIELD,
      writeInputType: cachedContext?.writeInputType || null,
      readInputType: cachedContext?.readInputType || null,
      schemaFields: cachedContext?.schemaFields || [],
      recordCount: 0,
      ready: false,
      envWarning: cachedContext?.envWarning || null,
      error: lastPineconeError,
    };
  }
}

/**
 * Upsert document chunks into Pinecone's managed schema index.
 * Pinecone automatically embeds `chunk_text` with llama-text-embed-v2 (input_type: "passage").
 */
export async function upsertDocumentChunksToPinecone(
  chunks: DocumentChunk[]
): Promise<{ upsertedCount: number; embedTotalTokens: number }> {
  if (!chunks || chunks.length === 0) {
    return { upsertedCount: 0, embedTotalTokens: 0 };
  }

  const ctx = await resolveIndexContext();
  const docsClient = getDocumentsClient(ctx);

  let upsertedCount = 0;
  let embedTotalTokens = 0;

  for (let i = 0; i < chunks.length; i += UPSERT_BATCH_SIZE) {
    const batch = chunks.slice(i, i + UPSERT_BATCH_SIZE);
    const documents = batch.map((chunk) => ({
      _id: chunk.id,
      [ctx.titleField]: chunk.fileName,
      [ctx.embedField]: chunk.text,
      documentId: chunk.documentId,
      fileName: chunk.fileName,
      chunkIndex: chunk.chunkIndex,
      createdAt: chunk.createdAt,
    }));

    const res = await docsClient.upsert({ documents });
    upsertedCount += res.upsertedCount || batch.length;
    embedTotalTokens += res.usage?.embedTotalTokens || 0;
  }

  return { upsertedCount, embedTotalTokens };
}

/**
 * Search document chunks in Pinecone using integrated llama-text-embed-v2 query embedding.
 * Pinecone automatically embeds `query` with readParameters (input_type: "query").
 */
export async function searchPineconeChunks(
  query: string,
  topK: number = 4
): Promise<PineconeSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const ctx = await resolveIndexContext();
  const docsClient = getDocumentsClient(ctx);

  const safeTopK = Math.max(1, Math.min(20, Math.round(topK)));

  const res = await docsClient.search({
    scoreBy: [
      {
        type: 'embed',
        field: ctx.embedField,
        query: cleanQuery,
      },
    ],
    topK: safeTopK,
    includeFields: ['*'],
  });

  const matches = res.matches || [];
  return matches
    .map((m) => {
      const text = String(m[ctx.embedField] ?? m.chunk_text ?? m.text ?? '');
      const fileName = String(m.fileName ?? m[ctx.titleField] ?? 'Campus Document');
      return {
        id: m._id,
        documentId: String(m.documentId ?? ''),
        fileName,
        chunkIndex: typeof m.chunkIndex === 'number' ? m.chunkIndex : 0,
        text,
        score: typeof m._score === 'number' ? m._score : 0,
      };
    })
    .filter((item) => item.text.trim().length > 0);
}

/**
 * Delete all Pinecone records belonging to a specific uploaded documentId.
 */
export async function deleteDocumentChunksFromPinecone(
  documentId: string
): Promise<{ deletedCount: number }> {
  if (!documentId) return { deletedCount: 0 };

  const ctx = await resolveIndexContext();
  const docsClient = getDocumentsClient(ctx);

  const prefix = `chunk_${documentId}_`;
  const ids: string[] = [];
  let paginationToken: string | undefined = undefined;

  do {
    const page = await docsClient.list({
      prefix,
      limit: 100,
      ...(paginationToken ? { paginationToken } : {}),
    });
    for (const item of page.documents || []) {
      if (item._id) ids.push(item._id);
    }
    paginationToken = page.pagination?.next;
  } while (paginationToken);

  if (ids.length > 0) {
    let deletedCount = 0;
    for (let i = 0; i < ids.length; i += 1000) {
      const batch = ids.slice(i, i + 1000);
      const delRes = await docsClient.delete({ ids: batch });
      deletedCount += delRes.matchedRecords || batch.length;
    }
    return { deletedCount };
  }

  // Fallback: delete by metadata filter in case custom chunk IDs don't share the prefix
  const filterRes = await docsClient.delete({
    filter: { documentId: { $eq: documentId } },
  });
  return { deletedCount: filterRes.matchedRecords || 0 };
}

/**
 * Idempotently sync existing MongoDB Atlas document chunks into Pinecone.
 */
export async function syncAtlasChunksToPinecone(
  chunks: DocumentChunk[]
): Promise<{ upsertedCount: number; embedTotalTokens: number }> {
  return upsertDocumentChunksToPinecone(chunks);
}
