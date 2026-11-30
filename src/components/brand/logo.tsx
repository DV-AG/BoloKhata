interface LogoProps {
  size?: number;
  withWordmark?: boolean;
}

/** BoloKhata mark: a speech bubble carrying a voice waveform. */
export function Logo({ size = 40, withWordmark = true }: LogoProps) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <rect width="64" height="64" rx="16" fill="var(--color-brand)" />
        <path
          d="M16 18h32a6 6 0 0 1 6 6v14a6 6 0 0 1-6 6H30l-9 7v-7h-5a6 6 0 0 1-6-6V24a6 6 0 0 1 6-6z"
          fill="var(--color-paper)"
        />
        <rect x="19" y="28" width="4" height="6" rx="2" fill="var(--color-marigold)" />
        <rect x="26" y="24" width="4" height="14" rx="2" fill="var(--color-marigold)" />
        <rect x="33" y="26" width="4" height="10" rx="2" fill="var(--color-marigold)" />
        <rect x="40" y="29" width="4" height="4" rx="2" fill="var(--color-marigold)" />
      </svg>
      {withWordmark ? (
        <span className="font-display text-2xl font-bold tracking-tight text-ink">
          Bolo<span className="text-brand">Khata</span>
        </span>
      ) : (
        <span className="sr-only">BoloKhata</span>
      )}
    </span>
  );
}
