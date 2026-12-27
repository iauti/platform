'use client';
import { useId, useState } from 'react';
import { segmentedGroup, segmentedOption } from '@/components/ui';

/**
 * Tabs over server-rendered panels from md up; below that every panel is shown, one after the
 * other, so a phone scrolls through the examples instead of tapping tabs. Without JavaScript the
 * first panel shows on wide screens.
 */
export function ExampleTabs({ label, tabs, children }: { label: string; tabs: string[]; children: React.ReactNode[] }) {
  const [active, setActive] = useState(0);
  const id = useId();
  return (
    <div className="flex flex-col gap-8">
      {/* Wrapped: the group's own inline-flex would override `hidden`. */}
      <div className="hidden md:block">
      <div role="tablist" aria-label={label} className={segmentedGroup('track')}>
        {tabs.map((tab, i) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`${id}-tab-${i}`}
            aria-selected={i === active}
            aria-controls={`${id}-panel-${i}`}
            onClick={() => setActive(i)}
            className={segmentedOption(i === active)}
          >
            {tab}
          </button>
        ))}
      </div>
      </div>
      {children.map((panel, i) => (
        <div key={tabs[i]} role="tabpanel" id={`${id}-panel-${i}`} aria-labelledby={`${id}-tab-${i}`} className={i === active ? '' : 'md:hidden'}>
          {panel}
        </div>
      ))}
    </div>
  );
}
