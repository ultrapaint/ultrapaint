import {
  Radio,
  RadioCard,
  RadioGroup,
  RadioMark,
} from "../../components/ui/radio.tsx";
import { Choice, FORCED, Specimen } from "../specimen.tsx";

/** Two cards, the first chosen; `force` holds the second in a state. */
const Cards = ({ force }: { force?: string }) => (
  <RadioGroup aria-label="Save in" defaultValue="project">
    {["Project", "Folder"].map((place) => (
      <RadioCard
        className="flex items-center gap-2 px-2 py-1 font-body"
        data-force={place === "Folder" ? force : undefined}
        key={place}
        value={place.toLowerCase()}
      >
        <RadioMark />
        {place}
      </RadioCard>
    ))}
  </RadioGroup>
);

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
    <Specimen name="Cards">
      <Cards />
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={`Cards, ${name.toLowerCase()}`}>
        <Cards force={force} />
      </Specimen>
    ))}
  </>
);
