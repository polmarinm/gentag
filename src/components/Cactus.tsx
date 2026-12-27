/**
 * Gentag's mascot: the cactus that repeats whatever you say. Few shapes, big and
 * without thin lines, so that it is still a cactus with a face at 16 pixels.
 */
export default function Cactus({ className = "size-24", mood = "calm" }: { className?: string; mood?: "calm" | "happy" | "sad" }) {
  const happy = mood === "happy";
  const arms = { stroke: BODY, strokeWidth: 19, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;
  const ribs = { stroke: "#86e0a8", strokeWidth: 4, strokeLinecap: "round", fill: "none" } as const;
  const ink = { stroke: INK, strokeLinecap: "round", fill: "none" } as const;
  return (
    <svg viewBox="0 0 120 124" className={className} aria-hidden>
      {/* When it is happy, up go the arms. */}
      <path d={happy ? "M34 70h-9c-7 0-11-4-11-11V42" : "M34 73h-9c-7 0-11-4-11-11V54"} {...arms} />
      <path d={happy ? "M86 64h9c7 0 11-4 11-11V34" : "M86 67h9c7 0 11-4 11-11V45"} {...arms} />
      <path d={happy ? "M14 41v7M106 33v7" : "M14 53v6M106 44v7"} {...ribs} />

      <path d="M60 11c18 0 29 13 30 31 .5 9 5 17 5 32 0 12-3 20-6 26H31c-3-6-6-14-6-26 0-15 4.5-23 5-32 1-18 12-31 30-31z" fill={BODY} />
      <path d="M77 16c8 5 12.5 14.5 13 26 .5 9 5 17 5 32 0 12-3 20-6 26H78c5-8 8-16 8-26 0-14-4-22-4.5-31-.5-11-1.5-19-4.5-27z" fill={SHADE} opacity=".5" />
      <path d="M60 17v7M46.5 20.5l1.7 6M60 74v8M44 74.5l.5 6.5M76 74.5l-.5 6.5" {...ribs} />

      <g fill="#ff6f9f">
        <circle cx="79" cy="8" r="6" />
        <circle cx="87" cy="14" r="6" />
        <circle cx="84" cy="23.3" r="6" />
        <circle cx="74" cy="23.3" r="6" />
        <circle cx="71" cy="14" r="6" />
      </g>
      <circle cx="79" cy="16.5" r="5" fill="#ffd23f" />

      <ellipse cx="35.5" cy="59" rx="5.8" ry="4.6" fill="#ff9a94" />
      <ellipse cx="84.5" cy="59" rx="5.8" ry="4.6" fill="#ff9a94" />
      {happy ? (
        <>
          <path d="M39 47.5c2.2-8.5 13.8-8.5 16 0M65 47.5c2.2-8.5 13.8-8.5 16 0" strokeWidth="5" {...ink} />
          <path d="M49.5 56h21c0 9-4.7 13.5-10.5 13.5S49.5 65 49.5 56z" fill="#7c2433" stroke="#7c2433" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M53.5 66c3-3.5 10-3.5 13 0-1.7 2.3-4 3.5-6.5 3.5s-4.8-1.2-6.5-3.5z" fill="#ff7f86" />
        </>
      ) : (
        <>
          <circle cx="47" cy="45" r="12" fill="#fff" />
          <circle cx="73" cy="45" r="12" fill="#fff" />
          <circle cx="49" cy="46" r="7.2" fill={INK} />
          <circle cx="71" cy="46" r="7.2" fill={INK} />
          <circle cx="51.6" cy="43.2" r="2.6" fill="#fff" />
          <circle cx="73.6" cy="43.2" r="2.6" fill="#fff" />
          <path d={mood === "sad" ? "M53.5 64c3-4.8 10-4.8 13 0" : "M53.5 61c3 4.8 10 4.8 13 0"} strokeWidth="4.2" {...ink} />
        </>
      )}

      <path d="M31 99h58l-4.6 18c-.9 3.3-3 5-6.4 5H42c-3.4 0-5.5-1.7-6.4-5z" fill="#ee8640" />
      <path d="M31 100h58l-1.9 7.5H32.9z" fill="#c9632a" />
      <rect x="23" y="88" width="74" height="16" rx="8" fill="#dc7132" />
      <path d="M32 94h20" stroke="#f7ab78" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

const BODY = "#35b36b";
const SHADE = "#1f8f52";
const INK = "#2b2a33";
