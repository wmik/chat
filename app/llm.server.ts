import { ollama } from 'ai-sdk-ollama';
import { generateText } from 'ai';
import { uid } from '~/misc';

function getStore(collectionName: string) {
  return {
    addDocuments(_: any) {},
    similaritySearch(_: any, k: number) {
      return [{}];
    }
  };
}

export async function ingestDocuments(documents: any[], collection?: string) {
  let store = getStore(collection ?? uid());

  return await store.addDocuments(documents);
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
  question: string,
  onStream?: (chunk: string) => void
) {
  let sources = await retrieveSources(collection, question);
  const { text } = await generateText({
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
