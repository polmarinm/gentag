/** Gentag's mascot: a parrot, because it repeats. */
export default function Parrot({ className = "size-24", mood = "calm" }: { className?: string; mood?: "calm" | "happy" }) {
  return (
    <svg viewBox="0 -6 124 124" className={className} aria-hidden>
      <path d="M46 92 34 116h20l8-20z" fill="#e0473d" />
      <path d="M60 94 56 118h16l0-24z" fill="#2f7de1" />
      <path d="M30 56c0-26 14-46 36-46 21 0 32 15 32 34 0 34-16 60-38 60S30 84 30 56z" fill="#17a67d" />
      <path d="M52 62c0-9 8-16 17-16s16 7 16 18c0 18-9 32-20 32-9 0-13-16-13-34z" fill="#d9f6ea" />
      <path d="M26 58c8-6 20-2 24 10 3 11-2 24-9 32C30 92 22 76 26 58z" fill="#0c8463" />
      <path d="M29 72c6 1 12 0 17-3M32 83c5 1 9 0 13-3" stroke="#17a67d" strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M60 12c-3-6-9-9-14-8 2 3 2 6 1 9M68 10c0-5-4-9-8-10" stroke="#0c8463" strokeWidth="5" strokeLinecap="round" fill="none" />
      <circle cx="74" cy="34" r="13" fill="#fff" />
      {mood === "happy" ? (
        <path d="M68 36c2-5 9-5 11 0" stroke="#2b2a33" strokeWidth="4" strokeLinecap="round" fill="none" />
      ) : (
        <>
          <circle cx="76" cy="34" r="6" fill="#2b2a33" />
          <circle cx="78.5" cy="31.5" r="2" fill="#fff" />
        </>
      )}
      <path d="M88 32c12-2 20 6 19 17-1 6-5 9-9 9 1-6-3-10-10-10-4-4-4-12 0-16z" fill="#ffb52e" />
      <path d="M88 48c5 0 9 3 9 8-6 2-11-1-12-5z" fill="#e8952a" />
      <circle cx="63" cy="47" r="4" fill="#ff9d8a" opacity=".8" />
    </svg>
  );
}
