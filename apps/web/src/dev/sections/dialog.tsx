import { Button } from "../../components/ui/button.tsx";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../../components/ui/dialog.tsx";
import { Field, FieldLabel } from "../../components/ui/field.tsx";
import { Input } from "../../components/ui/input.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <Specimen name="Opens from its button">
    <Dialog>
      <DialogTrigger render={<Button variant="outline" />}>
        Rename canvas
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename canvas</DialogTitle>
          <DialogDescription>
            Links to its pages follow the new name.
          </DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel>Name</FieldLabel>
          <Input defaultValue="Checkout" />
        </Field>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Cancel
          </DialogClose>
          <DialogClose render={<Button />}>Rename</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </Specimen>
);
