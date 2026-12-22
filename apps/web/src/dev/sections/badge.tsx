import { Badge } from "../../components/ui/badge.tsx";
import { Specimen } from "../specimen.tsx";

const variants = [
  "default",
  "secondary",
  "outline",
  "ghost",
  "link",
  "destructive",
] as const;

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen className="w-28" key={variant} name={variant}>
        <Badge variant={variant}>Draft</Badge>
      </Specimen>
    ))}
  </>
);
