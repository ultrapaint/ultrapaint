import { Trash2Icon } from "lucide-react";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "../../components/ui/alert-dialog.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Specimen } from "../specimen.tsx";

const Confirm = ({ size }: { size: "default" | "sm" }) => {
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog onOpenChange={setOpen} open={open}>
      <AlertDialogTrigger render={<Button variant="outline" />}>
        Delete page
      </AlertDialogTrigger>
      <AlertDialogContent size={size}>
        <AlertDialogHeader>
          {size === "sm" ? (
            <AlertDialogMedia>
              <Trash2Icon />
            </AlertDialogMedia>
          ) : null}
          <AlertDialogTitle>Delete “Checkout”?</AlertDialogTitle>
          <AlertDialogDescription>
            Its three variants go with it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => setOpen(false)}
            variant="destructive"
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default () => (
  <>
    <Specimen name="Default">
      <Confirm size="default" />
    </Specimen>
    <Specimen name="Small, with an icon">
      <Confirm size="sm" />
    </Specimen>
  </>
);
