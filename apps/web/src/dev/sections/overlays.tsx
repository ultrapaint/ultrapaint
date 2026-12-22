import { Button } from "../../components/ui/button.tsx";
import { toast } from "../../components/ui/toast.tsx";
import { Specimen } from "../specimen.tsx";

const pages = ["Home", "Pricing", "Checkout"];

export default () => (
  <Specimen name="Stacks what it is told">
    <Button
      onClick={() => {
        for (const page of pages) {
          toast.success(`${page} published`);
        }
      }}
      variant="outline"
    >
      Publish 3 pages
    </Button>
  </Specimen>
);
