interface LogoProps {
  onDark?: boolean;
  compact?: boolean;
  className?: string;
}

export function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="14" fill="currentColor" opacity="0.13" />
      <path
        d="M10.5 15.5c0-2.5 2-4.5 4.5-4.5h18c2.5 0 4.5 2 4.5 4.5v11c0 2.5-2 4.5-4.5 4.5H24l-7.5 6v-6h-1.5c-2.5 0-4.5-2-4.5-4.5v-11Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.7"
        strokeLinejoin="round"
      />
      <path
        d="M16.5 17.5c4.2 0 4.2 7 8 7s3.8-7 8-7M16.5 24.5c4.2 0 4.2-7 8-7s3.8 7 8 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="35.4" cy="12.4" r="3.1" fill="#e96537" stroke="var(--sidebar-bg, #143b2b)" strokeWidth="1.5" />
    </svg>
  );
}

export function Logo({ onDark = false, compact = false, className = '' }: LogoProps) {
  return (
    <span className={`brand ${onDark ? 'brand--on-dark' : ''} ${className}`}>
      <BrandMark className="brand__mark" />
      {!compact && (
        <span className="brand__type">
          <span className="brand__name">lingoloom</span>
          <span className="brand__cn">语织</span>
        </span>
      )}
    </span>
  );
}
