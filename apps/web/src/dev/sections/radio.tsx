import { Radio, RadioGroup } from "../../components/ui/radio.tsx";
import { Choice, FORCED, Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen name="Chosen, not chosen, disabled">
      <RadioGroup aria-label="Export as" defaultValue="png">
        {["PNG", "SVG", "PDF"].map((format) => (
          <Choice key={format} name={format}>
            <Radio disabled={format === "PDF"} value={format.toLowerCase()} />
          </Choice>
        ))}
      </RadioGroup>
    </Specimen>
    <Specimen name="All disabled">
      <RadioGroup aria-label="Export as" defaultValue="png" disabled>
        {["PNG", "SVG"].map((format) => (
          <Choice key={format} name={format}>
            <Radio value={format.toLowerCase()} />
          </Choice>
        ))}
      </RadioGroup>
    </Specimen>
    <Specimen name="Invalid">
      <RadioGroup aria-label="Export as">
        <Choice name="PNG">
          <Radio aria-invalid value="png" />
        </Choice>
      </RadioGroup>
    </Specimen>
    {FORCED.slice(1, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <RadioGroup aria-label="Export as" defaultValue="png">
          {["PNG", "SVG"].map((format) => (
            <Choice key={format} name={format}>
              <Radio data-force={force} value={format.toLowerCase()} />
            </Choice>
          ))}
        </RadioGroup>
      </Specimen>
    ))}
  </>
);
