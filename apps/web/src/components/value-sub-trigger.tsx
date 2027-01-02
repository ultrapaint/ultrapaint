import { MenuSubTrigger } from "@/components/ui/menu";

/** A menu row that opens a choice: what it sets, then the value it has now at the row's end. */
export const ValueSubTrigger = ({
  name,
  value,
}: {
  name: string;
  value: string | null | undefined;
}) => (
  <MenuSubTrigger>
    <span className="shrink-0">{name}</span>
    <span className="min-w-0 flex-1 truncate text-right font-body-small text-muted-foreground">
      {value}
    </span>
  </MenuSubTrigger>
);
