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
    <div ref={containerRef} className="relative z-30 inline-flex flex-col items-end">
      {/* Compact top-right trigger */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Ánh sáng không gian — Mở bảng điều chỉnh ánh sáng"
        className="studio-tile studio-glass inline-flex items-center gap-2 rounded-full border border-hairline-strong bg-canvas-soft/90 px-3.5 py-1.5 text-xs font-medium text-ink-primary hover:border-accent-primary whitespace-nowrap"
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

      {/* Solid elevated popover so nothing bleeds through or truncates */}
      {open && (
        <section
          aria-label="Bảng điều chỉnh ánh sáng Studio Glass"
          className="absolute right-0 top-full z-50 mt-2 w-[320px] sm:w-[410px] rounded-2xl border border-hairline-strong bg-canvas-soft p-4 space-y-3.5 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-sm font-bold text-ink-primary">
                Ánh sáng không gian
              </h2>
              <p className="text-[11px] leading-snug text-ink-secondary">
                Chọn tông màu nền và độ sáng dịu mắt khi dùng lâu
              </p>
            </div>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-hairline-strong bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink-primary whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.8} aria-hidden="true" />
              <span>Đóng</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {STUDIO_PRESETS.map((item, idx) => {
              const active = preset === item.id
              const spanFull = idx === STUDIO_PRESETS.length - 1
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectPreset(item.id, item.defaultBrightness)}
                  className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                    spanFull ? 'sm:col-span-2' : ''
                  } ${
                    active
                      ? 'border-accent-primary bg-accent-primary/15 text-ink-primary'
                      : 'border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink-primary'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
                      <PresetIcon id={item.id} active={active} />
                      <span>{item.label}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                      {item.defaultBrightness}%
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-ink-secondary">{item.detail}</p>
                </button>
              )
            })}
          </div>

          {/* Clear full-width brightness slider */}
          <div className="space-y-2 rounded-xl border border-hairline bg-canvas px-3.5 py-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-ink-primary">
                <Sun className="h-3.5 w-3.5 text-accent-primary" strokeWidth={1.9} aria-hidden="true" />
                <span>Độ sáng nền</span>
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-accent-primary">
                {brightness}%
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={brightness}
              aria-label="Điều chỉnh độ sáng cửa sổ"
              onChange={(e) => onChangeBrightness(Number(e.target.value))}
              className="w-full cursor-pointer accent-accent-primary"
            />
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
