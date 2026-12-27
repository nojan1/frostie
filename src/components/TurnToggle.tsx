/** Marks a character, monster group or NPC as having taken its turn this round. */
export interface TurnMark {
  done: boolean;
  onToggle: () => void;
}

export function TurnToggle({ name, turn }: { name: string; turn: TurnMark }) {
  return (
    <button
      className={`turn-toggle ${turn.done ? 'on' : ''}`}
      aria-pressed={turn.done}
      aria-label={`${name}: turn done`}
      title={turn.done ? 'Turn done (tap to undo)' : 'Mark turn as done'}
      onClick={turn.onToggle}
    >
      ✓ {turn.done ? 'Done' : 'Turn'}
    </button>
  );
}
