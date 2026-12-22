import { useState } from "react";
import {
  InlineEditInput,
  useInlineEdit,
} from "../../components/ui/inline-edit.tsx";
import { Specimen } from "../specimen.tsx";

const Renamed = () => {
  const [name, setName] = useState("Checkout");
  const { edit, editing } = useInlineEdit({
    onSave: (_id, text) => setName(text),
    textOf: () => name,
  });
  return editing === null ? (
    <button
      className="h-6 w-full rounded-md px-2 text-left font-body outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
      onClick={() => edit.start("name")}
      ref={(el) => edit.returnFocusTo(el)}
      type="button"
    >
      {name}
    </button>
  ) : (
    <InlineEditInput aria-label="Name" className="h-6" edit={edit} />
  );
};

export default () => (
  <Specimen name="A name, renamed on a press">
    <Renamed />
  </Specimen>
);
