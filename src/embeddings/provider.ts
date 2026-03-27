// @ts-ignore — @xenova/transformers types don't always align
import { pipeline } from '@xenova/transformers';

const MODEL_NAME = 'Xenova/all-MiniLM-L6-v2';
const EMBEDDING_DIMS = 384;

let embeddingPipeline: any = null;

export async function getEmbeddingPipeline(): Promise<any> {
  if (!embeddingPipeline) {
    console.error(`Loading embedding model ${MODEL_NAME}...`);
    embeddingPipeline = await pipeline('feature-extraction', MODEL_NAME, {
      quantized: true,
    });
    console.error('Embedding model loaded.');
  }
  return embeddingPipeline;
}

export async function embed(text: string): Promise<Float32Array> {
  const extractor = await getEmbeddingPipeline();
  // Truncate very long texts to avoid OOM (model max is 256 tokens, ~1000 chars effective)
  const truncated = text.slice(0, 4000);
  const output = await extractor(truncated, { pooling: 'mean', normalize: true });
  return new Float32Array(output.data);
}

export async function embedBatch(texts: string[]): Promise<Float32Array[]> {
  const results: Float32Array[] = [];
  // Process one at a time to avoid memory issues
  for (const text of texts) {
    results.push(await embed(text));
  }
  return results;
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function embeddingToBuffer(embedding: Float32Array): Buffer {
  return Buffer.from(embedding.buffer, embedding.byteOffset, embedding.byteLength);
}

export function bufferToEmbedding(buf: Buffer): Float32Array {
  const ab = new ArrayBuffer(buf.length);
  const view = new Uint8Array(ab);
  for (let i = 0; i < buf.length; i++) view[i] = buf[i];
  return new Float32Array(ab);
}

export const EMBEDDING_MODEL = MODEL_NAME;
export const EMBEDDING_DIMENSIONS = EMBEDDING_DIMS;
