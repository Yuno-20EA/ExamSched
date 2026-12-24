export type BrandLogoVariant = 'full' | 'mark' | 'compact'

interface BrandLogoProps {
  variant?: BrandLogoVariant
  size?: number
  className?: string
  wordmarkClassName?: string
}

/**
 * ExamSched vector brand mark adapting automatically to all 5 Studio Glass themes
 * via CSS custom properties (--accent-primary, --ink-primary, --canvas-soft, --slot-*).
 * Combines: isometric 3D room cube, mortarboard-inspired schedule grid,
 * 3-node conflict-free graph coloring, and a minimalist countdown arc.
 */
export function BrandLogo({
  variant = 'full',
  size = 30,
  className = '',
  wordmarkClassName = '',
}: BrandLogoProps) {
  const isCompact = variant === 'compact'

  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0 transition-transform duration-200 ease-out motion-reduce:transition-none group-hover:scale-[1.05]"
    >
      {/* Countdown arc tick on outer right perimeter */}
      {!isCompact && (
        <>
          <path
            d="M29.5 6.8A16 16 0 0 1 35.8 20a16 16 0 0 1-5.2 11.8"
            stroke="rgb(var(--accent-primary))"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeDasharray="2.2 2.8"
            opacity="0.85"
          />
          <path
            d="M34.2 15.2l1.9-.6M34.5 24.8l1.9.6"
            stroke="rgb(var(--accent-primary))"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Isometric 3D cube shell (subtle translucent fill + crisp edges) */}
      <path
        d="M19 6.5L31 13.4v13.2L19 33.5 7 26.6V13.4L19 6.5Z"
        fill="rgb(var(--canvas-soft))"
        fillOpacity="0.92"
        stroke="rgb(var(--ink-primary))"
        strokeOpacity="0.72"
        strokeWidth={isCompact ? '2' : '1.45'}
        strokeLinejoin="round"
      />

      {/* Mortarboard-inspired schedule grid top face */}
      <path
        d="M19 6.5L31 13.4 19 20.3 7 13.4 19 6.5Z"
        fill="rgb(var(--accent-primary))"
        fillOpacity="0.16"
        stroke="rgb(var(--accent-primary))"
        strokeWidth={isCompact ? '1.8' : '1.35'}
        strokeLinejoin="round"
      />

      {/* Minimalist 2x2 exam schedule grid lines on top face */}
      <path
        d="M13 9.95l12 6.9M25 9.95l-12 6.9"
        stroke="rgb(var(--accent-primary))"
        strokeOpacity={isCompact ? '0.8' : '0.72'}
        strokeWidth={isCompact ? '1.3' : '1.15'}
        strokeLinecap="round"
      />

      {/* Cube vertical center spine */}
      <path
        d="M19 20.3v13.2"
        stroke="rgb(var(--ink-primary))"
        strokeOpacity="0.32"
        strokeWidth={isCompact ? '1.4' : '1.1'}
        strokeLinecap="round"
      />

      {/* Conflict-free graph edges linking 3 vertices */}
      <path
        d="M12.8 20.8L19 27.6L25.4 21.1L12.8 20.8Z"
        stroke="rgb(var(--ink-primary))"
        strokeOpacity="0.45"
        strokeWidth={isCompact ? '1.5' : '1.2'}
        strokeLinejoin="round"
      />

      {/* Graph vertex 1 (Slot 0 - Mint/Emerald) */}
      <circle
        cx="12.8"
        cy="20.8"
        r={isCompact ? '2.7' : '2.35'}
        fill="var(--slot-0)"
        stroke="rgb(var(--canvas-soft))"
        strokeWidth="0.9"
      />

      {/* Graph vertex 2 (Slot 1 - Sky/Blue) */}
      <circle
        cx="25.4"
        cy="21.1"
        r={isCompact ? '2.7' : '2.35'}
        fill="var(--slot-1)"
        stroke="rgb(var(--canvas-soft))"
        strokeWidth="0.9"
      />

      {/* Graph vertex 3 (Slot 2 - Amber/Focal) */}
      <circle
        cx="19"
        cy="27.6"
        r={isCompact ? '2.7' : '2.35'}
        fill="var(--slot-2)"
        stroke="rgb(var(--canvas-soft))"
        strokeWidth="0.9"
      />
    </svg>
  )

  if (variant === 'mark' || variant === 'compact') {
    return <span className={`inline-flex items-center justify-center ${className}`}>{mark}</span>
  }

  return (
    <span className={`group inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 ${className}`}>
      {mark}
      <span
        className={`font-display text-lg font-bold tracking-tight text-ink-primary transition-colors duration-200 group-hover:text-accent-primary ${wordmarkClassName}`}
      >
        ExamSched
      </span>
    </span>
  )
}
