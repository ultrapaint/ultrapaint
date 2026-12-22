import { Button } from "../../components/ui/button.tsx";
import { toast } from "../../components/ui/toast.tsx";
import { Specimen } from "../specimen.tsx";

const later = () =>
  new Promise<number>((resolve) => {
    setTimeout(() => resolve(3), 3000);
  });

const shown = [
  { name: "Plain", show: () => toast("Link copied") },
  {
    name: "Success, with its undo",
    show: () =>
      toast.success("Page deleted", {
        action: { label: "Undo", onAction: () => undefined },
        description: "Checkout",
      }),
  },
  { name: "Info", show: () => toast.info("A new version is out") },
  { name: "Warning", show: () => toast.warning("The disk is nearly full") },
  { name: "Error", show: () => toast.error("The page was not saved") },
  {
    name: "Running, then done",
    show: () =>
      toast.promise(later(), {
        error: "Not exported",
        loading: "Exporting…",
        success: (count: number) => `${count} pages exported`,
      }),
  },
];

export default () => (
  <>
    {shown.map(({ name, show }) => (
      <Specimen key={name} name={name}>
        <Button
          onClick={() => {
            show();
          }}
          variant="outline"
        >
          Show
        </Button>
      </Specimen>
    ))}
  </>
);
