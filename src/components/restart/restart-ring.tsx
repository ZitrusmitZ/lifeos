/** Fortschrittsring zum nächsten Meilenstein mit „Tag N“ in der Mitte. */
export function RestartRing({ day, progress, caption, size = 200 }: { day: number; progress: number; caption: string; size?: number }) {
  const stroke = size * 0.07;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <figure className="relative mx-auto" style={{ width: size, height: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--cat-leben)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, progress)))}
          className="transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none"
        />
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-footnote font-semibold text-muted-foreground">Tag</span>
        <span className="font-heading text-[3.25rem] leading-none font-bold tracking-tight tabular-nums">{day}</span>
        <span className="mt-1 max-w-[70%] text-caption1 text-muted-foreground">{caption}</span>
      </figcaption>
    </figure>
  );
}
