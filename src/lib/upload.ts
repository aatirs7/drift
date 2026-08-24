import * as DocumentPicker from 'expo-document-picker';
import { File, UploadType } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import { requestUploadUrl } from './api';

/**
 * Document attachments, from picking a file to having a URL.
 *
 * The bytes never touch the Drift API. A Vercel function cannot accept a
 * request body over 4.5 MB, and a document may be 20 MB, so proxying uploads
 * would quietly cap attachments at a fifth of what the product offers. Instead
 * the API signs a URL scoped to one pathname, one size limit and one set of
 * content types, and the file goes straight from the phone to Vercel Blob.
 *
 * A presigned URL rather than the Blob SDK's client upload, because
 * `@vercel/blob/client` imports `undici` and `node:crypto` and does not bundle
 * under Metro. A signed URL needs no SDK at all: it is an ordinary PUT, which
 * expo-file-system can stream straight from disk with progress.
 *
 * The uploaded blob is public, at a path carrying a server generated id. That
 * is a real tradeoff worth stating plainly: anyone holding the URL can read
 * the file, and the URL is unguessable but not secret. It is public because
 * the preview hands the URL to the system browser, which cannot send an
 * Authorization header. When Clerk lands and the API can identify a user, this
 * should move to private storage with short lived signed read URLs.
 */

/** 20 MB, matching MAX_DOCUMENT_BYTES on the server. */
export const MAX_BYTES = 20 * 1024 * 1024;

/** What the picker will accept. Kept in step with the server's allowed types. */
const PDF = 'application/pdf';
const ACCEPTED = [PDF, 'image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'];

export type PickedFile = {
  uri: string;
  /** Filename with extension, used to prefill the title and pick a path. */
  name: string;
  mimeType: string;
  size: number;
};

export class UploadError extends Error {
  constructor(
    message: string,
    /** True when the user can fix it by picking a different file. */
    readonly userFixable = false
  ) {
    super(message);
    this.name = 'UploadError';
  }
}

/** Strips the extension, so a title reads "Boarding pass" not "boarding pass.pdf". */
export function titleFromFilename(name: string): string {
  const withoutExtension = name.replace(/\.[^.]+$/, '');
  return withoutExtension.trim() || name;
}

/** "2.4 MB". Sizes are shown to reassure, so one decimal is plenty. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function assertWithinCap(size: number) {
  if (size > MAX_BYTES) {
    throw new UploadError(
      `That file is ${formatSize(size)}. Documents can be up to ${formatSize(MAX_BYTES)}.`,
      true
    );
  }
}

/** The PDF and file branch of the add flow. Null when the user backs out. */
export async function pickDocumentFile(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ACCEPTED,
    multiple: false,
    // Copied into the cache so the URI survives long enough to be read. A
    // picked file otherwise lives behind a security scoped URL that can be
    // revoked the moment the picker closes.
    copyToCacheDirectory: true,
  });

  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;

  const size = asset.size ?? sizeOf(asset.uri);
  assertWithinCap(size);

  return {
    uri: asset.uri,
    name: asset.name,
    // The picker can report no type at all for a file with an odd extension.
    // Everything it was allowed to return is in ACCEPTED, and PDF is the
    // overwhelmingly common case, so that is the honest default.
    mimeType: asset.mimeType ?? PDF,
    size,
  };
}

/** The photo library branch of the add flow. Null when the user backs out. */
export async function pickPhoto(): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new UploadError('Drift needs access to your photos to attach one.', true);
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: 'images',
    allowsMultipleSelection: false,
    // No recompression. A boarding pass barcode has to stay scannable, and
    // that is exactly the detail quality below 1 destroys first.
    quality: 1,
  });

  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset) return null;

  const size = asset.fileSize ?? sizeOf(asset.uri);
  assertWithinCap(size);

  return {
    uri: asset.uri,
    name: asset.fileName ?? 'Photo.jpg',
    mimeType: asset.mimeType ?? 'image/jpeg',
    size,
  };
}

/** Size from disk, for the pickers that do not always report one. */
function sizeOf(uri: string): number {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

export type UploadedFile = {
  url: string;
  mimeType: string;
  size: number;
};

/**
 * Uploads a picked file and resolves with its URL.
 *
 * `onProgress` receives 0 to 1 and drives the progress line under the title
 * field. Nothing is recorded anywhere until this resolves, so a failure here
 * leaves no half saved document behind, only an unreferenced blob at worst.
 */
export async function uploadDocument(
  tripId: string,
  file: PickedFile,
  onProgress?: (fraction: number) => void
): Promise<UploadedFile> {
  assertWithinCap(file.size);

  // The real size on disk, which is what the signed URL will be checked
  // against. A picker's reported size can be missing or stale.
  const source = new File(file.uri);
  const size = source.size ?? file.size;
  assertWithinCap(size);

  let target: { uploadUrl: string; fileUrl: string };
  try {
    target = await requestUploadUrl({
      tripId,
      filename: file.name,
      contentType: file.mimeType,
      size,
    });
  } catch {
    throw new UploadError('Drift could not reach its server.');
  }

  let result;
  try {
    result = await source.upload(target.uploadUrl, {
      httpMethod: 'PUT',
      // Raw bytes, streamed from disk. Multipart would wrap the file in form
      // framing, and the signed URL expects the file itself.
      uploadType: UploadType.BINARY_CONTENT,
      headers: { 'content-type': file.mimeType },
      onProgress: ({ bytesSent, totalBytes }) => {
        if (totalBytes > 0) onProgress?.(bytesSent / totalBytes);
      },
    });
  } catch {
    throw new UploadError('The upload did not finish.');
  }

  // A completed request with a refusing status is still a failure. Blob
  // enforces the size and type on the URL itself, so this is where an
  // oversized or wrong typed file is rejected.
  if (result.status < 200 || result.status >= 300) {
    throw new UploadError(
      result.status === 413
        ? `That file is too large. Documents can be up to ${formatSize(MAX_BYTES)}.`
        : 'The upload was refused.',
      result.status === 413
    );
  }

  return { url: urlFrom(result.body, target.fileUrl), mimeType: file.mimeType, size };
}

/**
 * The stored URL, preferring whatever the upload reported.
 *
 * Blob answers a successful PUT with the blob's own JSON, which is the
 * authoritative URL. The signed URL with its signature stripped is the same
 * thing by construction, and is the fallback if that body is ever not JSON.
 */
function urlFrom(body: string, fallback: string): string {
  try {
    const parsed = JSON.parse(body) as { url?: unknown };
    return typeof parsed.url === 'string' && parsed.url ? parsed.url : fallback;
  } catch {
    return fallback;
  }
}
