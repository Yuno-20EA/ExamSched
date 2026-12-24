import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Eye,
  Focus,
  Loader2,
  Presentation,
  Save,
  X,
} from 'lucide-react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { getRoomsLayout, updateRoomLayout } from '../api/client'
import type { RoomLayoutView, SeatOccupant, SeatOverrideKind } from '../types/api'
import type { StudioPreset } from './StudioAtmosphere'

interface Props {
  runId: string
  preset: StudioPreset
  isAdmin: boolean
  initialRoomId?: string | null
  highlightStudentCode?: string | null
  slotsPerDay?: number
}

type CameraPresetKey = 'overview' | 'podium' | 'top' | 'seat'

const _targetVec = new THREE.Vector3()
const _posVec = new THREE.Vector3()

const LIGHTING_BY_PRESET: Record<
  StudioPreset,
  {
    bg: number
    fog: number
    hemiSky: number
    hemiGround: number
    hemiInt: number
    keyColor: number
    keyInt: number
    rimColor: number
    rimInt: number
    floorBase: string
    wallColor: number
  }
> = {
  night: {
    bg: 0x131818,
    fog: 0x131818,
    hemiSky: 0x6ea8a1,
    hemiGround: 0x1a2020,
    hemiInt: 0.72,
    keyColor: 0xffe4bd,
    keyInt: 1.85,
    rimColor: 0x7ce8ce,
    rimInt: 0.75,
    floorBase: '#202928',
    wallColor: 0x1d2625,
  },
  morning: {
    bg: 0xefe7da,
    fog: 0xefe7da,
    hemiSky: 0xfff7e8,
    hemiGround: 0xc9b49b,
    hemiInt: 1.05,
    keyColor: 0xffe3b0,
    keyInt: 2.1,
    rimColor: 0xffffff,
    rimInt: 0.6,
    floorBase: '#c8b296',
    wallColor: 0xf4ede2,
  },
  afternoon: {
    bg: 0xe6edf4,
    fog: 0xe6edf4,
    hemiSky: 0xf8fbff,
    hemiGround: 0xbac7d6,
    hemiInt: 1.1,
    keyColor: 0xffffff,
    keyInt: 2.0,
    rimColor: 0x93c5fd,
    rimInt: 0.6,
    floorBase: '#cbd4de',
    wallColor: 0xf2f5f9,
  },
  sunset: {
    bg: 0x1d1512,
    fog: 0x1d1512,
    hemiSky: 0xf59e0b,
    hemiGround: 0x241914,
    hemiInt: 0.65,
    keyColor: 0xffb36b,
    keyInt: 2.0,
    rimColor: 0xfb923c,
    rimInt: 0.85,
    floorBase: '#2b1e18',
    wallColor: 0x2a1f1a,
  },
  storm: {
    bg: 0x0f161b,
    fog: 0x0f161b,
    hemiSky: 0x5da9cc,
    hemiGround: 0x131c22,
    hemiInt: 0.72,
    keyColor: 0xc8e4f5,
    keyInt: 1.7,
    rimColor: 0x38bdf8,
    rimInt: 0.8,
    floorBase: '#1a252d',
    wallColor: 0x172129,
  },
}

function createFloorTexture(baseHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 512
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = baseHex
    ctx.fillRect(0, 0, 512, 512)
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'
    ctx.lineWidth = 2
    const step = 64
    for (let i = 0; i <= 512; i += step) {
      ctx.beginPath()
      ctx.moveTo(i, 0)
      ctx.lineTo(i, 512)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(0, i)
      ctx.lineTo(512, i)
      ctx.stroke()
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.08)'
    for (let y = 0; y < 512; y += 32) {
      ctx.beginPath()
      ctx.moveTo(0, y + 16)
      ctx.lineTo(512, y + 16)
      ctx.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(4, 4)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createBoardTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 768
  c.height = 256
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#1d3c34'
    ctx.fillRect(0, 0, 768, 256)
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = 6
    ctx.strokeRect(10, 10, 748, 236)
    ctx.fillStyle = '#edf7f4'
    ctx.font = 'bold 42px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(title, 384, 112)
    ctx.fillStyle = '#9fe2cf'
    ctx.font = '26px sans-serif'
    ctx.fillText(subtitle, 384, 166)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function createSeatLabelTexture(label: string, subLabel: string, bgHex: string, fgHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 160
  c.height = 80
  const ctx = c.getContext('2d')
  if (ctx) {
    ctx.fillStyle = bgHex
    ctx.fillRect(0, 0, 160, 80)
    ctx.fillStyle = fgHex
    ctx.font = 'bold 28px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(label, 80, 34)
    if (subLabel) {
      ctx.font = '18px monospace'
      ctx.fillText(subLabel.slice(0, 10), 80, 62)
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return true
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER
    const gpu = String(gl.getParameter(param))
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)
  } catch {
    return true
  }
}

export function Classroom3DView({
  runId,
  preset,
  isAdmin,
  initialRoomId = null,
  highlightStudentCode = null,
  slotsPerDay = 3,
}: Props) {
  const [rooms, setRooms] = useState<RoomLayoutView[]>([])
  const [selectedRoomId, setSelectedRoomId] = useState<string>('')
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [webglFallback, setWebglFallback] = useState(false)

  // Customizable seating geometry
  const [rows, setRows] = useState(5)
  const [cols, setCols] = useState(4)
  const [seatsPerDesk, setSeatsPerDesk] = useState(2)
  const [seatOverrides, setSeatOverrides] = useState<Record<string, SeatOverrideKind>>({})
  const [saving, setSaving] = useState(false)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [dockOpen, setDockOpen] = useState(true)
  const [selectedSeat, setSelectedSeat] = useState<SeatOccupant | null>(null)

  const mountRef = useRef<HTMLDivElement>(null)
  const selectedSeatRef = useRef<SeatOccupant | null>(null)
  selectedSeatRef.current = selectedSeat
  const highlightCodeRef = useRef<string | null>(highlightStudentCode)
  highlightCodeRef.current = highlightStudentCode

  // Scene refs updated imperatively without tearing down WebGL canvas
  const sceneStateRef = useRef<{
    scene: THREE.Scene
    camera: THREE.PerspectiveCamera
    renderer: THREE.WebGLRenderer
    controls: OrbitControls
    hemi: THREE.HemisphereLight
    keyLight: THREE.DirectionalLight
    rimLight: THREE.DirectionalLight
    roomGroup: THREE.Group
    furnitureGroup: THREE.Group
    clickableMeshes: THREE.Object3D[]
    seatPositions: Map<string, THREE.Vector3>
    requestRender: () => void
    setCameraGoal: (pos: THREE.Vector3, target: THREE.Vector3) => void
    disposables: Array<{ dispose: () => void }>
    isSoftwareGl: boolean
  } | null>(null)

  const loadRooms = useCallback(
    async (slotFilter?: number | null) => {
      setLoading(true)
      setError(null)
      try {
        const res = await getRoomsLayout(
          runId,
          slotFilter,
          !isAdmin ? highlightStudentCode ?? null : null,
        )
        setRooms(res.rooms)
        if (res.rooms.length > 0) {
          const preferred =
            res.rooms.find((r) => r.config.room_id === (selectedRoomId || initialRoomId)) ??
            res.rooms[0]
          setSelectedRoomId(preferred.config.room_id)
          setSelectedSlot(preferred.active_slot)
          setRows(preferred.config.rows)
          setCols(preferred.config.cols)
          setSeatsPerDesk(preferred.config.seats_per_desk)
          setSeatOverrides(preferred.config.seat_overrides)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không tải được sơ đồ phòng thi.')
      } finally {
        setLoading(false)
      }
    },
    [runId, initialRoomId, selectedRoomId, isAdmin, highlightStudentCode],
  )

  useEffect(() => {
    void loadRooms(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId])

  useEffect(() => {
    if (initialRoomId && rooms.some((r) => r.config.room_id === initialRoomId)) {
      const target = rooms.find((r) => r.config.room_id === initialRoomId)!
      setSelectedRoomId(target.config.room_id)
      setSelectedSlot(target.active_slot)
      setRows(target.config.rows)
      setCols(target.config.cols)
      setSeatsPerDesk(target.config.seats_per_desk)
      setSeatOverrides(target.config.seat_overrides)
    }
  }, [initialRoomId, rooms])

  const activeRoom = useMemo(
    () => rooms.find((r) => r.config.room_id === selectedRoomId) ?? rooms[0] ?? null,
    [rooms, selectedRoomId],
  )

  // Live preview of seat grid using user-edited rows/cols/seatsPerDesk + current slot occupants
  const previewSeats = useMemo<SeatOccupant[]>(() => {
    if (!activeRoom) return []
    const queue = activeRoom.occupants.filter((o) => o.student_id !== null)
    const total = rows * cols * seatsPerDesk
    const out: SeatOccupant[] = []
    let q = 0
    for (let s = 0; s < total; s++) {
      const perRow = cols * seatsPerDesk
      const rowIdx = Math.floor(s / perRow)
      const inRow = s % perRow
      const colIdx = Math.floor(inRow / seatsPerDesk)
      const seatPos = inRow % seatsPerDesk
      const rowLetter = String.fromCharCode(65 + (rowIdx % 26))
      const seatCode = `${rowLetter}${String(colIdx * seatsPerDesk + seatPos + 1).padStart(2, '0')}`
      const ov = seatOverrides[seatCode]

      if (ov === 'blocked') {
        out.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: null,
          seat_number: null,
          exam_id: null,
          course_code: null,
          slot_id: activeRoom.active_slot,
          status: 'blocked',
        })
        continue
      }
      if (q < queue.length) {
        const occ = queue[q++]
        out.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: occ.student_id,
          seat_number: occ.seat_number,
          exam_id: occ.exam_id,
          course_code: occ.course_code,
          slot_id: occ.slot_id,
          status: ov === 'priority' ? 'priority' : 'assigned',
        })
      } else {
        out.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: null,
          seat_number: null,
          exam_id: null,
          course_code: null,
          slot_id: activeRoom.active_slot,
          status: ov === 'priority' ? 'priority' : 'empty',
        })
      }
    }
    return out
  }, [activeRoom, rows, cols, seatsPerDesk, seatOverrides])

  const stats = useMemo(() => {
    const assigned = previewSeats.filter((s) => s.student_id !== null).length
    const priority = previewSeats.filter((s) => s.status === 'priority').length
    const blocked = previewSeats.filter((s) => s.status === 'blocked').length
    const empty = previewSeats.length - assigned - blocked
    return { total: previewSeats.length, assigned, priority, blocked, empty }
  }, [previewSeats])

  // Initialize Three.js renderer once
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    const isSoftwareGl = detectSoftwareGl()
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      })
    } catch {
      setWebglFallback(true)
      return
    }

    const handleContextLost = (e: Event) => {
      e.preventDefault()
      setWebglFallback(true)
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost)

    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2))
    renderer.shadowMap.enabled = !isSoftwareGl
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    const width = container.clientWidth || 900
    const height = container.clientHeight || 520
    renderer.setSize(width, height)
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const lightCfg = LIGHTING_BY_PRESET.night
    scene.background = new THREE.Color(lightCfg.bg)
    scene.fog = new THREE.Fog(lightCfg.fog, 24, 62)

    const pmrem = new THREE.PMREMGenerator(renderer)
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = envTex
    pmrem.dispose()

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.2, 120)
    camera.position.set(11, 9.5, 13.5)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = !isSoftwareGl
    controls.dampingFactor = 0.06
    controls.maxPolarAngle = Math.PI * 0.48
    controls.minDistance = 4
    controls.maxDistance = 36
    controls.target.set(0, 0.9, 0.5)

    const hemi = new THREE.HemisphereLight(lightCfg.hemiSky, lightCfg.hemiGround, lightCfg.hemiInt)
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(lightCfg.keyColor, lightCfg.keyInt)
    keyLight.position.set(9, 14, 10)
    keyLight.castShadow = !isSoftwareGl
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -16
    keyLight.shadow.camera.right = 16
    keyLight.shadow.camera.top = 16
    keyLight.shadow.camera.bottom = -16
    keyLight.shadow.bias = -0.0005
    keyLight.shadow.normalBias = 0.02
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(lightCfg.rimColor, lightCfg.rimInt)
    rimLight.position.set(-10, 8, -10)
    scene.add(rimLight)

    const roomGroup = new THREE.Group()
    const furnitureGroup = new THREE.Group()
    scene.add(roomGroup)
    scene.add(furnitureGroup)

    // Smooth camera transition state
    let goalPos: THREE.Vector3 | null = null
    let goalTarget: THREE.Vector3 | null = null
    let lastTime = performance.now()
    let frameId = 0
    let renderBusy = false
    let renderDirty = false
    let disposed = false

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync)
          return
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS)
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5)
        } else {
          if (sync) gl.deleteSync(sync)
          frameId = window.setTimeout(cb, 80)
        }
      }
      frameId = window.setTimeout(poll, 5)
    }

    const requestRender = () => {
      if (disposed) return
      if (renderBusy) {
        renderDirty = true
        return
      }
      renderBusy = true
      frameId = requestAnimationFrame(() => {
        if (disposed) return
        renderDirty = false
        const now = performance.now()
        const dt = Math.min(0.1, (now - lastTime) / 1000)
        lastTime = now

        let animating = false
        if (goalPos && goalTarget) {
          camera.position.x = THREE.MathUtils.damp(camera.position.x, goalPos.x, 5.5, dt)
          camera.position.y = THREE.MathUtils.damp(camera.position.y, goalPos.y, 5.5, dt)
          camera.position.z = THREE.MathUtils.damp(camera.position.z, goalPos.z, 5.5, dt)
          controls.target.x = THREE.MathUtils.damp(controls.target.x, goalTarget.x, 5.5, dt)
          controls.target.y = THREE.MathUtils.damp(controls.target.y, goalTarget.y, 5.5, dt)
          controls.target.z = THREE.MathUtils.damp(controls.target.z, goalTarget.z, 5.5, dt)
          if (
            camera.position.distanceTo(goalPos) < 0.05 &&
            controls.target.distanceTo(goalTarget) < 0.05
          ) {
            goalPos = null
            goalTarget = null
          } else {
            animating = true
          }
        }

        controls.update()
        renderer.render(scene, camera)

        const done = () => {
          renderBusy = false
          if (renderDirty || animating) requestRender()
        }
        if (isSoftwareGl) afterDraw(done)
        else done()
      })
    }

    const setCameraGoal = (pos: THREE.Vector3, target: THREE.Vector3) => {
      goalPos = pos.clone()
      goalTarget = target.clone()
      lastTime = performance.now()
      requestRender()
    }

    controls.addEventListener('change', requestRender)
    controls.addEventListener('start', () => {
      goalPos = null
      goalTarget = null
    })

    // Raycasting pointer click (ignore drags)
    const raycaster = new THREE.Raycaster()
    const mouse = new THREE.Vector2()
    let downX = 0
    let downY = 0
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX
      downY = e.clientY
    }
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return
      const st = sceneStateRef.current
      if (!st) return
      const rect = renderer.domElement.getBoundingClientRect()
      mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(mouse, camera)
      const hits = raycaster.intersectObjects(st.clickableMeshes, false)
      if (hits.length > 0) {
        const seatData = hits[0].object.userData.seat as SeatOccupant | undefined
        if (seatData) setSelectedSeat(seatData)
      }
    }
    renderer.domElement.addEventListener('pointerdown', onPointerDown)
    renderer.domElement.addEventListener('pointerup', onPointerUp)

    const onResize = () => {
      if (!container || disposed) return
      const w = container.clientWidth || 900
      const h = container.clientHeight || 520
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
      requestRender()
    }
    window.addEventListener('resize', onResize)

    sceneStateRef.current = {
      scene,
      camera,
      renderer,
      controls,
      hemi,
      keyLight,
      rimLight,
      roomGroup,
      furnitureGroup,
      clickableMeshes: [],
      seatPositions: new Map(),
      requestRender,
      setCameraGoal,
      disposables: [],
      isSoftwareGl,
    }

    requestRender()

    return () => {
      disposed = true
      cancelAnimationFrame(frameId)
      window.clearTimeout(frameId)
      window.removeEventListener('resize', onResize)
      renderer.domElement.removeEventListener('pointerdown', onPointerDown)
      renderer.domElement.removeEventListener('pointerup', onPointerUp)
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost)
      controls.dispose()
      const st = sceneStateRef.current
      if (st) {
        st.disposables.forEach((d) => d.dispose())
      }
      envTex.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
      sceneStateRef.current = null
    }
  }, [])

  // Rebuild composite 3D classroom geometry whenever room config, seats, theme, or highlight change
  useEffect(() => {
    const st = sceneStateRef.current
    if (!st) return

    // Apply lighting mood
    const lc = LIGHTING_BY_PRESET[preset]
    st.scene.background = new THREE.Color(lc.bg)
    st.scene.fog = new THREE.Fog(lc.fog, 24, 62)
    st.hemi.color.setHex(lc.hemiSky)
    st.hemi.groundColor.setHex(lc.hemiGround)
    st.hemi.intensity = lc.hemiInt
    st.keyLight.color.setHex(lc.keyColor)
    st.keyLight.intensity = lc.keyInt
    st.rimLight.color.setHex(lc.rimColor)
    st.rimLight.intensity = lc.rimInt

    // Clear previous meshes & dispose GPU resources
    while (st.roomGroup.children.length > 0) st.roomGroup.remove(st.roomGroup.children[0])
    while (st.furnitureGroup.children.length > 0) st.furnitureGroup.remove(st.furnitureGroup.children[0])
    st.disposables.forEach((d) => d.dispose())
    st.disposables = []
    st.clickableMeshes = []
    st.seatPositions.clear()

    const track = <T extends { dispose: () => void }>(item: T): T => {
      st.disposables.push(item)
      return item
    }

    const seatW = 0.72
    const deskGapX = 0.42
    const aisleGap = 1.05
    const deskWidth = seatsPerDesk * seatW + 0.14
    const rowSpacing = 2.05
    const aisleAfter = new Set(cols >= 6 ? [Math.floor(cols / 2) - 1] : cols >= 4 ? [1] : [])

    // Calculate desk X centers
    const colXs: number[] = []
    let cursorX = 0
    for (let c = 0; c < cols; c++) {
      colXs.push(cursorX + deskWidth / 2)
      cursorX += deskWidth + deskGapX + (aisleAfter.has(c) ? aisleGap : 0)
    }
    const gridW = Math.max(8, cursorX - deskGapX)
    const offsetX = -gridW / 2 + deskGapX / 2
    const roomW = gridW + 4.4
    const roomD = rows * rowSpacing + 5.8
    const startZ = -roomD / 2 + 4.2

    // Floor with procedural CanvasTexture
    const floorTex = track(createFloorTexture(lc.floorBase))
    floorTex.anisotropy = st.renderer.capabilities.getMaxAnisotropy()
    const floorGeo = track(new THREE.BoxGeometry(roomW, 0.2, roomD))
    const floorMat = track(
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78, metalness: 0.05 }),
    )
    const floorMesh = new THREE.Mesh(floorGeo, floorMat)
    floorMesh.position.set(0, -0.1, 0)
    floorMesh.receiveShadow = true
    st.roomGroup.add(floorMesh)

    // Back wall (front of classroom with chalkboard) + side wall with windows
    const wallMat = track(
      new THREE.MeshStandardMaterial({ color: lc.wallColor, roughness: 0.9, metalness: 0.02 }),
    )
    const frontWallGeo = track(new THREE.BoxGeometry(roomW, 3.8, 0.24))
    const frontWall = new THREE.Mesh(frontWallGeo, wallMat)
    frontWall.position.set(0, 1.9, -roomD / 2)
    frontWall.receiveShadow = true
    st.roomGroup.add(frontWall)

    const sideWallGeo = track(new THREE.BoxGeometry(0.24, 3.8, roomD))
    const leftWall = new THREE.Mesh(sideWallGeo, wallMat)
    leftWall.position.set(-roomW / 2, 1.9, 0)
    leftWall.receiveShadow = true
    st.roomGroup.add(leftWall)

    // Architectural frosted windows on left wall
    const winGlassMat = track(
      new THREE.MeshPhysicalMaterial({
        color: lc.hemiSky,
        roughness: 0.15,
        metalness: 0.05,
        transparent: true,
        opacity: 0.45,
        emissive: lc.keyColor,
        emissiveIntensity: preset === 'night' || preset === 'storm' ? 0.12 : 0.35,
      }),
    )
    const winFrameMat = track(
      new THREE.MeshStandardMaterial({ color: 0x2f3738, roughness: 0.45, metalness: 0.7 }),
    )
    const winCount = Math.max(2, Math.floor(roomD / 5.5))
    for (let w = 0; w < winCount; w++) {
      const wz = -roomD / 2 + 3.2 + w * ((roomD - 6.4) / Math.max(1, winCount - 1))
      const winGroup = new THREE.Group()
      const paneGeo = track(new THREE.BoxGeometry(0.08, 1.9, 2.4))
      const pane = new THREE.Mesh(paneGeo, winGlassMat)
      winGroup.add(pane)
      const frameTopGeo = track(new THREE.BoxGeometry(0.18, 0.1, 2.6))
      const top = new THREE.Mesh(frameTopGeo, winFrameMat)
      top.position.y = 0.98
      const bot = top.clone()
      bot.position.y = -0.98
      winGroup.add(top, bot)
      winGroup.position.set(-roomW / 2 + 0.16, 2.15, wz)
      st.roomGroup.add(winGroup)
    }

    // Chalkboard composite (frame + board + chalk tray)
    const boardGroup = new THREE.Group()
    const roomLabel = activeRoom?.config.room_name || 'Phòng thi'
    const slotLabel =
      activeRoom?.active_slot !== null && activeRoom?.active_slot !== undefined
        ? `Ngày ${Math.floor(activeRoom.active_slot / slotsPerDay) + 1}, Ca ${(activeRoom.active_slot % slotsPerDay) + 1}`
        : 'Sơ đồ chỗ ngồi'
    const boardTex = track(createBoardTexture(roomLabel, slotLabel))
    boardTex.anisotropy = st.renderer.capabilities.getMaxAnisotropy()
    const boardFaceGeo = track(new THREE.BoxGeometry(Math.min(6.4, roomW - 3.6), 1.75, 0.08))
    const boardFaceMat = track(
      new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.72, metalness: 0.04 }),
    )
    const boardFace = new THREE.Mesh(boardFaceGeo, boardFaceMat)
    boardGroup.add(boardFace)
    const trayGeo = track(new THREE.BoxGeometry(Math.min(6.5, roomW - 3.5), 0.08, 0.18))
    const tray = new THREE.Mesh(trayGeo, winFrameMat)
    tray.position.set(0, -0.92, 0.08)
    boardGroup.add(tray)
    boardGroup.position.set(0, 2.1, -roomD / 2 + 0.18)
    st.roomGroup.add(boardGroup)

    // Raised Teacher Podium & Proctor Desk (multi-part)
    const woodMat = track(
      new THREE.MeshStandardMaterial({
        color: preset === 'night' || preset === 'storm' || preset === 'sunset' ? 0x6b4e38 : 0xb5865a,
        roughness: 0.58,
        metalness: 0.06,
      }),
    )
    const steelMat = track(
      new THREE.MeshStandardMaterial({ color: 0x3b4448, roughness: 0.34, metalness: 0.78 }),
    )
    const podiumGeo = track(new THREE.BoxGeometry(Math.min(5.2, roomW - 4), 0.22, 1.9))
    const podium = new THREE.Mesh(podiumGeo, woodMat)
    podium.position.set(0, 0.11, -roomD / 2 + 1.5)
    podium.receiveShadow = true
    st.roomGroup.add(podium)

    const tDesk = new THREE.Group()
    const tTopGeo = track(new THREE.BoxGeometry(1.75, 0.08, 0.8))
    const tTop = new THREE.Mesh(tTopGeo, woodMat)
    tTop.position.y = 0.78
    tTop.castShadow = true
    tDesk.add(tTop)
    const tLegGeo = track(new THREE.BoxGeometry(0.08, 0.74, 0.68))
    const tLegL = new THREE.Mesh(tLegGeo, steelMat)
    tLegL.position.set(-0.78, 0.37, 0)
    const tLegR = tLegL.clone()
    tLegR.position.x = 0.78
    const tPanelGeo = track(new THREE.BoxGeometry(1.56, 0.48, 0.05))
    const tPanel = new THREE.Mesh(tPanelGeo, woodMat)
    tPanel.position.set(0, 0.48, -0.3)
    tDesk.add(tLegL, tLegR, tPanel)
    tDesk.position.set(0, 0.22, -roomD / 2 + 1.45)
    st.roomGroup.add(tDesk)

    // Shared geometries for student desks & chairs
    const deskTopGeo = track(new THREE.BoxGeometry(deskWidth, 0.06, 0.56))
    const deskLegGeo = track(new THREE.BoxGeometry(0.045, 0.72, 0.045))
    const deskModestyGeo = track(new THREE.BoxGeometry(deskWidth - 0.1, 0.3, 0.03))
    const chairSeatGeo = track(new THREE.BoxGeometry(0.42, 0.06, 0.42))
    const chairBackGeo = track(new THREE.BoxGeometry(0.42, 0.34, 0.05))
    const chairLegGeo = track(new THREE.BoxGeometry(0.035, 0.42, 0.035))
    const labelGeo = track(new THREE.PlaneGeometry(0.46, 0.22))

    const matAssigned = track(
      new THREE.MeshStandardMaterial({ color: preset === 'morning' ? 0xb45309 : preset === 'afternoon' ? 0x0f4c81 : 0x38bdf8, roughness: 0.46, metalness: 0.12 }),
    )
    const matEmpty = track(
      new THREE.MeshStandardMaterial({ color: preset === 'morning' || preset === 'afternoon' ? 0x94a3b8 : 0x334244, roughness: 0.72, metalness: 0.08 }),
    )
    const matPriority = track(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4, metalness: 0.18 }),
    )
    const matBlocked = track(
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.65, metalness: 0.12 }),
    )
    const matHighlight = track(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 0.45,
        roughness: 0.28,
        metalness: 0.2,
      }),
    )

    const hlCode = highlightCodeRef.current?.trim().toLowerCase() ?? ''
    const selSeatCode = selectedSeatRef.current?.seat_code ?? null

    for (let r = 0; r < rows; r++) {
      const z = startZ + r * rowSpacing
      for (let c = 0; c < cols; c++) {
        const dx = colXs[c] + offsetX

        // Multi-part student desk
        const desk = new THREE.Group()
        const top = new THREE.Mesh(deskTopGeo, woodMat)
        top.position.set(0, 0.74, 0)
        top.castShadow = true
        top.receiveShadow = true
        desk.add(top)

        const modesty = new THREE.Mesh(deskModestyGeo, steelMat)
        modesty.position.set(0, 0.56, -0.25)
        desk.add(modesty)

        const legOffsets: Array<[number, number]> = [
          [-deskWidth / 2 + 0.06, -0.22],
          [deskWidth / 2 - 0.06, -0.22],
          [-deskWidth / 2 + 0.06, 0.22],
          [deskWidth / 2 - 0.06, 0.22],
        ]
        for (const [lx, lz] of legOffsets) {
          const leg = new THREE.Mesh(deskLegGeo, steelMat)
          leg.position.set(lx, 0.36, lz)
          desk.add(leg)
        }
        desk.position.set(dx, 0, z)
        st.furnitureGroup.add(desk)

        // Seats attached behind desk
        for (let p = 0; p < seatsPerDesk; p++) {
          const idx = r * cols * seatsPerDesk + c * seatsPerDesk + p
          const seat = previewSeats[idx]
          if (!seat) continue
          const sx = dx - deskWidth / 2 + 0.07 + seatW * (p + 0.5)
          const sz = z + 0.44

          const isHighlighted =
            seat.seat_code === selSeatCode ||
            (hlCode.length > 0 && seat.student_id?.toLowerCase() === hlCode)

          const seatMat = isHighlighted
            ? matHighlight
            : seat.status === 'blocked'
              ? matBlocked
              : seat.status === 'priority'
                ? matPriority
                : seat.student_id
                  ? matAssigned
                  : matEmpty

          const chair = new THREE.Group()
          const cushion = new THREE.Mesh(chairSeatGeo, seatMat)
          cushion.position.set(0, 0.44, 0)
          cushion.castShadow = true
          cushion.userData = { seat }
          st.clickableMeshes.push(cushion)
          chair.add(cushion)

          const back = new THREE.Mesh(chairBackGeo, seatMat)
          back.position.set(0, 0.64, 0.19)
          back.castShadow = true
          back.userData = { seat }
          st.clickableMeshes.push(back)
          chair.add(back)

          const cLegs: Array<[number, number]> = [
            [-0.17, -0.17],
            [0.17, -0.17],
            [-0.17, 0.17],
            [0.17, 0.17],
          ]
          for (const [clx, clz] of cLegs) {
            const cLeg = new THREE.Mesh(chairLegGeo, steelMat)
            cLeg.position.set(clx, 0.21, clz)
            chair.add(cLeg)
          }
          chair.position.set(sx, 0, sz)
          st.furnitureGroup.add(chair)

          // Small nameplate flat on desktop
          const bgHex = isHighlighted
            ? '#059669'
            : seat.status === 'blocked'
              ? '#7f1d1d'
              : seat.status === 'priority'
                ? '#b45309'
                : seat.student_id
                  ? '#0f172a'
                  : '#334155'
          const lTex = track(
            createSeatLabelTexture(
              seat.seat_code,
              seat.seat_number ?? (seat.status === 'blocked' ? 'KHÓA' : ''),
              bgHex,
              '#f8fafc',
            ),
          )
          lTex.anisotropy = st.renderer.capabilities.getMaxAnisotropy()
          const lMat = track(
            new THREE.MeshStandardMaterial({
              map: lTex,
              roughness: 0.7,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            }),
          )
          const labelPlane = new THREE.Mesh(labelGeo, lMat)
          labelPlane.rotation.x = -Math.PI / 2
          labelPlane.position.set(sx, 0.775, z + 0.04)
          labelPlane.userData = { seat }
          st.clickableMeshes.push(labelPlane)
          st.furnitureGroup.add(labelPlane)

          st.seatPositions.set(seat.seat_code, new THREE.Vector3(sx, 0.7, sz))
        }
      }
    }

    st.requestRender()
  }, [activeRoom, rows, cols, seatsPerDesk, previewSeats, preset, slotsPerDay, selectedSeat, highlightStudentCode])

  const moveCamera = (mode: CameraPresetKey) => {
    const st = sceneStateRef.current
    if (!st) return
    if (mode === 'overview') {
      _posVec.set(11, 9.5, 13.5)
      _targetVec.set(0, 0.8, 0.5)
    } else if (mode === 'podium') {
      _posVec.set(0, 2.4, -rows * 1.15 - 1.2)
      _targetVec.set(0, 0.8, 2.0)
    } else if (mode === 'top') {
      _posVec.set(0, Math.max(15, rows * 2.8 + 4), 1.2)
      _targetVec.set(0, 0, 0.2)
    } else {
      const targetSeatCode =
        selectedSeat?.seat_code ??
        (highlightStudentCode
          ? previewSeats.find(
              (s) => s.student_id?.toLowerCase() === highlightStudentCode.trim().toLowerCase(),
            )?.seat_code
          : null)
      const pt = targetSeatCode ? st.seatPositions.get(targetSeatCode) : null
      if (pt) {
        _posVec.set(pt.x + 2.4, pt.y + 2.1, pt.z + 2.8)
        _targetVec.copy(pt)
      } else {
        _posVec.set(11, 9.5, 13.5)
        _targetVec.set(0, 0.8, 0.5)
      }
    }
    st.setCameraGoal(_posVec, _targetVec)
  }

  const handleToggleSeatOverride = (seatCode: string, next: SeatOverrideKind | 'normal') => {
    setSeatOverrides((prev) => {
      const copy = { ...prev }
      if (next === 'normal') delete copy[seatCode]
      else copy[seatCode] = next
      return copy
    })
  }

  const handleSaveLayout = async () => {
    if (!activeRoom || !isAdmin) return
    setSaving(true)
    setSaveNotice(null)
    try {
      const aisleAfterCols = cols >= 6 ? [Math.floor(cols / 2) - 1] : cols >= 4 ? [1] : []
      const updated = await updateRoomLayout(runId, activeRoom.config.room_id, {
        rows,
        cols,
        seats_per_desk: seatsPerDesk,
        aisle_after_cols: aisleAfterCols,
        seat_overrides: seatOverrides,
      })
      setRooms((prev) =>
        prev.map((r) => (r.config.room_id === updated.config.room_id ? updated : r)),
      )
      setSaveNotice(`Đã lưu sơ đồ phòng ${activeRoom.config.room_name} (${rows * cols * seatsPerDesk} ghế).`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được cấu hình phòng 3D.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-ink-primary">
            Sơ đồ chỗ ngồi lớp học 3D
          </h2>
          <p className="text-sm text-ink-secondary">
            Xoay 360° để quan sát phòng thi, tùy chỉnh số hàng/cột bàn ghế và nhấp trực tiếp vào ghế
            để xem số báo danh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary font-mono tabular-nums">
          <span>{stats.total} chỗ ngồi</span>
          <span aria-hidden="true">/</span>
          <span>{stats.assigned} thí sinh đã xếp</span>
          <span aria-hidden="true">/</span>
          <span>{stats.empty} ghế trống</span>
          {stats.blocked > 0 && (
            <>
              <span aria-hidden="true">/</span>
              <span className="text-accent-focal">{stats.blocked} ghế khóa</span>
            </>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent-focal/40 bg-accent-focal/10 px-4 py-3 text-xs text-accent-focal"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Main 3D Viewport + Collapsible Bottom Dock (NO backdrop-blur over WebGL) */}
      <div className="relative h-[540px] w-full overflow-hidden rounded-2xl border border-hairline bg-canvas">
        {/* Top-left subtle room title & legend (zero obstructing side panels) */}
        <div className="pointer-events-none absolute left-4 top-4 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-[#0d1414]/80 px-3 py-2 text-[11px] text-slate-100">
          <span className="font-semibold">
            {loading ? 'Đang tải phòng...' : activeRoom?.config.room_name ?? 'Chưa có phòng thi'}
          </span>
          <span className="text-slate-400">/</span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-400" />
            Đã xếp
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500" />
            Trống
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
            Ưu tiên
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-red-600" />
            Khóa
          </span>
        </div>

        {/* Selected seat compact readout (top-center-right corner when clicked) */}
        {selectedSeat && (
          <div className="absolute right-4 top-4 z-10 w-64 rounded-xl border border-white/15 bg-[#0d1414]/90 p-3.5 text-xs text-slate-100 shadow-xl space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold text-emerald-300">
                Ghế {selectedSeat.seat_code}
              </span>
              <button
                type="button"
                onClick={() => setSelectedSeat(null)}
                aria-label="Đóng chi tiết ghế"
                className="inline-flex items-center justify-center rounded p-0.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-1 text-[11px]">
              <div>
                Số báo danh:{' '}
                <strong className="font-mono text-white">
                  {isAdmin || selectedSeat.is_self
                    ? selectedSeat.seat_number ?? '—'
                    : selectedSeat.status === 'assigned'
                      ? 'Đã xếp'
                      : '—'}
                </strong>
              </div>
              <div>
                Thí sinh:{' '}
                <strong className="font-mono text-white">
                  {isAdmin || selectedSeat.is_self
                    ? selectedSeat.student_id ?? 'Chưa có thí sinh'
                    : selectedSeat.status === 'assigned'
                      ? 'Thí sinh khác (đã ẩn)'
                      : 'Chưa có thí sinh'}
                </strong>
              </div>
              {(isAdmin || selectedSeat.is_self) && selectedSeat.course_code && (
                <div>
                  Môn thi: <strong className="font-mono text-white">{selectedSeat.course_code}</strong>
                </div>
              )}
            </div>
            {isAdmin && (
              <div className="flex items-center gap-1.5 border-t border-white/10 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSeatOverride(selectedSeat.seat_code, 'normal')
                    setSelectedSeat({ ...selectedSeat, status: selectedSeat.student_id ? 'assigned' : 'empty' })
                  }}
                  className="flex-1 rounded bg-slate-700 px-2 py-1 text-[10px] hover:bg-slate-600"
                >
                  Thường
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSeatOverride(selectedSeat.seat_code, 'priority')
                    setSelectedSeat({ ...selectedSeat, status: 'priority' })
                  }}
                  className="flex-1 rounded bg-amber-600 px-2 py-1 text-[10px] hover:bg-amber-500"
                >
                  Ưu tiên
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSeatOverride(selectedSeat.seat_code, 'blocked')
                    setSelectedSeat({ ...selectedSeat, status: 'blocked', student_id: null, seat_number: null })
                  }}
                  className="flex-1 rounded bg-red-700 px-2 py-1 text-[10px] hover:bg-red-600"
                >
                  Khóa ghế
                </button>
              </div>
            )}
          </div>
        )}

        {/* Dedicated isolated WebGL canvas mount OR clean 2D fallback */}
        {webglFallback ? (
          <div className="h-full w-full overflow-auto p-6 pt-16">
            <div className="mb-3 text-center text-xs text-ink-secondary">
              Thiết bị hiện không bật tăng tốc WebGL — đang hiển thị sơ đồ chỗ ngồi 2D trực quan.
            </div>
            <div
              className="mx-auto grid max-w-3xl gap-2"
              style={{ gridTemplateColumns: `repeat(${cols * seatsPerDesk}, minmax(52px, 1fr))` }}
            >
              {previewSeats.map((s) => (
                <button
                  key={s.seat_code}
                  type="button"
                  onClick={() => setSelectedSeat(s)}
                  className={`rounded-lg border p-2 text-center font-mono text-[11px] ${
                    s.status === 'blocked'
                      ? 'border-red-500/40 bg-red-500/20 text-red-200'
                      : s.status === 'priority'
                        ? 'border-amber-500/40 bg-amber-500/20 text-amber-200'
                        : s.student_id
                          ? 'border-sky-400/40 bg-sky-500/20 text-sky-100'
                          : 'border-hairline bg-canvas-soft text-ink-muted'
                  }`}
                >
                  <div className="font-semibold">{s.seat_code}</div>
                  <div className="truncate text-[10px]">{s.seat_number ?? '—'}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
        )}

        {/* Unified Collapsible Bottom Control Dock (no backdrop-blur over WebGL) */}
        <div
          className="absolute bottom-3 left-1/2 z-10 flex w-[min(940px,95%)] -translate-x-1/2 flex-col items-center transition-transform duration-200"
          style={{ transform: dockOpen ? 'translateX(-50%)' : 'translate(-50%, calc(100% - 34px))' }}
        >
          <button
            type="button"
            onClick={() => setDockOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/15 bg-[#0d1414]/90 px-3.5 py-1 text-[11px] font-medium text-slate-200 hover:text-white"
          >
            {dockOpen ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronUp className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>{dockOpen ? 'Ẩn bảng điều khiển' : 'Mở tùy chỉnh bàn ghế & góc nhìn'}</span>
          </button>

          <div className="w-full rounded-xl border border-white/15 bg-[#0d1414]/90 p-3 text-xs text-slate-100 shadow-2xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Room & Slot pickers (Teacher only; Students see strictly their own exam room) */}
              {isAdmin ? (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Chọn phòng thi"
                    value={selectedRoomId}
                    onChange={(e) => {
                      const next = rooms.find((r) => r.config.room_id === e.target.value)
                      if (!next) return
                      setSelectedRoomId(next.config.room_id)
                      setSelectedSlot(next.active_slot)
                      setRows(next.config.rows)
                      setCols(next.config.cols)
                      setSeatsPerDesk(next.config.seats_per_desk)
                      setSeatOverrides(next.config.seat_overrides)
                      setSelectedSeat(null)
                    }}
                    className="h-8 rounded-md border border-white/20 bg-[#172121] px-2.5 text-xs text-white"
                  >
                    {rooms.map((r) => (
                      <option key={r.config.room_id} value={r.config.room_id}>
                        {r.config.room_name} ({r.config.capacity} chỗ)
                      </option>
                    ))}
                  </select>

                  {activeRoom && activeRoom.available_slots.length > 0 && (
                    <select
                      aria-label="Chọn ca thi"
                      value={selectedSlot ?? ''}
                      onChange={(e) => {
                        const slotNum = Number(e.target.value)
                        setSelectedSlot(slotNum)
                        void loadRooms(slotNum)
                      }}
                      className="h-8 rounded-md border border-white/20 bg-[#172121] px-2.5 text-xs text-white"
                    >
                      {activeRoom.available_slots.map((sid) => (
                        <option key={sid} value={sid}>
                          Ngày {Math.floor(sid / slotsPerDay) + 1}, Ca {(sid % slotsPerDay) + 1}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              ) : (
                <div className="text-xs text-slate-300">
                  Phòng của bạn:{' '}
                  <strong className="font-mono text-white">
                    {activeRoom?.config.room_name ?? initialRoomId ?? '—'}
                  </strong>
                  <span className="ml-2 text-slate-400">· Đã ẩn thông tin thí sinh khác</span>
                </div>
              )}

              {/* Camera viewpoints */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['overview', 'Toàn cảnh', Eye],
                    ['podium', 'Từ bục giảng', Presentation],
                    ['top', 'Nhìn từ trên', ArrowUp],
                    ['seat', 'Về ghế chọn', Focus],
                  ] as Array<[CameraPresetKey, string, typeof Eye]>
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => moveCamera(key)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-2.5 text-[11px] font-medium text-slate-200 hover:border-emerald-300 hover:text-emerald-200 whitespace-nowrap"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Customizable Desk & Seat Layout Sliders */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-2.5">
              <div className="flex flex-wrap items-center gap-4 text-[11px]">
                <label className="flex items-center gap-2">
                  <span className="text-slate-300 whitespace-nowrap">Hàng bàn: {rows}</span>
                  <input
                    type="range"
                    min={2}
                    max={10}
                    value={rows}
                    onChange={(e) => setRows(Number(e.target.value))}
                    className="w-20 accent-emerald-400"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-slate-300 whitespace-nowrap">Cột bàn: {cols}</span>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={cols}
                    onChange={(e) => setCols(Number(e.target.value))}
                    className="w-20 accent-emerald-400"
                  />
                </label>
                <label className="flex items-center gap-2">
                  <span className="text-slate-300 whitespace-nowrap">Ghế/bàn: {seatsPerDesk}</span>
                  <input
                    type="range"
                    min={1}
                    max={4}
                    value={seatsPerDesk}
                    onChange={(e) => setSeatsPerDesk(Number(e.target.value))}
                    className="w-16 accent-emerald-400"
                  />
                </label>
              </div>

              <div className="flex items-center gap-2">
                {saveNotice && <span className="text-[11px] text-emerald-300">{saveNotice}</span>}
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={saving || !activeRoom}
                    onClick={() => void handleSaveLayout()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-emerald-400 px-3 text-[11px] font-semibold text-slate-950 hover:bg-emerald-300 disabled:opacity-50 whitespace-nowrap"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Save className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{saving ? 'Đang lưu...' : 'Lưu sơ đồ phòng'}</span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Thử nghiệm xem trước tự do (chỉ Quản trị mới lưu mặc định)
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
