import {
  Briefcase,
  CalendarClock,
  Camera,
  Compass,
  Croissant,
  FileText,
  GitCompare,
  Shirt,
  UtensilsCrossed,
} from 'lucide-react';
import {
  EXAMPLE_LIBRARY,
  type ExampleId,
  type ExampleRequestItem,
} from '../data/exampleLibrary';
import { useLanguage } from '../i18n';

interface ExampleLibraryProps {
  readonly selectedId?: ExampleId | null;
  readonly onSelect: (item: ExampleRequestItem) => void;
  readonly compact?: boolean;
}

function getExampleIcon(id: ExampleId) {
  switch (id) {
    case 'walkthrough':
      return <FileText size={16} aria-hidden="true" />;
    case 'bakery':
      return <Croissant size={16} aria-hidden="true" />;
    case 'clothing':
      return <Shirt size={16} aria-hidden="true" />;
    case 'portfolio':
      return <Briefcase size={16} aria-hidden="true" />;
    case 'restaurant':
      return <UtensilsCrossed size={16} aria-hidden="true" />;
    case 'photography':
      return <Camera size={16} aria-hidden="true" />;
    case 'travel':
      return <Compass size={16} aria-hidden="true" />;
    case 'appointment':
      return <CalendarClock size={16} aria-hidden="true" />;
    case 'conflicting':
      return <GitCompare size={16} aria-hidden="true" />;
  }
}

export function ExampleLibrary({
  selectedId = null,
  onSelect,
  compact = false,
}: ExampleLibraryProps) {
  const { t } = useLanguage();

  return (
    <ul className="example-list">
      {EXAMPLE_LIBRARY.map((item, idx) => {
        const copy = t.examples[item.id];
        const isActive = selectedId === item.id;
        const num = String(idx + 1).padStart(2, '0');
        return (
          <li key={item.id}>
            <button
              type="button"
              className="example-item-btn"
              data-active={isActive ? 'true' : 'false'}
              onClick={() => onSelect(item)}
            >
              <span className="example-item-num" aria-hidden="true">{num}</span>
              <span className="example-item-icon">{getExampleIcon(item.id)}</span>
              <span className="example-item-copy">
                <span className="example-item-title">
                  {copy?.title ?? item.id}
                </span>
                {!compact && copy?.description && (
                  <span className="example-item-desc">{copy.description}</span>
                )}
              </span>
              <span className="example-item-arrow" aria-hidden="true">↗</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
