/**
 * Board renderer: visible-note pipeline, note cards, empty states, and count.
 */

import { Note, validateNote } from '../notes/model';
import { NoteStore } from '../notes/store';
import { createVisibleNotesSelector } from '../notes/selectors';
import { findNoteElement, getNotesContainer, getSearchInput, isShowCompletedChecked } from './dom';
import { formatNotesCount } from './format';
import { createNoteCard } from './noteCard';
import type { EditDraft } from './inlineEditor';

export interface BoardDeps {
  store: NoteStore;
  getDraft: () => EditDraft | null;
  endDraft: () => void;
  mountDraft: (noteEl: HTMLElement, draft: EditDraft, restoreFocus: boolean) => void;
  onDelete: (note: Note) => void;
  onEdit: (note: Note) => void;
  onToggleCompleted: (note: Note) => boolean | void;
  onTogglePinned: (note: Note) => void;
  onCycleColor: (note: Note) => void;
}

export interface BoardController {
  render: (options?: { preserveEdit?: boolean }) => void;
  destroy: () => void;
}

const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_DISTANCE_PX = 30;
const TAP_MOVE_TOLERANCE_PX = 15;

const getEmptyStateMessage = (total: number, query: string): string => {
  if (total === 0) {
    return 'No notes yet — click “Add note” to create one.';
  }
  if (query) {
    return `No notes match “${query}”.`;
  }

  return 'All notes are completed — toggle “Show completed” to view them.';
};

export const createBoard = (deps: BoardDeps): BoardController => {
  const { store } = deps;
  const selectVisibleNotes = createVisibleNotesSelector();

  const updateNotesCount = (visibleCount: number): void => {
    const notes = store.getNotes();
    const countElement = document.getElementById('notesDisplayCount');
    if (countElement) {
      countElement.textContent = formatNotesCount(visibleCount, notes.length);
    }
    const clearBtn = document.getElementById('clearCompletedBtn') as HTMLButtonElement | null;
    if (clearBtn) {
      clearBtn.disabled = !notes.some((note) => note.completed);
    }
  };

  const createNoteElement = (note: Note): HTMLElement => createNoteCard(note, {
    onDelete: () => deps.onDelete(note),
    onEdit: () => deps.onEdit(note),
    onToggleComplete: () => deps.onToggleCompleted(note),
    onPin: () => deps.onTogglePinned(note),
    onCycleColor: () => deps.onCycleColor(note),
  });

  const renderNotes = (notes: Note[], total: number, query: string): void => {
    const container = getNotesContainer();
    if (!container) {return;}
    container.innerHTML = '';
    if (notes.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'notes-empty';
      empty.textContent = getEmptyStateMessage(total, query);
      container.appendChild(empty);

      return;
    }
    notes.forEach((note) => {
      if (validateNote(note)) {
        container.appendChild(createNoteElement(note));
      }
    });
  };

  const findEditableNoteFromTarget = (target: EventTarget | null): Note | null => {
    if (!(target instanceof Element)) {
      return null;
    }
    if (target.closest('.note-actions') || target.closest('.note-editing')) {
      return null;
    }
    const noteEl = target.closest<HTMLElement>('.note');
    const id = noteEl?.dataset.id;
    if (!id) {
      return null;
    }

    return store.getNotes().find((note) => note.id === id) ?? null;
  };

  let tapDown: { id: string; x: number; y: number } | null = null;
  let lastTap: { id: string; time: number; x: number; y: number } | null = null;

  const container = getNotesContainer();

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) {
      tapDown = null;

      return;
    }
    const note = findEditableNoteFromTarget(event.target);
    tapDown = note ? { id: note.id, x: event.clientX, y: event.clientY } : null;
  };

  const onPointerUp = (event: PointerEvent): void => {
    if (!tapDown) {
      return;
    }
    const down = tapDown;
    tapDown = null;

    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > TAP_MOVE_TOLERANCE_PX) {
      return;
    }

    const now = Date.now();
    const isDoubleTap =
      lastTap !== null &&
      lastTap.id === down.id &&
      now - lastTap.time <= DOUBLE_TAP_MS &&
      Math.hypot(event.clientX - lastTap.x, event.clientY - lastTap.y) <= DOUBLE_TAP_DISTANCE_PX;

    if (isDoubleTap) {
      lastTap = null;
      const note = store.getNotes().find((item) => item.id === down.id);
      if (note && container && !findNoteElement(container, note.id)?.classList.contains('note-editing')) {
        deps.onEdit(note);
      }

      return;
    }

    lastTap = { id: down.id, time: now, x: event.clientX, y: event.clientY };
  };

  const onPointerCancel = (): void => {
    tapDown = null;
  };

  const onDblClick = (event: MouseEvent): void => {
    const note = findEditableNoteFromTarget(event.target);
    if (!note) {
      return;
    }
    lastTap = null;
    deps.onEdit(note);
  };

  container?.addEventListener('pointerdown', onPointerDown);
  container?.addEventListener('pointerup', onPointerUp);
  container?.addEventListener('pointercancel', onPointerCancel);
  container?.addEventListener('dblclick', onDblClick);

  return {
    render: ({ preserveEdit = true } = {}): void => {
      const draft = preserveEdit ? deps.getDraft() : null;
      const query = getSearchInput()?.value ?? '';
      const notes = store.getNotes();
      const visibleNotes = selectVisibleNotes(notes, {
        query,
        showCompleted: isShowCompletedChecked(),
        revision: store.getRevision(),
      });

      renderNotes(visibleNotes, notes.length, query.trim());
      updateNotesCount(visibleNotes.length);

      if (!draft) {
        return;
      }

      const activeContainer = getNotesContainer();
      const noteEl = activeContainer ? findNoteElement(activeContainer, draft.id) : null;
      if (!noteEl) {
        // The edited note is gone (filtered out, deleted, or replaced by a
        // different URL state), so there is nothing left to edit.
        deps.endDraft();

        return;
      }

      deps.mountDraft(noteEl, draft, true);
    },

    destroy: (): void => {
      tapDown = null;
      lastTap = null;
      container?.removeEventListener('pointerdown', onPointerDown);
      container?.removeEventListener('pointerup', onPointerUp);
      container?.removeEventListener('pointercancel', onPointerCancel);
      container?.removeEventListener('dblclick', onDblClick);
    },
  };
};
