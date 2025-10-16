type CSVLoaderOptions = {
  column?: string;
  separator?: string;
};

async function csv(raw: string, options: CSVLoaderOptions) {
  const { column, separator = ',' } = options ?? {};
  const { dsvFormat } = await CSVLoaderImports();
  const psv = dsvFormat(separator);
  const parsed = psv.parse(raw.trim());

  if (column !== undefined) {
    if (!parsed.columns.includes(column)) {
      throw new Error(`Column ${column} not found in CSV file.`);
    }
    // Note TextLoader will raise an exception if the value is null.
    return parsed.map(row => row[column]!);
  }

  return parsed.map(row =>
    Object.keys(row)
      .map(key => `${key.trim()}: ${row[key]?.trim()}`)
      .join('\n')
  );
}

async function docx(raw: Buffer) {
  const { extractRawText } = await DocxLoaderImports();
  const result = await extractRawText({
    buffer: raw
  });

  if (!result.value) return [];

  return result.value;
}

async function doc(raw: Buffer) {
  const WordExtractor = await DocLoaderImports();
  const extractor = new WordExtractor();
  const doc = await extractor.extract(raw);
  return doc.getBody();
}

async function html(
  url: string,
  { timeout = 10000, headers = {}, decoder = new TextDecoder() } = {}
) {
  const response = await fetch(url, {
    signal: timeout ? AbortSignal.timeout(timeout) : undefined,
    headers
  });

  const text =
    decoder?.decode(await response.arrayBuffer()) ?? (await response.text());

  return text;
}

async function json(raw: string, pointers: string[] = []) {
  const jsonpointer = await JSONLoaderImports();
  const json = JSON.parse(raw.trim());
  // If there is no pointers specified we extract all strings we found
  const extractAllStrings = !(pointers.length > 0);
  const compiledPointers = pointers.map(pointer =>
    jsonpointer.compile(pointer)
  );

  return extractArrayStringsFromObject(
    json,
    compiledPointers,
    extractAllStrings
  );
}

async function pdf(
  raw: Buffer,
  { splitPages = true, pdfjs = PDFLoaderImports, parsedItemSeparator = '' } = {}
) {
  const { getDocument, version } = await PDFLoaderImports();
  const pdfdoc = await getDocument({
    data: new Uint8Array(raw.buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true
  }).promise;
  const meta = await pdfdoc.getMetadata().catch(() => null);

  const pages = [];

  for (let i = 1; i <= pdfdoc.numPages; i += 1) {
    const page = await pdfdoc.getPage(i);
    const content = await page.getTextContent();

    if (content.items.length === 0) {
      continue;
    }

    // Eliminate excessive newlines
    // Source: https://github.com/albertcui/pdf-parse/blob/7086fc1cc9058545cdf41dd0646d6ae5832c7107/lib/pdf-parse.js#L16
    let lastY;
    const textItems = [];
    for (const item of content.items) {
      if ('str' in item) {
        if (lastY === item.transform[5] || !lastY) {
          textItems.push(item.str);
        } else {
          textItems.push(`\n${item.str}`);
        }
        lastY = item.transform[5];
      }
    }

    const text = textItems.join(parsedItemSeparator);

    pages.push({
      pageContent: text,
      metadata: {
        loc: {
          pageNumber: i
        }
      }
    });
  }

  if (splitPages) {
    return pages;
  }

  if (pages.length === 0) {
    return [];
  }

  return {
    pageContent: pages.map(doc => doc.pageContent).join('\n\n'),
    metadata: {
      pdf: {
        version,
        info: meta?.info,
        metadata: meta?.metadata,
        totalPages: pdfdoc.numPages
      }
    }
  };
}

async function pptx(raw: Buffer) {
  const { parseOfficeAsync } = await PPTXLoaderImports();
  const text = await parseOfficeAsync(raw, { outputErrorToConsole: true });

  if (!text) return [];

  return text;
}

async function txt(raw: string) {
  return raw;
}

async function CSVLoaderImports() {
  try {
    const { dsvFormat } = await import('d3-dsv');
    return { dsvFormat };
  } catch (e) {
    console.error(e);
    throw new Error(
      'Please install d3-dsv as a dependency with, e.g. `pnpm install d3-dsv@2`'
    );
  }
}

async function DocxLoaderImports() {
  try {
    const { extractRawText } = await import('mammoth');
    return { extractRawText };
  } catch (e) {
    console.error(e);
    throw new Error(
      'Failed to load mammoth. Please install it with eg. `npm install mammoth`.'
    );
  }
}

async function DocLoaderImports() {
  try {
    const WordExtractor = await import('word-extractor');
    return WordExtractor.default;
  } catch (e) {
    console.error(e);
    throw new Error(
      'Failed to load word-extractor. Please install it with eg. `npm install word-extractor`.'
    );
  }
}

async function JSONLoaderImports() {
  try {
    const { default: mod } = await import('jsonpointer');
    return mod;
  } catch (e) {
    console.error(e);
    throw new Error(
      'Failed to load jsonpointer. Please install it with eg. `npm install jsonpointer`.'
    );
  }
}

async function PDFLoaderImports() {
  try {
    const { default: mod } = await import(
      /* @ts-ignore */
      'pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js'
    );
    const { getDocument, version } = mod;
    return { getDocument, version };
  } catch (e) {
    console.error(e);
    throw new Error(
      'Failed to load pdf-parse. Please install it with eg. `npm install pdf-parse`.'
    );
  }
}

async function PPTXLoaderImports() {
  try {
    const { parseOfficeAsync } = await import('officeparser');
    return { parseOfficeAsync };
  } catch (e) {
    console.error(e);
    throw new Error(
      'Failed to load officeparser. Please install it with eg. `npm install officeparser`'
    );
  }
}

function extractArrayStringsFromObject(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  json: any,
  pointers: any[],
  extractAllStrings = false,
  keyHasBeenFound = false
) {
  if (!json) {
    return [];
  }

  if (typeof json === 'string' && extractAllStrings) {
    return [json];
  }

  if (Array.isArray(json) && extractAllStrings) {
    let extractedString: string[] = [];
    for (const element of json) {
      extractedString = extractedString.concat(
        extractArrayStringsFromObject(element, pointers, true)
      );
    }

    return extractedString;
  }

  if (typeof json === 'object') {
    if (extractAllStrings) {
      return extractArrayStringsFromObject(Object.values(json), pointers, true);
    }

    const targetedEntries = getTargetedEntries(json, pointers);
    const thisLevelEntries = Object.values(json) as object[];
    const notTargetedEntries = thisLevelEntries.filter(
      (entry: object) => !targetedEntries.includes(entry)
    );

    let extractedStrings: string[] = [];
    // If we found a targeted entry, we extract all strings from it
    if (targetedEntries.length > 0) {
      for (const oneEntry of targetedEntries) {
        extractedStrings = extractedStrings.concat(
          extractArrayStringsFromObject(oneEntry, pointers, true, true)
        );
      }

      for (const oneEntry of notTargetedEntries) {
        extractedStrings = extractedStrings.concat(
          extractArrayStringsFromObject(oneEntry, pointers, false, true)
        );
      }
    } else if (extractAllStrings || !keyHasBeenFound) {
      for (const oneEntry of notTargetedEntries) {
        extractedStrings = extractedStrings.concat(
          extractArrayStringsFromObject(oneEntry, pointers, extractAllStrings)
        );
      }
    }

    return extractedStrings;
  }

  return [];
}

function getTargetedEntries(json: object, pointers: any[]) {
  const targetEntries = [];

  for (const pointer of pointers) {
    const targetedEntry = pointer.get(json);
    if (targetedEntry) {
      targetEntries.push(targetedEntry);
    }
  }

  return targetEntries;
}

export const parsers: Record<string, any> = {
  'text/csv': csv,
  'application/msword': doc,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    docx,
  'text/html': html,
  'application/pdf': pdf,
  'application/vnd.ms-powerpoint': pptx,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':
    pptx,
  'text/plain': txt,
  'text/markdown': txt,
  'application/json': json
};
