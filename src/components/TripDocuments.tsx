import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { useTrips } from '@/data/store';
import type { TripDocument } from '@/data/types';
import { openAddDocument, openDocumentMenu } from '@/lib/confirm';
import { documentSubtitle, isOpenable, openDocument } from '@/lib/documents';
import { DocumentIcon } from '@/lib/icons';
import {
  type PickedFile,
  UploadError,
  pickDocumentFile,
  pickPhoto,
  titleFromFilename,
  uploadDocument,
} from '@/lib/upload';
import { SCREEN_PAD } from '@/theme/layout';
import { t } from '@/theme/type';
import { AddRow } from './AddRow';
import { DocumentSheet } from './DocumentSheet';
import { ListRow } from './ListRow';
import { SectionLabel } from './SectionLabel';

type Props = {
  tripId: string;
  documents: TripDocument[];
};

type SheetState =
  | { mode: 'add'; file: PickedFile; title: string }
  | { mode: 'rename'; id: string; title: string };

/**
 * The OTHER DOCUMENTS section on Trip Detail.
 *
 * The Add button is a sibling below the rows, never a container around them.
 * Documents are per trip and there is no global documents screen: a boarding
 * pass belongs to the trip it is for, and a list of every file the user has
 * ever attached is a filing cabinet, not a travel app.
 */
export function TripDocuments({ tripId, documents }: Props) {
  const { addDocument, renameDoc, removeDocument } = useTrips();

  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function pick(source: () => Promise<PickedFile | null>) {
    setNote(null);
    try {
      const file = await source();
      if (!file) return;
      setFailed(null);
      setSheet({ mode: 'add', file, title: titleFromFilename(file.name) });
    } catch (error) {
      // A file too large, or photo access refused. Both are the user's to fix,
      // so they are said plainly rather than swallowed.
      setNote(error instanceof UploadError ? error.message : 'That file could not be used.');
    }
  }

  function add() {
    openAddDocument(
      () => void pick(pickDocumentFile),
      () => void pick(pickPhoto)
    );
  }

  async function submit(title: string) {
    if (!sheet) return;

    if (sheet.mode === 'rename') {
      renameDoc(sheet.id, title);
      setSheet(null);
      return;
    }

    setFailed(null);
    setProgress(0);

    try {
      const uploaded = await uploadDocument(tripId, sheet.file, setProgress);
      // Only now does a row exist. An upload that fails leaves nothing on
      // screen and nothing in the database.
      await addDocument(tripId, {
        title,
        fileUrl: uploaded.url,
        fileType: uploaded.mimeType,
        fileSize: uploaded.size,
      });
      setProgress(null);
      setSheet(null);
    } catch (error) {
      setProgress(null);
      setFailed(
        error instanceof UploadError ? error.message : 'That did not upload. Try again.'
      );
    }
  }

  async function open(document: TripDocument) {
    setNote(null);
    if (!isOpenable(document)) return;
    const opened = await openDocument(document);
    // Nothing is cached on device yet, so a document needs the network. Saying
    // so beats a preview that silently does nothing.
    if (!opened) setNote("You're offline");
  }

  return (
    <>
      {/*
        The label earns its place only once there is something under it. An
        empty section that announces itself, and then draws a dashed box to
        hold nothing, is two pieces of furniture for a room nobody is in.
      */}
      {documents.length > 0 ? <SectionLabel label="Other documents" /> : null}

      {documents.map((document, i) => (
        <ListRow
          key={document.id}
          icon={DocumentIcon}
          title={document.title}
          subtitle={documentSubtitle(document)}
          chevron={isOpenable(document)}
          last={i === documents.length - 1}
          onPress={isOpenable(document) ? () => void open(document) : undefined}
          onLongPress={() =>
            openDocumentMenu(
              document.title,
              () => setSheet({ mode: 'rename', id: document.id, title: document.title }),
              () => removeDocument(document.id)
            )
          }
        />
      ))}

      {/*
        The same quiet row whether this is the first document or the sixth.
        The dashed box it replaces was the loudest thing on a trip page that
        had nothing on it, which put the emphasis on paperwork.
      */}
      <AddRow label="Add document" onPress={add} />
      {note ? <Text style={[t('rowMeta'), styles.note]}>{note}</Text> : null}

      <DocumentSheet
        visible={sheet !== null}
        mode={sheet?.mode ?? 'add'}
        initialTitle={sheet?.title ?? ''}
        progress={progress}
        failed={failed}
        onClose={() => {
          setSheet(null);
          setFailed(null);
        }}
        onSubmit={(title) => void submit(title)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: SCREEN_PAD,
    paddingBottom: 10,
  },
});
