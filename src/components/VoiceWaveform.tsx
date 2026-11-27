import { motion } from 'framer-motion';

interface VoiceWaveformProps {
  mode: 'idle' | 'listening' | 'speaking' | 'checking' | 'ringing';
  noisy: boolean;
}

const BAR_WEIGHTS = [0.35, 0.58, 0.84, 0.65, 1.0, 0.78, 0.92, 0.56, 0.88, 0.7, 0.95, 0.62, 0.44, 0.72, 0.4];

/**
 * 21st.dev Voice Aurora Wave inspired harmonic audio visualizer.
 * Reflects live call state (listening, speaking, checking, ringing) and noisy-line jitter.
 */
export function VoiceWaveform({ mode, noisy }: VoiceWaveformProps) {
  const isActive = mode !== 'idle';

  const barColor =
    noisy && isActive
      ? 'bg-amber-600'
      : mode === 'listening'
        ? 'bg-[#D97706]'
        : mode === 'speaking'
          ? 'bg-[#14532D]'
          : mode === 'checking'
            ? 'bg-emerald-700'
            : mode === 'ringing'
              ? 'bg-[#166534]'
              : 'bg-[#CFC2AC]';

  return (
    <div
      className="flex h-11 items-center justify-center gap-1 px-2"
      aria-label={`Audio waveform: ${mode}`}
    >
      {BAR_WEIGHTS.map((weight, idx) => {
        const minScale = isActive ? 0.22 : 0.16;
        const maxScale =
          mode === 'listening'
            ? Math.min(1, weight * 1.05)
            : mode === 'speaking'
              ? Math.min(0.95, weight * 0.92)
              : mode === 'checking'
                ? 0.45
                : mode === 'ringing'
                  ? 0.68
                  : 0.18;

        const duration = noisy
          ? 0.26 + (idx % 4) * 0.06
          : mode === 'listening'
            ? 0.52 + (idx % 5) * 0.09
            : mode === 'speaking'
              ? 0.68 + (idx % 4) * 0.11
              : 0.95;

        return (
          <motion.span
            key={idx}
            className={`w-1 rounded-full ${barColor}`}
            style={{ height: '100%', transformOrigin: 'center' }}
            animate={
              isActive
                ? {
                    scaleY: [minScale, maxScale, minScale * 1.15, maxScale * 0.7, minScale],
                    opacity: [0.65, 1, 0.75, 0.95, 0.65],
                  }
                : { scaleY: 0.16, opacity: 0.45 }
            }
            transition={{
              duration,
              repeat: isActive ? Infinity : 0,
              ease: 'easeInOut',
              delay: idx * 0.04,
            }}
          />
        );
      })}
    </div>
  );
}
