import { usePreviewStore, type VersionPreview } from '@/stores/previewStore';
import { useResumeStore } from '@/stores/resumeStore';
import { diffFormatting } from '@/lib/resume/changes/diffFormatting';
import { diffResumes } from '@/lib/resume/changes/diffResumes';

/**
 * Compares a version being read with the draft as it is now. Returns null when no version is
 * given. The banner passes a version it keeps on screen while it leaves, after the store has
 * already let it go.
 */
export function useVersionComparison(preview: VersionPreview | null) {
  const schemaVersion = useResumeStore((s) => s.schemaVersion);
  const contact = useResumeStore((s) => s.contact);
  const sections = useResumeStore((s) => s.sections);
  if (!preview) return null;
  const draft = { schemaVersion, contact, sections };
  const versionDoc = preview.version.doc;
  return {
    preview,
    draft,
    diff: diffResumes(draft, versionDoc),
    formatting: diffFormatting(draft, versionDoc),
  };
}

/** Compares the version being read in the sheet with the draft. Returns null while none is read. */
export function useVersionPreviewComparison() {
  return useVersionComparison(usePreviewStore((s) => s.preview));
}

export type VersionPreviewComparison = NonNullable<ReturnType<typeof useVersionComparison>>;
