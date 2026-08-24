import {
  Building2,
  Coffee,
  FileText,
  Landmark,
  MapPin,
  Plane,
  TrainFront,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import type { ItemType } from '@/data/types';

/** Outlined, monochrome, uniform stroke. One icon per item type. */
const ICONS: Record<ItemType, LucideIcon> = {
  flight: Plane,
  train: TrainFront,
  hotel: Building2,
  food: Coffee,
  activity: Landmark,
  other: MapPin,
};

export function iconForType(type: ItemType): LucideIcon {
  return ICONS[type];
}

export const DocumentIcon = FileText;
