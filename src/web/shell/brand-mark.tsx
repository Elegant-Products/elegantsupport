/** The Elegant Products speed-trails mark on a claret tile. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="8" fill="var(--es-brand-500)" />
      <rect x="7" y="10" width="10" height="2.5" rx="1.25" fill="white" opacity="0.45" />
      <rect x="9" y="15" width="13" height="2.5" rx="1.25" fill="white" opacity="0.7" />
      <rect x="11" y="20" width="15" height="2.5" rx="1.25" fill="white" />
    </svg>
  );
}
