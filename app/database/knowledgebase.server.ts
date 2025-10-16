import type {
  documentsCreateWithoutUploadInput,
  uploadsCreateManyInput
} from '~/generated/prisma/internal/prismaNamespace';
import { db } from '~/database/db.server';
import { uid } from '~/misc';

export async function listKnowledge(thread: string) {
  return await db.documents.findMany({
    where: {
      upload: {
        attachments: {
          every: {
            message: {
              thread_id: thread
            }
          }
        }
      }
    }
  });
}

export async function upsertKnowledge(
  upload: uploadsCreateManyInput,
  documents: documentsCreateWithoutUploadInput[]
) {
  let input = {
    ...upload,
    id: upload?.id ?? uid(),
    documents: {
      createMany: {
        data:
          documents?.map(document => ({
            ...document,
            id: document?.id ?? uid()
          })) ?? []
      }
    }
  };

  return await db.uploads.upsert({
    where: { id: upload?.id },
    create: input,
    update: input
  });
}
