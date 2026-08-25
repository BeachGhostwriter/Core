import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Volume2, VolumeX } from 'lucide-react'

// Each entry renders as its own paragraph in the scrolling panel.
const SCRIPT = [
  'The next decade will not be survived by the best-prepared.',
  'It will be shaped by the fastest-informed.',
  'Risk no longer arrives one at a time. Climate, capital, cyber, conduct and geopolitics now move together — compounding faster than any quarterly cycle can answer.',
  'The organisations that endure will not be the ones with the thickest most complicated frameworks.',
  'They will be the ones whose frameworks are running, agile and understood by all.',
  "Tomorrow's company will be asked to prove continuously what it once reported annually. Its regulators will want evidence. Its investors will want traceability. Its people will want clarity before the decision, not an explanation after it.",
  'CORE is built for that company.',
  'It turns risk frameworks from documents into live operations — connecting weak signals to decisions, models to accountability, oversight to the moment it matters.',
  'Not a record of what happened.',
  'An instrument for what comes next.',
]

const SCROLL_SECONDS = 78
// Auto-advance to the dashboard shortly after the passage finishes scrolling,
// unless the user has already navigated away or muted/skipped.
const AUTO_ADVANCE_MS = (SCROLL_SECONDS + 4) * 1000

export default function IntroPage() {
  const navigate = useNavigate()
  const { setSkipIntro } = useAuth()
  const [muted, setMuted] = useState(false)
  const utteranceRef = useRef<SpeechSynthesisUtterance | null>(null)

  useEffect(() => {
    const timer = setTimeout(() => navigate('/dashboard'), AUTO_ADVANCE_MS)

    // Narration via the browser's built-in speech synthesis — no external
    // service or asset required. Voice quality depends on the browser/OS;
    // see the note in the chat about what a fully photorealistic,
    // lip-synced narrator would additionally require.
    if ('speechSynthesis' in window) {
      const speak = () => {
        const utterance = new SpeechSynthesisUtterance(SCRIPT.join(' '))
        const voices = window.speechSynthesis.getVoices()
        const female = voices.find(v => /female|zira|samantha|susan|victoria|karen|moira|tessa|google uk english female|google us english/i.test(v.name))
        if (female) utterance.voice = female
        utterance.rate = 0.92
        utterance.pitch = 1.05
        utteranceRef.current = utterance
        window.speechSynthesis.speak(utterance)
      }
      if (window.speechSynthesis.getVoices().length > 0) {
        speak()
      } else {
        window.speechSynthesis.onvoiceschanged = speak
      }
    }

    return () => {
      clearTimeout(timer)
      window.speechSynthesis?.cancel()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toggleMute = () => {
    if (!('speechSynthesis' in window)) return
    if (muted) {
      window.speechSynthesis.resume()
    } else {
      window.speechSynthesis.pause()
    }
    setMuted(!muted)
  }

  const handleSkip = async () => {
    window.speechSynthesis?.cancel()
    await setSkipIntro(true)
    navigate('/dashboard')
  }

  const handleContinueNow = () => {
    window.speechSynthesis?.cancel()
    navigate('/dashboard')
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#050912]">
      {/* Background — placeholder starfield/nebula until a background image
          asset is supplied. Swap by adding a `background-image` layer here. */}
      <div className="absolute inset-0" style={{
        background: 'radial-gradient(ellipse at 30% 20%, rgba(0,166,81,0.18), transparent 55%), radial-gradient(ellipse at 75% 70%, rgba(0,99,56,0.22), transparent 50%), radial-gradient(ellipse at 50% 100%, rgba(0,166,81,0.12), transparent 60%), #050912',
      }} />
      <Starfield />

      {/* Top-right controls */}
      <div className="absolute top-6 right-6 z-20 flex items-center gap-3">
        <button
          onClick={toggleMute}
          aria-label={muted ? 'Unmute narration' : 'Mute narration'}
          className="w-9 h-9 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white flex items-center justify-center hover:bg-white/20 transition-colors"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <button
          onClick={handleSkip}
          className="text-xs font-medium text-white/80 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-2 hover:bg-white/20 hover:text-white transition-colors"
        >
          Skip — don't show this again
        </button>
      </div>

      <button
        onClick={handleContinueNow}
        className="absolute bottom-6 right-6 z-20 text-xs font-semibold text-white bg-brand-600 rounded-full px-5 py-2.5 hover:bg-brand-700 transition-colors shadow-lg"
      >
        Enter Dashboard →
      </button>

      {/* Bottom-third scrolling text panel */}
      <div
        className="absolute bottom-0 left-0 right-0 z-10 overflow-hidden"
        style={{
          height: '34vh',
          background: 'linear-gradient(to top, rgba(5,9,18,0.92) 0%, rgba(5,9,18,0.75) 55%, transparent 100%)',
        }}
      >
        <div className="scroll-text mx-auto max-w-3xl px-6">
          {SCRIPT.map((line, i) => (
            <p
              key={i}
              className={
                line === 'CORE is built for that company.'
                  ? 'text-2xl md:text-3xl font-bold text-brand-300 my-6 text-center'
                  : 'text-lg md:text-xl text-white/90 my-6 text-center leading-relaxed'
              }
            >
              {line}
            </p>
          ))}
        </div>
      </div>

      <style>{`
        .scroll-text {
          position: relative;
          animation: scrollUp ${SCROLL_SECONDS}s linear forwards;
          transform: translateY(100%);
        }
        @keyframes scrollUp {
          0%   { transform: translateY(100%); }
          100% { transform: translateY(-100%); }
        }
      `}</style>
    </div>
  )
}

function Starfield() {
  // A fixed set of small stars, generated once, for a lightweight space feel
  // without shipping an image asset.
  const stars = Array.from({ length: 120 }, (_, i) => {
    const seed = i * 137.5
    const x = (seed * 13) % 100
    const y = (seed * 7) % 100
    const size = ((i * 31) % 3) + 1
    const delay = (i % 10) * 0.4
    return { x, y, size, delay, key: i }
  })
  return (
    <div className="absolute inset-0 overflow-hidden">
      {stars.map(s => (
        <div
          key={s.key}
          className="absolute rounded-full bg-white"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            opacity: 0.4 + (s.size / 4),
            animation: `twinkle 3s ease-in-out ${s.delay}s infinite`,
          }}
        />
      ))}
      <style>{`
        @keyframes twinkle {
          0%, 100% { opacity: 0.25; }
          50% { opacity: 0.9; }
        }
      `}</style>
    </div>
  )
}
