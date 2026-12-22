import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  AccordionTrigger,
} from "../../components/ui/accordion.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const groups = [
  { text: "Width, height and the way it resizes.", value: "Size" },
  { text: "Direction, gap and padding.", value: "Layout" },
  { text: "Fill, border and shadow.", value: "Appearance" },
];

export default () => (
  <>
    <Specimen className="w-72" name="One open, one disabled">
      <Accordion defaultValue={["Size"]}>
        {groups.map(({ text, value }) => (
          <AccordionItem
            disabled={value === "Appearance"}
            key={value}
            value={value}
          >
            <AccordionHeader>
              <AccordionTrigger>{value}</AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel>{text}</AccordionPanel>
          </AccordionItem>
        ))}
      </Accordion>
    </Specimen>
    {FORCED.map(({ force, name }) => (
      <Specimen key={name} name={name}>
        <Accordion>
          <AccordionItem value="Size">
            <AccordionHeader>
              <AccordionTrigger data-force={force}>Size</AccordionTrigger>
            </AccordionHeader>
            <AccordionPanel>Width and height.</AccordionPanel>
          </AccordionItem>
        </Accordion>
      </Specimen>
    ))}
  </>
);
