'use client';

interface DietIconProps {
  vegType: string;
}

export function DietIcon({ vegType }: DietIconProps) {
  const t = vegType.toLowerCase();
  const isVeg = t === 'veg' || t === 'jain';
  const isEgg = t === 'egg' || t === 'eggetarian';
  const label = isVeg ? 'Vegetarian' : isEgg ? 'Contains egg' : 'Non-vegetarian';

  if (isVeg) {
    return (
      <span
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border-[1.5px] border-veg bg-surface"
        title={label}
        aria-label={label}
      >
        <span className="h-2 w-2 rounded-full bg-veg" />
      </span>
    );
  }

  if (isEgg) {
    return (
      <span
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border-[1.5px] border-amberwarn bg-surface"
        title={label}
        aria-label={label}
      >
        <span className="h-2 w-2 rounded-full bg-amberwarn" />
      </span>
    );
  }

  return (
    <span
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border-[1.5px] border-alert bg-surface"
      title={label}
      aria-label={label}
    >
      <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-alert" aria-hidden="true">
        <polygon points="5,1.5 9,8.5 1,8.5" />
      </svg>
    </span>
  );
}

export function BrandMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-lg bg-brand text-limechip ${className}`}
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4.5 w-4.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M5 19c4-1 9-4 12-12C9 7 5 11 5 19z" />
        <path d="M5 19l6-6" />
      </svg>
    </span>
  );
}
