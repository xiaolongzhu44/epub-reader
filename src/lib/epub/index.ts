export {
  openEpubArchive,
  parseEpub,
  getZipEntry,
  type EpubBinaryInput,
} from './epubParser';

export {
  loadChapter,
  loadChapterFromZip,
  revokeChapterResources,
  searchBook,
  searchBookInZip,
  createEpubSession,
  type EpubBookSession,
} from './chapterLoader';

export {
  parseNativeNavToc,
  parseNcxToc,
  scanXhtmlHeadings,
  completeOrGenerateToc,
} from './tocParser';

export {
  createSampleEpub,
  createSampleEpubBytes,
  type SampleEpubVariant,
  type SampleEpubOptions,
} from './sampleEpub';

export {
  normalizeZipPath,
  resolveRelativePath,
  getDirName,
  getBaseName,
  splitHref,
  guessMediaType,
} from './pathUtils';
