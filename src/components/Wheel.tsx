import { useRef, useEffect, useMemo, useCallback } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Text } from '@react-three/drei'
import * as THREE from 'three'

export interface WheelSegment {
  name: string
  color: string
  startAngle: number
  endAngle: number
}

const RADIUS = 3
const DEPTH = 0.12
const DAMPING = 0.7
const STOP_THRESHOLD = 0.08

// ---- Sound engine (all synthesized, no audio files) ----

let audioCtx: AudioContext | null = null
function getAudioCtx() {
  if (!audioCtx) audioCtx = new AudioContext()
  if (audioCtx.state === 'suspended') audioCtx.resume()
  return audioCtx
}

// Tick: short percussive click, pitch rises as wheel slows
function playTick(speed: number) {
  try {
    const ctx = getAudioCtx()
    const t = ctx.currentTime
    // Higher pitch when slow (builds tension)
    const freq = 600 + (1 - Math.min(speed / 15, 1)) * 800
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = freq
    osc.type = 'triangle'
    gain.gain.setValueAtTime(0.08, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
    osc.start(t)
    osc.stop(t + 0.04)
  } catch {
    // silent fail
  }
}

// Whoosh: filtered noise burst for spin start
function playWhoosh() {
  try {
    const ctx = getAudioCtx()
    const t = ctx.currentTime
    const bufferSize = ctx.sampleRate * 0.3
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1

    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(1000, t)
    filter.frequency.exponentialRampToValueAtTime(300, t + 0.25)
    filter.Q.value = 1.5
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.15, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3)

    noise.connect(filter)
    filter.connect(gain)
    gain.connect(ctx.destination)
    noise.start(t)
    noise.stop(t + 0.3)
  } catch {
    // silent fail
  }
}

// Victory fanfare: ascending major arpeggio + sparkle
export function playVictory() {
  try {
    const ctx = getAudioCtx()
    const t = ctx.currentTime
    const notes = [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.frequency.value = freq
      osc.type = 'sine'
      const start = t + i * 0.12
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(0.1, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.6)
      osc.start(start)
      osc.stop(start + 0.6)
    })

    // Shimmer/sparkle on top
    const shimmer = ctx.createOscillator()
    const shimGain = ctx.createGain()
    shimmer.connect(shimGain)
    shimGain.connect(ctx.destination)
    shimmer.type = 'sine'
    shimmer.frequency.setValueAtTime(2093, t + 0.48) // C7
    shimmer.frequency.exponentialRampToValueAtTime(4186, t + 0.9)
    shimGain.gain.setValueAtTime(0, t + 0.48)
    shimGain.gain.linearRampToValueAtTime(0.04, t + 0.52)
    shimGain.gain.exponentialRampToValueAtTime(0.001, t + 1.0)
    shimmer.start(t + 0.48)
    shimmer.stop(t + 1.0)
  } catch {
    // silent fail
  }
}

interface WheelMeshProps {
  segments: WheelSegment[]
  spinTrigger: number
  spinForce: number
  onStop: (winner: string) => void
}

function WheelMesh({ segments, spinTrigger, spinForce, onStop }: WheelMeshProps) {
  const wheelRef = useRef<THREE.Group>(null!)
  const angleRef = useRef(0)
  const velocityRef = useRef(0)
  const isSpinningRef = useRef(false)
  const lastTriggerRef = useRef(0)
  const lastTickAngleRef = useRef(0)

  useEffect(() => {
    if (spinTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = spinTrigger
      velocityRef.current = spinForce
      isSpinningRef.current = true
      lastTickAngleRef.current = angleRef.current
      playWhoosh()
    }
  }, [spinTrigger, spinForce])

  // Find winner at a given wheel angle
  const findWinner = useCallback(
    (angle: number) => {
      const raw =
        ((Math.PI / 2 - angle) % (Math.PI * 2) + Math.PI * 2) %
        (Math.PI * 2)
      return (
        segments.find((s) => raw >= s.startAngle && raw < s.endAngle) ||
        segments[segments.length - 1]
      )
    },
    [segments],
  )

  useFrame((_, delta) => {
    if (!wheelRef.current || !isSpinningRef.current) return

    velocityRef.current *= Math.exp(-DAMPING * delta)
    angleRef.current += velocityRef.current * delta
    wheelRef.current.rotation.z = angleRef.current

    // Tick sound when crossing segment boundaries
    const angleDiff = Math.abs(angleRef.current - lastTickAngleRef.current)
    const minSegAngle = Math.min(
      ...segments.map((s) => s.endAngle - s.startAngle),
    )
    if (angleDiff > minSegAngle * 0.8) {
      lastTickAngleRef.current = angleRef.current
      if (velocityRef.current > 0.3) playTick(velocityRef.current)
    }

    if (velocityRef.current < STOP_THRESHOLD) {
      velocityRef.current = 0
      isSpinningRef.current = false
      const winner = findWinner(angleRef.current)
      onStop(winner.name)
    }
  })

  const meshData = useMemo(() => {
    return segments.map((seg) => {
      const shape = new THREE.Shape()
      shape.moveTo(0, 0)
      shape.lineTo(
        Math.cos(seg.startAngle) * RADIUS,
        Math.sin(seg.startAngle) * RADIUS,
      )

      const arcSpan = seg.endAngle - seg.startAngle
      const steps = Math.max(12, Math.ceil((arcSpan / (Math.PI * 2)) * 64))
      for (let i = 1; i <= steps; i++) {
        const a = seg.startAngle + arcSpan * (i / steps)
        shape.lineTo(Math.cos(a) * RADIUS, Math.sin(a) * RADIUS)
      }
      shape.lineTo(0, 0)

      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: DEPTH,
        bevelEnabled: false,
      })

      const midAngle = (seg.startAngle + seg.endAngle) / 2
      const textR = RADIUS * 0.55

      // Flip text on left half so it's never upside down
      let textRot = midAngle
      if (midAngle > Math.PI * 0.5 && midAngle < Math.PI * 1.5) {
        textRot += Math.PI
      }

      const fontSize = Math.min(
        0.38,
        Math.max(0.14, arcSpan * RADIUS * 0.12),
      )
      const maxWidth = Math.max(0.6, arcSpan * RADIUS * 0.45)

      return {
        ...seg,
        geometry,
        midAngle,
        textX: Math.cos(midAngle) * textR,
        textY: Math.sin(midAngle) * textR,
        textRot,
        fontSize,
        maxWidth,
      }
    })
  }, [segments])

  return (
    <>
      <group ref={wheelRef}>
        {meshData.map((seg, i) => (
          <group key={i}>
            <mesh geometry={seg.geometry}>
              <meshStandardMaterial color={seg.color} />
            </mesh>
            <Text
              position={[seg.textX, seg.textY, DEPTH + 0.02]}
              rotation={[0, 0, seg.textRot]}
              fontSize={seg.fontSize}
              color="#fff"
              anchorX="center"
              anchorY="middle"
              outlineWidth={0.02}
              outlineColor="#000"
              maxWidth={seg.maxWidth}
            >
              {seg.name}
            </Text>
          </group>
        ))}

        {/* Outer ring */}
        <mesh position={[0, 0, DEPTH + 0.01]}>
          <ringGeometry args={[RADIUS - 0.01, RADIUS + 0.05, 64]} />
          <meshStandardMaterial color="#1e293b" />
        </mesh>

        {/* Center hub */}
        <mesh position={[0, 0, DEPTH + 0.02]}>
          <circleGeometry args={[0.3, 32]} />
          <meshStandardMaterial
            color="#334155"
            metalness={0.6}
            roughness={0.3}
          />
        </mesh>
        <mesh position={[0, 0, DEPTH + 0.03]}>
          <circleGeometry args={[0.12, 32]} />
          <meshStandardMaterial
            color="#64748b"
            metalness={0.8}
            roughness={0.2}
          />
        </mesh>
      </group>

      {/* Red pointer at top */}
      <Pointer />

      <ambientLight intensity={0.8} />
      <directionalLight position={[0, 2, 8]} intensity={0.5} />
    </>
  )
}

function Pointer() {
  const shape = useMemo(() => {
    const s = new THREE.Shape()
    s.moveTo(0, -0.45)
    s.lineTo(0.2, 0.1)
    s.lineTo(-0.2, 0.1)
    s.closePath()
    return s
  }, [])

  return (
    <mesh position={[0, RADIUS + 0.2, DEPTH + 0.1]}>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial
        color="#ef4444"
        emissive="#991b1b"
        emissiveIntensity={0.3}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

// Responsive camera that fits the wheel on any screen
function ResponsiveCamera() {
  const { viewport, camera } = useThree()

  useEffect(() => {
    // Need to see: wheel diameter (6) + pointer (~0.7) + padding
    const needed = RADIUS * 2 + 1.2
    const visW = viewport.width
    const visH = viewport.height

    if (visW < needed || visH < needed) {
      const scale = needed / Math.min(visW, visH)
      ;(camera as THREE.PerspectiveCamera).zoom = 1 / scale
      camera.updateProjectionMatrix()
    }
  }, [viewport, camera])

  return null
}

interface WheelCanvasProps {
  segments: WheelSegment[]
  spinTrigger: number
  spinForce: number
  onStop: (winner: string) => void
  onSwipe: (force: number) => void
}

export default function WheelCanvas({
  segments,
  spinTrigger,
  spinForce,
  onStop,
  onSwipe,
}: WheelCanvasProps) {
  const touchRef = useRef<{ y: number; time: number } | null>(null)

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchRef.current = { y: e.touches[0].clientY, time: Date.now() }
  }, [])

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!touchRef.current) return
      const dy = touchRef.current.y - e.changedTouches[0].clientY
      const dt = (Date.now() - touchRef.current.time) / 1000
      touchRef.current = null
      if (dt > 0 && Math.abs(dy) > 20) {
        const velocity = Math.abs(dy / dt)
        const force = Math.min(35, Math.max(8, velocity / 25))
        onSwipe(force)
      }
    },
    [onSwipe],
  )

  // Mouse drag spin for desktop
  const mouseRef = useRef<{ y: number; time: number } | null>(null)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    mouseRef.current = { y: e.clientY, time: Date.now() }
  }, [])

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      if (!mouseRef.current) return
      const dy = mouseRef.current.y - e.clientY
      const dt = (Date.now() - mouseRef.current.time) / 1000
      mouseRef.current = null
      if (dt > 0 && Math.abs(dy) > 20) {
        const velocity = Math.abs(dy / dt)
        const force = Math.min(35, Math.max(8, velocity / 25))
        onSwipe(force)
      }
    },
    [onSwipe],
  )

  return (
    <div
      className="w-full h-full touch-none cursor-grab active:cursor-grabbing"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
    >
      <Canvas camera={{ position: [0, 0, 10], fov: 50 }}>
        <ResponsiveCamera />
        <WheelMesh
          segments={segments}
          spinTrigger={spinTrigger}
          spinForce={spinForce}
          onStop={onStop}
        />
      </Canvas>
    </div>
  )
}
