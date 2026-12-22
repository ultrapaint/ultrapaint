import {
  HoverCard,
  HoverCardArrow,
  HoverCardContent,
  HoverCardTrigger,
} from "../../components/ui/hover-card.tsx";
import { FORCED, Specimen } from "../specimen.tsx";

const link = (force?: string) => (
  <HoverCard>
    <HoverCardTrigger data-force={force} href="#hover-card">
      Checkout
    </HoverCardTrigger>
    <HoverCardContent>
      <p className="font-body-medium">Checkout</p>
      <p className="text-muted-foreground">Three pages, saved on Tuesday.</p>
    </HoverCardContent>
  </HoverCard>
);

export default () => (
  <>
    <Specimen name="Opens over its link">{link()}</Specimen>
    <Specimen name="With an arrow">
      <HoverCard>
        <HoverCardTrigger href="#hover-card">Header</HoverCardTrigger>
        <HoverCardContent sideOffset={8}>
          <HoverCardArrow />
          Used on four pages.
        </HoverCardContent>
      </HoverCard>
    </Specimen>
    {FORCED.slice(0, 2).map(({ force, name }) => (
      <Specimen key={name} name={name}>
        {link(force)}
      </Specimen>
    ))}
  </>
);
