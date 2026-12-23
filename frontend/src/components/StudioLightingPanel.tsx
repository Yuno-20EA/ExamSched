import { useEffect, useRef, useState } from 'react'
import type { StudioPreset } from './StudioAtmosphere'

export interface PresetMeta {
  id: StudioPreset
  label: string
  detail: string
  defaultBrightness: number
  areaClass: string
}

export const STUDIO_PRESETS: PresetMeta[] = [
  {
    id: 'morning',
    label: 'Ban mai',
    detail: 'Nắng sớm dịu qua cửa sổ',
    defaultBrightness: 78,
    areaClass: 'col-span-2 row-span-2',
  },
  {
    id: 'storm',
    label: 'Cơn mưa',
    detail: 'Mưa nhẹ trên kính, sắc lam trầm',
    defaultBrightness: 36,
    areaClass: 'col-span-2',
  },
  {
    id: 'afternoon',
    label: 'Buổi trưa',
    detail: 'Ánh sáng ban ngày rõ nét',
    defaultBrightness: 100,
    areaClass: 'col-span-1',
  },
  {
    id: 'sunset',
    label: 'Hoàng hôn',
    detail: 'Ánh cam trầm ấm cuối ngày',
    defaultBrightness: 64,
    areaClass: 'col-span-2',
  },
  {
    id: 'night',
    label: 'Đêm khuya',
    detail: 'Ánh trăng bạc, đèn bàn ấm',
    defaultBrightness: 22,
    areaClass: 'col-span-1',
  },
]

interface Props {
  preset: StudioPreset
  brightness: number
  onSelectPreset: (preset: StudioPreset, defaultBrightness: number) => void
  onChangeBrightness: (value: number) => void
}

export function StudioLightingPanel({
  preset,
  brightness,
  onSelectPreset,
  onChangeBrightness,
}: Props) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const activeMeta = STUDIO_PRESETS.find((item) => item.id === preset) ?? STUDIO_PRESETS[4]

  useEffect(() => {
    if (!open) return
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      window.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div ref={containerRef} className="relative z-20 inline-flex flex-col items-end">
      {/* Compact top-right trigger directly beneath "Hướng dẫn sử dụng" */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Ánh sáng không gian — Mở bảng điều chỉnh ánh sáng"
        className="studio-tile studio-glass inline-flex items-center gap-2.5 rounded-lg border border-hairline-strong bg-canvas-soft/80 px-3.5 py-2 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
      >
        <PresetIcon id={preset} active />
        <span>Ánh sáng: {activeMeta.label}</span>
        <span className="font-mono text-[11px] tabular-nums text-accent-primary">
          {brightness}%
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className={`h-3.5 w-3.5 text-ink-muted transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {/* Floating Studio Glass Bento Popover */}
      {open && (
        <section
          aria-label="Bảng điều chỉnh ánh sáng Studio Glass"
          className="studio-glass absolute right-0 top-full mt-2 w-[340px] sm:w-[400px] rounded-2xl border border-hairline-strong bg-canvas-soft/95 p-4 space-y-3 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-ink-primary">
                Ánh sáng không gian
              </h2>
              <p className="text-[11px] text-ink-muted">
                Chọn bầu không khí hoặc kéo độ sáng cửa sổ cho dễ nhìn nhất
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="studio-tile rounded-lg border border-hairline bg-canvas/65 px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap"
            >
              Đóng
            </button>
          </div>

          <div className="grid grid-cols-5 gap-2.5">
            {/* Left 4 columns: 5 Studio Glass bento preset tiles */}
            <div className="col-span-4 grid grid-cols-4 auto-rows-[64px] gap-2">
              {STUDIO_PRESETS.map((item) => {
                const active = preset === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectPreset(item.id, item.defaultBrightness)}
                    className={`studio-tile relative flex flex-col justify-between overflow-hidden rounded-xl border p-2 text-left ${item.areaClass} ${
                      active
                        ? 'border-accent-primary bg-accent-primary/15 text-ink-primary'
                        : 'border-hairline bg-canvas/55 text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
                    }`}
                  >
                    <div className="flex w-full items-start justify-between gap-1">
                      <PresetIcon id={item.id} active={active} />
                      <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                        {item.defaultBrightness}%
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-ink-primary">
                        {item.label}
                      </div>
                      {item.id !== 'afternoon' && item.id !== 'night' && (
                        <div className="truncate text-[10px] text-ink-muted">{item.detail}</div>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Right column: Vertical Studio brightness dimmer */}
            <div className="col-span-1 relative flex flex-col items-center justify-between overflow-hidden rounded-xl border border-hairline bg-canvas/55 p-2">
              <span className="relative z-10 font-mono text-[11px] font-semibold tabular-nums text-ink-primary">
                {brightness}%
              </span>

              <div
                className="pointer-events-none absolute inset-0 origin-bottom bg-accent-primary/20 transition-transform duration-150"
                style={{ transform: `scaleY(${brightness / 100})` }}
              />

              <div className="relative z-10 flex flex-col items-center gap-1 text-center">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  className="h-4 w-4 text-accent-primary"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                </svg>
                <span className="text-[10px] font-medium text-ink-secondary leading-tight">
                  Độ sáng
                </span>
              </div>

              <input
                type="range"
                min={10}
                max={100}
                value={brightness}
                aria-label="Điều chỉnh độ sáng cửa sổ"
                onChange={(e) => onChangeBrightness(Number(e.target.value))}
                className="relative z-10 w-full cursor-pointer accent-accent-primary"
              />
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

function PresetIcon({ id, active }: { id: StudioPreset; active: boolean }) {
  const colorClass = active ? 'text-accent-primary' : 'text-ink-muted'
  if (id === 'morning') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${colorClass}`} aria-hidden="true">
        <path d="M12 10V3M5.6 12.6l-1.4-1.4M18.4 12.6l1.4-1.4M3 17h18M7 17a5 5 0 0 1 10 0" />
      </svg>
    )
  }
  if (id === 'storm') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${colorClass}`} aria-hidden="true">
        <path d="M17.5 16a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7.2 6.8 3.5 3.5 0 0 0 6.5 14" />
        <path d="M13 13l-2 4h3l-2 4" />
      </svg>
    )
  }
  if (id === 'afternoon') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${colorClass}`} aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2" />
      </svg>
    )
  }
  if (id === 'sunset') {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${colorClass}`} aria-hidden="true">
        <path d="M12 10V4M4 16h16M7 16a5 5 0 0 1 10 0M8 20h8" />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className={`h-4 w-4 ${colorClass}`} aria-hidden="true">
      <path d="M20 14.5A7.5 7.5 0 0 1 9.5 4a7.5 7.5 0 1 0 10.5 10.5Z" />
    </svg>
  )
}
