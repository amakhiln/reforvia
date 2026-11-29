import type { Pose } from "@/lib/intake";

/** One mitten drawn around its own centre, with a finger that shows when pointing. */
function Mitt({ side }: { side: "l" | "r" }) {
  return (
    <g className={`mitt mitt-${side}`}>
      <g className="wag">
        <rect className="paw finger" x="-3.5" y="-19" width="7" height="14" rx="3.5" />
        <g transform={side === "l" ? "scale(-1 1)" : undefined}>
          <ellipse className="paw" cx="-11" cy="0" rx="4.8" ry="7.5" transform="rotate(-38 -11 0)" />
          <rect className="paw" x="-9" y="-11" width="18" height="22" rx="9" />
        </g>
      </g>
    </g>
  );
}

const Toe = ({ side }: { side: "l" | "r" }) => (
  <g className={`toe toe-${side}`}>
    <ellipse className="step" cx="0" cy="0" rx="11" ry="6.5" />
  </g>
);

/**
 * Via's floating hands and feet, laid over the avatar: the box reaches past the avatar's 0–100 square on every side,
 * so a hand can wave beside it. Positions and movements are in globals.css, under "Via's hands and feet".
 */
export function ViaLimbs({ pose, size }: { pose: Pose; size: number }) {
  return (
    <svg
      aria-hidden
      data-pose={pose}
      viewBox="-18 -8 136 128"
      width={size * 1.36}
      height={size * 1.28}
      className="via-limbs pointer-events-none absolute max-w-none"
      style={{ left: -size * 0.18, top: -size * 0.08 }}
    >
      <Toe side="l" />
      <Toe side="r" />
      <Mitt side="l" />
      <Mitt side="r" />
    </svg>
  );
}
