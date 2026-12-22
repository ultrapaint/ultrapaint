import { PlusIcon } from "lucide-react";
import {
  Button,
  ButtonLabel,
  ButtonSpinner,
} from "../../components/ui/button.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const variants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "destructive",
  "link",
] as const;
const sizes = ["xs", "sm", "default", "lg"] as const;
const iconSizes = ["icon-xs", "icon-sm", "icon", "icon-lg"] as const;
const row = "flex flex-wrap items-center gap-2";

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen className="w-120" key={variant} name={variant}>
        <div className={row}>
          <Button variant={variant}>Rest</Button>
          {FORCED.map(({ force, name }) => (
            <Button data-force={force} key={name} variant={variant}>
              {name}
            </Button>
          ))}
          <Button disabled variant={variant}>
            Disabled
          </Button>
          <Button aria-invalid variant={variant}>
            Invalid
          </Button>
        </div>
      </Specimen>
    ))}
    <Specimen className="w-96" name="Sizes">
      <div className={row}>
        {sizes.map((size) => (
          <Button key={size} size={size} variant="secondary">
            Publish
          </Button>
        ))}
      </div>
    </Specimen>
    <Specimen name="Icon sizes">
      <div className={row}>
        {iconSizes.map((size) => (
          <Button
            aria-label="Add a page"
            key={size}
            size={size}
            variant="secondary"
          >
            <PlusIcon />
          </Button>
        ))}
      </div>
    </Specimen>
    <Specimen name="Pending for 3 s once pressed">
      <Button
        onClick={() => new Promise((done) => setTimeout(done, 3000))}
        pendingAnnouncement="Publishing"
      >
        <ButtonSpinner />
        <ButtonLabel pending="Publishing…">Publish</ButtonLabel>
      </Button>
    </Specimen>
  </>
);
