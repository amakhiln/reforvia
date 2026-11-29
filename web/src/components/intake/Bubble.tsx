/** One line from Via, on the left. */
export function ViaBubble({ children, tone = "plain" }: { children: React.ReactNode; tone?: "plain" | "tip" | "note" }) {
  const look = tone === "tip" ? "bg-accent-soft" : tone === "note" ? "bg-surface-2 text-xs text-muted" : "bg-surface";
  return <div className={`rise w-fit max-w-[88%] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[0.9375rem] leading-relaxed ${look}`}>{children}</div>;
}

/** One line from the user, on the right. With `onEdit`, tapping it asks that question again. */
export function MyBubble({ children, onEdit, editLabel }: { children: React.ReactNode; onEdit?: () => void; editLabel?: string }) {
  const look = "rise max-w-[86%] self-end break-words rounded-2xl rounded-br-md bg-accent px-3.5 py-2.5 text-left text-[0.9375rem] text-accent-ink";
  if (!onEdit) return <div className={look}>{children}</div>;
  return (
    <button type="button" onClick={onEdit} aria-label={editLabel} className={`${look} transition-[scale] duration-150 active:scale-95`}>
      {children}
    </button>
  );
}

export function Typing({ label }: { label: string }) {
  return (
    <div role="status" className="flex w-fit items-center gap-2 rounded-2xl rounded-bl-md bg-surface px-3.5 py-3">
      {[0, 150, 300].map((d) => (
        <span key={d} aria-hidden style={{ animationDelay: `${d}ms` }} className="size-1.5 animate-bounce rounded-full bg-muted motion-reduce:animate-none" />
      ))}
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
}
