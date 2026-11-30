import {
  TextAlignLeftIcon,
  GraduationCapIcon,
  BriefcaseIcon,
  BuildingsIcon,
  KanbanIcon,
  WrenchIcon,
  MedalIcon,
  HandHeartIcon,
  TrophyIcon,
  BookOpenIcon,
  TranslateIcon,
  HeartIcon,
  RowsIcon,
  ListIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { BuiltInSectionKind, SectionLayout } from '@shared/types/resume';

export const PRESET_ICONS: Record<BuiltInSectionKind, PhosphorIcon> = {
  summary: TextAlignLeftIcon,
  education: GraduationCapIcon,
  experience: BriefcaseIcon,
  internships: BuildingsIcon,
  projects: KanbanIcon,
  skills: WrenchIcon,
  certifications: MedalIcon,
  volunteering: HandHeartIcon,
  awards: TrophyIcon,
  publications: BookOpenIcon,
  languages: TranslateIcon,
  interests: HeartIcon,
};

/** A custom section has no kind to go by, so its icon shows its shape. */
export const CUSTOM_ICONS: Record<SectionLayout, PhosphorIcon> = {
  entries: RowsIcon,
  lines: ListIcon,
};
