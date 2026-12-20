export function LogoMark({ className = "size-8" }: { className?: string }) {
  // A tilted card with a notch: the "loot drop" mark.
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect x="6" y="3" width="18" height="25" rx="4" transform="rotate(-10 15 15.5)" fill="#7c5cff" />
      <rect x="9" y="5" width="18" height="25" rx="4" transform="rotate(6 18 17.5)" fill="#0b0b13" stroke="#f5c451" strokeWidth="1.6" />
      <path d="M14.5 11.5v9.5h6" fill="none" stroke="#f5c451" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" transform="rotate(6 18 17.5)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-[19px] font-bold tracking-tight text-ink-100">LOOTLY</span>
    </span>
  );
}
