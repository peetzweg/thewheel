import { createFileRoute } from '@tanstack/react-router'
import { useState, useCallback, useEffect, lazy, Suspense } from 'react'

const WheelCanvas = lazy(() => import('../components/Wheel'))
const playVictorySound = () =>
  import('../components/Wheel').then((m) => m.playVictory())

// Ordered for max contrast between adjacent items
const HAPPY_COLORS = [
  '#FF6B6B', // coral
  '#FFD93D', // sunshine yellow
  '#45B7D1', // sky blue
  '#6BCB77', // lime green
  '#C689C6', // orchid
  '#FF8B94', // salmon
  '#4ECDC4', // teal
  '#F7DC6F', // gold
  '#B8B5FF', // lavender
  '#E8A87C', // peach
  '#82C0E9', // baby blue
  '#A8E6CF', // mint
  '#F38181', // watermelon
  '#FCE38A', // butter
  '#AA96DA', // grape
  '#95E1D3', // aqua
  '#FF9A8B', // flamingo
  '#88D8B0', // seafoam
  '#FCBAD3', // bubblegum
  '#EAFFD0', // honeydew
]

interface Item {
  name: string
  weight: number
  color: string
}

interface WheelSegment {
  name: string
  color: string
  startAngle: number
  endAngle: number
}

function parseItems(itemsStr: string): Item[] {
  if (!itemsStr) return []
  return itemsStr
    .split(',')
    .map((raw, i) => {
      const parts = raw.split(':')
      const name = decodeURIComponent(parts[0].trim())
      const weight = parts[1] ? parseInt(parts[1], 10) || 1 : 1
      return { name, weight, color: HAPPY_COLORS[i % HAPPY_COLORS.length] }
    })
    .filter((item) => item.name.length > 0)
}

function buildSegments(items: Item[]): WheelSegment[] {
  const totalWeight = items.reduce((sum, item) => sum + item.weight, 0)
  if (totalWeight === 0) return []
  let angle = 0
  return items.map((item) => {
    const span = (item.weight / totalWeight) * Math.PI * 2
    const seg = {
      name: item.name,
      color: item.color,
      startAngle: angle,
      endAngle: angle + span,
    }
    angle += span
    return seg
  })
}

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>) => ({
    items: (search.items as string) || '',
  }),
  component: Home,
})

function Home() {
  const { items: itemsStr } = Route.useSearch()
  const items = parseItems(itemsStr)
  const segments = buildSegments(items)

  const [mounted, setMounted] = useState(false)
  const [spinning, setSpinning] = useState(false)
  const [winner, setWinner] = useState<string | null>(null)
  const [winnerColor, setWinnerColor] = useState('#fff')
  const [spinTrigger, setSpinTrigger] = useState(0)
  const [spinForce, setSpinForce] = useState(0)

  useEffect(() => setMounted(true), [])

  const handleSpin = useCallback(
    (force?: number) => {
      if (spinning) return
      setWinner(null)
      setSpinning(true)
      const f = force ?? 12 + Math.random() * 23
      setSpinForce(f)
      setSpinTrigger((prev) => prev + 1)
    },
    [spinning],
  )

  const handleStop = useCallback(
    (winnerName: string) => {
      setSpinning(false)
      const seg = segments.find((s) => s.name === winnerName)
      setWinnerColor(seg?.color || '#fff')
      setWinner(winnerName)
      playVictorySound()
      celebrate()
    },
    [segments],
  )

  // No items: show instructions
  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-dvh bg-slate-900 text-white p-6">
        <div className="text-center max-w-sm">
          <div className="text-5xl mb-6">🎡</div>
          <h1 className="text-3xl font-bold mb-4">Glucksrad</h1>
          <p className="text-slate-400 mb-4">
            Add items to the URL to get started:
          </p>
          <code className="text-sm text-emerald-400 bg-slate-800 p-3 rounded-lg block mb-3">
            ?items=Pizza:3,Sushi:1,Tacos:2
          </code>
          <p className="text-slate-500 text-xs">
            Format: name:weight (weight optional, defaults to 1)
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="h-dvh w-screen bg-slate-900 flex flex-col items-center relative overflow-hidden">
      {/* Wheel area */}
      <div className="flex-1 w-full max-w-2xl min-h-0">
        {mounted && (
          <Suspense
            fallback={
              <div className="flex items-center justify-center h-full text-slate-500">
                Loading...
              </div>
            }
          >
            <WheelCanvas
              segments={segments}
              spinTrigger={spinTrigger}
              spinForce={spinForce}
              onStop={handleStop}
              onSwipe={handleSpin}
            />
          </Suspense>
        )}
      </div>

      {/* Spin button */}
      <div className="pb-8 pt-2 shrink-0">
        <button
          onClick={() => handleSpin()}
          disabled={spinning}
          className="px-14 py-4 bg-gradient-to-r from-pink-500 via-red-500 to-yellow-500 text-white font-extrabold text-xl rounded-full disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all shadow-lg shadow-pink-500/30 hover:shadow-pink-500/50"
        >
          {spinning ? 'Spinning...' : 'SPIN!'}
        </button>
      </div>

      {/* Winner overlay */}
      {winner && (
        <div
          className="absolute inset-0 flex items-center justify-center z-50"
          style={{ animation: 'pulse-bg 2s ease-in-out infinite' }}
          onClick={() => setWinner(null)}
        >
          <div className="text-center" style={{ animation: 'winner-pop 0.6s ease-out forwards' }}>
            <div
              className="text-lg text-white/70 font-medium mb-1"
              style={{ animation: 'bounce-in 0.4s ease-out 0.3s both' }}
            >
              Winner!
            </div>
            <div
              className="text-5xl sm:text-6xl font-black px-8 py-4"
              style={{
                color: winnerColor,
                animation: 'winner-glow 1.5s ease-in-out 0.5s infinite',
              }}
            >
              {winner}
            </div>
            <div
              className="text-xs text-white/40 mt-6"
              style={{ animation: 'bounce-in 0.4s ease-out 0.8s both' }}
            >
              Tap anywhere to close
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

async function celebrate() {
  const confetti = (await import('canvas-confetti')).default

  // Big initial burst
  confetti({
    particleCount: 200,
    spread: 80,
    origin: { y: 0.6 },
    startVelocity: 45,
  })

  // Side cannons
  setTimeout(() => {
    confetti({
      particleCount: 100,
      angle: 60,
      spread: 55,
      origin: { x: 0, y: 0.65 },
    })
    confetti({
      particleCount: 100,
      angle: 120,
      spread: 55,
      origin: { x: 1, y: 0.65 },
    })
  }, 200)

  // Center burst
  setTimeout(() => {
    confetti({
      particleCount: 150,
      spread: 120,
      origin: { y: 0.5 },
      startVelocity: 50,
      gravity: 0.8,
    })
  }, 400)

  // Stars
  setTimeout(() => {
    confetti({
      particleCount: 60,
      spread: 360,
      ticks: 120,
      gravity: 0,
      decay: 0.94,
      startVelocity: 30,
      shapes: ['star'],
      colors: ['#FFE400', '#FFBD00', '#E89400', '#FFCA6C', '#FDFFB8'],
    })
  }, 600)

  // More side cannons
  setTimeout(() => {
    confetti({
      particleCount: 80,
      angle: 60,
      spread: 70,
      origin: { x: 0, y: 0.7 },
      colors: ['#FF6B6B', '#4ECDC4', '#45B7D1', '#FFD93D'],
    })
    confetti({
      particleCount: 80,
      angle: 120,
      spread: 70,
      origin: { x: 1, y: 0.7 },
      colors: ['#C689C6', '#6BCB77', '#FF8B94', '#F7DC6F'],
    })
  }, 800)

  // Fireworks finale
  setTimeout(() => {
    const end = Date.now() + 3000
    const interval = setInterval(() => {
      if (Date.now() > end) return clearInterval(interval)
      confetti({
        particleCount: 25,
        startVelocity: 30,
        spread: 360,
        origin: { x: Math.random(), y: Math.random() * 0.4 },
        colors: [
          '#FF6B6B',
          '#4ECDC4',
          '#45B7D1',
          '#FFD93D',
          '#C689C6',
          '#6BCB77',
        ],
      })
    }, 200)
  }, 1000)
}
