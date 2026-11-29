import { MyBubble } from "@/components/intake/Bubble";
import type { HuddleLine as Line } from "@/lib/huddle";

export const NAMES = { via: "Via", coach: "Coach", nutrition: "Nutrition" } as const;
// told apart by name first; the colours only help
const LOOK = {
  via: "bg-surface-2 text-sm",
  coach: "border border-line bg-surface text-[0.9375rem]",
  nutrition: "bg-accent-soft text-[0.9375rem]",
} as const;

/** One thing said in the huddle: the speaker's name over their words, or the user's own message on the right. */
export function HuddleLine({ line }: { line: Line }) {
  if (line.who === "you") return <MyBubble>{line.text}</MyBubble>;
  return (
    <div className="rise w-fit max-w-[90%]">
      <p className="tag mb-1 ml-1 text-muted">{NAMES[line.who]}</p>
      <p className={`break-words rounded-2xl rounded-tl-md px-3.5 py-2.5 leading-relaxed ${LOOK[line.who]}`}>{line.text}</p>
    </div>
  );
}
