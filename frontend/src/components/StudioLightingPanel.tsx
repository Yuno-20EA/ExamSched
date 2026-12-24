import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  CloudLightning,
  Moon,
  Sun,
  Sunrise,
  Sunset,
  X,
} from 'lucide-react'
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
        className="studio-tile studio-glass inline-flex items-center gap-2 rounded-full border border-hairline-strong bg-canvas-soft/80 px-3.5 py-1.5 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
      >
        <PresetIcon id={preset} active />
        <span>Ánh sáng: {activeMeta.label}</span>
        <span className="font-mono text-[11px] tabular-nums text-accent-primary">
          {brightness}%
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-ink-muted transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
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
              className="studio-tile inline-flex items-center gap-1 rounded-lg border border-hairline bg-canvas/65 px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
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
                <Sun className="h-4 w-4 text-accent-primary" strokeWidth={1.75} aria-hidden="true" />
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
  const props = { className: `h-4 w-4 shrink-0 ${colorClass}`, strokeWidth: 1.75, 'aria-hidden': true as const }
  if (id === 'morning') return <Sunrise {...props} />
  if (id === 'storm') return <CloudLightning {...props} />
  if (id === 'afternoon') return <Sun {...props} />
  if (id === 'sunset') return <Sunset {...props} />
  return <Moon {...props} />
}
