import {
  SealCheckIcon,
  BriefcaseIcon,
  CodeIcon,
  GlobeIcon,
  EnvelopeIcon,
  MapPinIcon,
  PhoneIcon,
  TextTIcon,
  type Icon as PhosphorIcon,
} from '@phosphor-icons/react';
import type { HeaderItemKind } from '@shared/types/resume';

export const HEADER_ICONS: Record<HeaderItemKind, PhosphorIcon> = {
  phone: PhoneIcon,
  email: EnvelopeIcon,
  linkedin: BriefcaseIcon,
  github: CodeIcon,
  site: GlobeIcon,
  location: MapPinIcon,
  auth: SealCheckIcon,
  custom: TextTIcon,
};
