import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { ollama } from 'ai-sdk-ollama';
import {
  generateText,
  embed,
  embedMany,
  cosineSimilarity,
  type ModelMessage
} from 'ai';
import { uid } from '~/misc';
import {
  listKnowledge,
  upsertKnowledge
} from '~/database/knowledgebase.server';
import { getThreadById } from './database/threads.server';

function getStore(collectionName: string) {
  return {
    async addDocuments(chunks: any) {
      let thread = await getThreadById(collectionName);

      return await upsertKnowledge(
        {
          account_id: thread?.account_id as string,
          organization_id: thread?.organization_id as string
        },
        chunks?.map((chunk: any) => ({
          ...chunk,
          id: chunk?.id ?? uid(),
          organization_id: thread?.organization_id as string
        }))
      );
    },
    async similaritySearch(query: string, k: number) {
      let { embedding } = await embed({
        model: ollama.embedding('nomic-embed-text'),
        value: query
      });
      let documents = await listKnowledge(collectionName);
      let chunks = documents?.map(
        document => document?.custom as Record<string, any>
      );
      let chunksWithSimilarity = chunks?.map(chunk => ({
        ...chunk,
        similarity: cosineSimilarity(embedding, chunk?.embedding)
      }));

      chunksWithSimilarity.sort((a, b) => b.similarity - a.similarity);

      return chunksWithSimilarity.slice(0, k);
    }
  };
}

export async function ingestDocuments(documents: any[], collection?: string) {
  let store = getStore(collection ?? uid());
  let textSplitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1000
  });
  let chunks = await textSplitter.createDocuments(documents);

  let { embeddings } = await embedMany({
    model: ollama.embedding('nomic-embed-text'),
    values: chunks.map(chunk => chunk.pageContent)
  });

  return await store.addDocuments(
    chunks?.map((chunk, idx) => ({
      id: uid(),
      custom: {
        content: chunk?.pageContent,
        embeddings: embeddings[idx],
        metadata: chunk?.metadata
      }
    }))
  );
}

async function retrieveSources(collection: string, query: string, k = 4) {
  let store = getStore(collection);

  if (!store) {
    throw new Error('No documents ingested yet');
  }

  return await store.similaritySearch(query, k);
}

export async function queryWithStreaming(
  collection: string,
  question: string | ModelMessage[],
  onStream?: (chunk: string) => void
) {
  if (typeof question !== 'string') {
    let message = question?.slice()?.pop();
    let content = message?.content ?? [];

    question =
      typeof content === 'string'
        ? content
        : content
            ?.filter(item => item?.type === 'text')
            ?.map(item => item?.text)
            ?.join('\n');
  }

  if (typeof question !== 'string') {
    throw new Error('Invalid/missing prompt');
  }

  let sources = await retrieveSources(collection, question);
  let { text } = await generateText({
    model: ollama('smollm:135m'),
    providerOptions: { ollama: { think: true } },
    prompt: question
  });

  return {
    answer: text,
    sources
  };
}

export { parsers } from '~/parser.server';
