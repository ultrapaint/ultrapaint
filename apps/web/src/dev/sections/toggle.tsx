import { AlignCenterIcon, AlignLeftIcon, AlignRightIcon } from "lucide-react";
import { Toggle, ToggleGroup } from "../../components/ui/toggle.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const variants = ["default", "outline"] as const;
const sizes = ["sm", "default", "lg"] as const;
const row = "flex items-center gap-2";

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen className="w-96" key={variant} name={variant}>
        <div className={row}>
          <Toggle variant={variant}>Off</Toggle>
          <Toggle defaultPressed variant={variant}>
            On
          </Toggle>
          {FORCED.map(({ force, name }) => (
            <Toggle data-force={force} key={name} variant={variant}>
              {name}
            </Toggle>
          ))}
          <Toggle disabled variant={variant}>
            Disabled
          </Toggle>
        </div>
      </Specimen>
    ))}
    <Specimen name="Sizes">
      <div className={row}>
        {sizes.map((size) => (
          <Toggle defaultPressed key={size} size={size}>
            Bold
          </Toggle>
        ))}
      </div>
    </Specimen>
    <Specimen name="A group">
      <ToggleGroup aria-label="Align" className="flex" defaultValue={["left"]}>
        <Toggle aria-label="Left" value="left">
          <AlignLeftIcon />
        </Toggle>
        <Toggle aria-label="Centre" value="centre">
          <AlignCenterIcon />
        </Toggle>
        <Toggle aria-label="Right" value="right">
          <AlignRightIcon />
        </Toggle>
      </ToggleGroup>
    </Specimen>
  </>
);
