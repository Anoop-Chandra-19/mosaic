import type { Icon as PhosphorIcon } from '@phosphor-icons/react';
import {
  ClockIcon,
  CircleHalfIcon,
  DatabaseIcon,
  FileTextIcon,
  InfoIcon,
  KeyboardIcon,
  GearIcon,
  ShieldIcon,
  SparkleIcon,
} from '@phosphor-icons/react';
import type { SettingsSectionId } from '@/types/settings';

export interface SettingsSection {
  id: SettingsSectionId;
  label: string;
  /** The line under the section's heading. */
  description: string;
  icon: PhosphorIcon;
}

export interface SettingsGroup {
  /** No label for the group that holds About on its own. */
  label: string | null;
  sections: SettingsSection[];
}

export const SETTINGS_GROUPS: SettingsGroup[] = [
  {
    label: 'Workspace',
    sections: [
      {
        id: 'general',
        label: 'General',
        description: 'How Mosaic behaves on this computer.',
        icon: GearIcon,
      },
      {
        id: 'appearance',
        label: 'Appearance',
        description: 'Chrome only. The resume page is always black on white.',
        icon: CircleHalfIcon,
      },
      {
        id: 'document',
        label: 'Document',
        description: 'How the page is set up. Its metrics stay on the 18pt leading grid.',
        icon: FileTextIcon,
      },
      {
        id: 'history',
        label: 'History',
        description:
          'Your draft is written to disk as you type, always, with nothing to turn on. History is separate: the versions you name, plus automatic snapshots at the moments below. Every row can be named or deleted.',
        icon: ClockIcon,
      },
      {
        id: 'keys',
        label: 'Keyboard shortcuts',
        // The section adds the keys that open the sheet, as they are bound now.
        description: 'Every shortcut, grouped by where it works.',
        icon: KeyboardIcon,
      },
    ],
  },
  {
    label: 'Intelligence',
    sections: [
      {
        id: 'ai',
        label: 'AI assistant',
        description: 'Optional, bring-your-own-key, and reviewable.',
        icon: SparkleIcon,
      },
    ],
  },
  {
    label: 'Your data',
    sections: [
      {
        id: 'portability',
        label: 'Import & export',
        description:
          'Your content is yours. Everything here works offline, and nothing is locked to Mosaic.',
        icon: DatabaseIcon,
      },
      {
        id: 'privacy',
        label: 'Privacy',
        description: 'Mosaic has no account, no telemetry, and no server.',
        icon: ShieldIcon,
      },
    ],
  },
  {
    label: null,
    sections: [
      {
        id: 'about',
        label: 'About',
        description: 'Local-first resume builder.',
        icon: InfoIcon,
      },
    ],
  },
];

export const SETTINGS_SECTION_BY_ID = Object.fromEntries(
  SETTINGS_GROUPS.flatMap((group) => group.sections).map((section) => [section.id, section])
) as Record<SettingsSectionId, SettingsSection>;
