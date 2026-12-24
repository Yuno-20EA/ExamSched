import { useEffect, useRef } from 'react'

export type StudioPreset = 'night' | 'morning' | 'afternoon' | 'sunset' | 'storm'

interface Props {
  preset: StudioPreset
  brightness: number // 10..100
}

interface AtmosphericSpec {
  shaftColor: string
  secondaryGlow: string
  particleRgb: string
  angleDeg: number
}

const ATMOSPHERE_SPECS: Record<StudioPreset, AtmosphericSpec> = {
  night: {
    shaftColor: '124, 232, 206',
    secondaryGlow: '243, 210, 162',
    particleRgb: '185, 243, 229',
    angleDeg: -24,
  },
  morning: {
    shaftColor: '245, 180, 96',
    secondaryGlow: '255, 232, 186',
    particleRgb: '217, 119, 6',
    angleDeg: -28,
  },
  afternoon: {
    shaftColor: '59, 130, 246',
    secondaryGlow: '186, 230, 253',
    particleRgb: '15, 76, 129',
    angleDeg: -16,
  },
  sunset: {
    shaftColor: '249, 115, 22',
    secondaryGlow: '244, 63, 94',
    particleRgb: '251, 146, 60',
    angleDeg: -38,
  },
  storm: {
    shaftColor: '56, 189, 248',
    secondaryGlow: '100, 116, 139',
    particleRgb: '148, 214, 247',
    angleDeg: -20,
  },
}

interface Mote {
  x: number
  y: number
  speedX: number
  speedY: number
  size: number
  len: number
  alpha: number
}

export function StudioAtmosphere({ preset, brightness }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const spec = ATMOSPHERE_SPECS[preset]
  const normBrightness = Math.max(0.1, Math.min(1, brightness / 100))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const isStorm = preset === 'storm'
    const isSunset = preset === 'sunset'
    const count = isStorm ? 56 : isSunset ? 20 : 28
    const motes: Mote[] = []
    let width = 0
    let height = 0
    let rafId = 0

    const resize = () => {
      width = Math.max(320, window.innerWidth)
      height = Math.max(320, window.innerHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const seedMotes = () => {
      motes.length = 0
      for (let i = 0; i < count; i++) {
        const s1 = Math.sin(i * 19.37) * 43758.5453
        const s2 = Math.sin(i * 73.13) * 19384.2345
        const rx = s1 - Math.floor(s1)
        const ry = s2 - Math.floor(s2)
        motes.push({
          x: rx * width,
          y: ry * height,
          speedX: isStorm
            ? -0.55 - (i % 3) * 0.18
            : (i % 2 === 0 ? 1 : -1) * (isSunset ? 0.05 + (i % 3) * 0.02 : 0.08 + (i % 4) * 0.03),
          speedY: isStorm ? 4.2 + (i % 5) * 0.8 : isSunset ? -0.08 - (i % 3) * 0.03 : -0.12 - (i % 3) * 0.04,
          size: isStorm ? 0.9 : isSunset ? 5 + (i % 4) * 4.5 : 1.1 + (i % 3) * 0.55,
          len: isStorm ? 12 + (i % 4) * 6 : 0,
          alpha: isStorm
            ? 0.16 + (i % 4) * 0.05
            : isSunset
              ? 0.12 + (i % 4) * 0.055
              : 0.14 + (i % 4) * 0.06,
        })
      }
    }

    resize()
    seedMotes()

    const draw = () => {
      ctx.clearRect(0, 0, width, height)

      for (let i = 0; i < motes.length; i++) {
        const m = motes[i]
        if (!reducedMotion) {
          m.x += m.speedX
          m.y += m.speedY
          if (m.x < -30) m.x = width + 30
          if (m.x > width + 30) m.x = -30
          if (m.y < -30) m.y = height + 30
          if (m.y > height + 30) m.y = -30
        }

        const effectiveAlpha = m.alpha * (0.35 + normBrightness * 0.65)
        if (isStorm) {
          ctx.strokeStyle = `rgba(${spec.particleRgb}, ${effectiveAlpha.toFixed(3)})`
          ctx.lineWidth = m.size
          ctx.beginPath()
          ctx.moveTo(m.x, m.y)
          ctx.lineTo(m.x + m.speedX * 1.8, m.y + m.len)
          ctx.stroke()
        } else if (isSunset) {
          const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.size)
          grad.addColorStop(0, `rgba(${spec.particleRgb}, ${(effectiveAlpha * 1.15).toFixed(3)})`)
          grad.addColorStop(0.45, `rgba(${spec.shaftColor}, ${(effectiveAlpha * 0.45).toFixed(3)})`)
          grad.addColorStop(1, `rgba(${spec.shaftColor}, 0)`)
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.fillStyle = `rgba(${spec.particleRgb}, ${effectiveAlpha.toFixed(3)})`
          ctx.beginPath()
          ctx.arc(m.x, m.y, m.size, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw)
      }
    }

    draw()
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('resize', resize)
      if (rafId) window.cancelAnimationFrame(rafId)
    }
  }, [preset, normBrightness, spec.particleRgb])

  const shaftOpacity = (0.09 + normBrightness * 0.14).toFixed(3)
  const secondaryOpacity = (0.06 + normBrightness * 0.1).toFixed(3)

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
      {/* Studio window ambient light shafts */}
      <div
        className="absolute -top-1/3 left-[-10%] h-[140%] w-[60%] blur-3xl transition-opacity duration-500"
        style={{
          transform: `rotate(${spec.angleDeg}deg)`,
          background: `linear-gradient(125deg, rgba(${spec.shaftColor}, ${shaftOpacity}) 0%, rgba(${spec.shaftColor}, 0.02) 60%, transparent 100%)`,
        }}
      />
      <div
        className="absolute -top-1/4 right-[-8%] h-[110%] w-[45%] blur-3xl transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 70% 25%, rgba(${spec.secondaryGlow}, ${secondaryOpacity}) 0%, transparent 65%)`,
        }}
      />

      {/* Subtle architectural window frame lines */}
      <div
        className="absolute inset-0 opacity-30 transition-opacity duration-500"
        style={{
          backgroundImage: `linear-gradient(to right, rgb(var(--hairline) / 0.35) 1px, transparent 1px), linear-gradient(to bottom, rgb(var(--hairline) / 0.25) 1px, transparent 1px)`,
          backgroundSize: '120px 120px',
          maskImage: 'radial-gradient(ellipse 85% 70% at 50% 20%, black 25%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 85% 70% at 50% 20%, black 25%, transparent 100%)',
        }}
      />

      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
