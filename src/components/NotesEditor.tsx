import { useState } from 'react';
import type { Note } from '../game/campaign';

interface Props {
  notes: Note[];
  onAdd: (text: string) => void;
  onRemove: (id: string) => void;
  placeholder?: string;
}

/** Reminders for the next scenario: a list with remove buttons and a field to add one. */
export function NotesEditor({ notes, onAdd, onRemove, placeholder = 'e.g. Start the next scenario with Wound' }: Props) {
  const [text, setText] = useState('');
  return (
    <div className="notes-editor">
      {notes.length > 0 && (
        <ul className="notes">
          {notes.map((n) => (
            <li key={n.id}>
              <span>{n.text}</span>
              <button
                className="ghost small"
                title="Remove reminder"
                aria-label={`Remove reminder: ${n.text}`}
                onClick={() => onRemove(n.id)}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          onAdd(text);
          setText('');
        }}
      >
        <input placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} aria-label="New reminder" />
        <button type="submit" disabled={!text.trim()}>
          Add
        </button>
      </form>
    </div>
  );
}
