import {
  Bubble,
  BubbleContent,
  BubbleGroup,
  BubbleReactions,
} from "../../components/ui/bubble.tsx";
import { Specimen } from "../specimen.tsx";

const variants = [
  "default",
  "secondary",
  "muted",
  "tinted",
  "outline",
  "ghost",
  "destructive",
] as const;

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen key={variant} name={variant}>
        <Bubble variant={variant}>
          <BubbleContent>Make the header shorter.</BubbleContent>
        </Bubble>
      </Specimen>
    ))}
    <Specimen className="w-72" name="A group at the end, with a reaction">
      <BubbleGroup className="w-full pb-4">
        <Bubble align="end">
          <BubbleContent>Use the brand’s green.</BubbleContent>
        </Bubble>
        <Bubble align="end">
          <BubbleContent>And drop the shadow.</BubbleContent>
          <BubbleReactions>
            <span className="font-body-small">2</span>
          </BubbleReactions>
        </Bubble>
      </BubbleGroup>
    </Specimen>
  </>
);
