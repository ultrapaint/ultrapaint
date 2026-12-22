import { createInlineEdit, type Store } from "@ui-sdk/core";
import { type ComponentProps, useLayoutEffect, useState } from "react";
import { createStore, useStore } from "zustand";
import { Input } from "@/components/ui/input";

interface Editing {
  /** The name being edited, by what it names. */
  id: string | null;
}

interface InlineEditOptions {
  /** Keeps what was typed, when it is not what was there. */
  onSave: (id: string, text: string) => void;
  /** The text a name has now, which the field opens with. */
  textOf: (id: string) => string;
}

const createEdit = (first: InlineEditOptions) => {
  let options = first;
  const editing = createStore<Editing>(() => ({ id: null }));
  const edit = createInlineEdit<Editing>(
    {
      // It reads and writes its one key, and asks nothing else of a store.
      store: {
        get: editing.getState,
        set: (next: Partial<Editing>) => editing.setState(next),
      } as Store<Editing>,
    },
    {
      commit: (id, text) => {
        options.onSave(id, text);
        return true;
      },
      key: "id",
      value: (id) => options.textOf(id),
    }
  );
  /** A key ended the edit, and the text it was of is not back yet. */
  let ended = false;
  return {
    ...edit,
    /** Leaves the text as it was, and the focus where it went. */
    drop: () => editing.setState({ id: null }),
    editing,
    /**
     * The field's keys: whether one ended the edit is for the text drawn next. Tab leaves the
     * field, as a press elsewhere does.
     */
    keyDown: (event: KeyboardEvent) => {
      if (event.key !== "Tab") {
        edit.inputKeydown(event);
        ended = editing.getState().id === null;
      }
    },
    /**
     * Takes what shows the text when the field is drawn in its place (its `ref`): drawn again by
     * a key that ended the edit, it has the focus the edit started with.
     */
    returnFocusTo: (el: HTMLElement | null) => {
      if (el && ended) {
        ended = false;
        el.focus();
      }
    },
    /** Reads and keeps names through these from now on. */
    update: (next: InlineEditOptions) => {
      options = next;
    },
  };
};

type Edit = ReturnType<typeof createEdit>;

/**
 * Names edited in place, one at a time: `start` opens the field on one, `editing` is the one it is
 * open on, and `InlineEditInput` is the field.
 */
const useInlineEdit = (options: InlineEditOptions) => {
  const [edit] = useState(() => createEdit(options));
  useLayoutEffect(() => edit.update(options));
  return { edit, editing: useStore(edit.editing, ({ id }) => id) };
};

/**
 * The field a name is typed into, where the name was, which it opens with and selects. Enter keeps
 * what is typed, Escape or leaving the field drops it, and after either key the focus goes back to
 * where the edit started: to the text itself when that is what starts it, which
 * `edit.returnFocusTo` then takes from its `ref`.
 */
const InlineEditInput = ({
  edit,
  ...props
}: { edit: Edit } & Omit<
  ComponentProps<typeof Input>,
  "defaultValue" | "onBlur" | "onClick" | "onKeyDown" | "ref" | "value"
>) => (
  <Input
    {...props}
    onBlur={edit.drop}
    onClick={(e) => e.stopPropagation()}
    onKeyDown={(e) => {
      // What is around the field has keys of its own; typing is the field's.
      e.stopPropagation();
      edit.keyDown(e.nativeEvent);
    }}
    ref={(el: HTMLInputElement | null) => (el ? edit.bindInput(el) : undefined)}
  />
);

export { type Edit, InlineEditInput, useInlineEdit };
