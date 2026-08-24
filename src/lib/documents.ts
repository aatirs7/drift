import * as WebBrowser from 'expo-web-browser';

import type { TripDocument } from '@/data/types';
import { colors } from '@/theme/colors';
import { documentLink } from './api';
import { formatSize } from './upload';

/**
 * Opening and describing an attached document.
 *
 * The preview is the system's own, not a viewer built here. On iOS
 * `openBrowserAsync` presents SFSafariViewController, which renders PDFs and
 * images natively and carries its own share and print controls, so sharing a
 * boarding pass is the system share sheet rather than something reimplemented.
 *
 * What it opens is never the blob. Documents sit in a private store, and the
 * app asks the API for a five minute link first. That link carries a signed
 * token instead of a header, which the browser cannot send, and the API
 * redirects it to an equally short lived signed read. So a document URL that
 * leaks is worth five minutes and one file, rather than permanent access to
 * someone's passport scan.
 *
 * The spec asked for QuickLook. There is no QuickLook module in the Expo SDK
 * and the community `expo-quick-look` package is not published to npm, so the
 * system browser is the closest thing that actually exists. If a QuickLook
 * module ever ships, this function is the only place that has to change.
 */

/** Human label for a mime type. Shown in the row's dim second line. */
function kindOf(mimeType: string | null): string {
  if (!mimeType) return 'File';
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.startsWith('image/')) return 'Image';
  return 'File';
}

/**
 * The dim line under a document title.
 *
 * A subtitle the user set wins, because it says something the file cannot.
 * Otherwise the file describes itself, which beats an empty line.
 */
export function documentSubtitle(document: TripDocument): string {
  if (document.subtitle) return document.subtitle;
  if (!document.fileUrl) return '';

  const kind = kindOf(document.fileType);
  if (!document.fileSize) return kind;
  return `${kind} · ${formatSize(document.fileSize)}`;
}

/** True when there is a file to open. Rows without one are not tappable. */
export function isOpenable(document: TripDocument): boolean {
  return Boolean(document.fileUrl);
}

/**
 * Opens a document in the system preview.
 *
 * Resolves false when there is nothing to open or the preview could not be
 * presented, which the caller surfaces as the offline note. Opening requires
 * network: nothing is cached on device yet, and that is Phase 7 scope.
 */
export async function openDocument(document: TripDocument): Promise<boolean> {
  if (!document.fileUrl) return false;

  try {
    // Fetched at the moment of opening, never stored. The link is only good
    // for five minutes, so one kept from an earlier tap would already be dead.
    const { url } = await documentLink(document.id);

    await WebBrowser.openBrowserAsync(url, {
      // The browser chrome has to match the app, or opening a ticket flashes a
      // white bar over a black screen.
      toolbarColor: colors.bg,
      controlsColor: colors.textPrimary,
      enableBarCollapsing: true,
    });
    return true;
  } catch {
    return false;
  }
}
