import { FileIcon } from "lucide-react";
import { Button } from "../../components/ui/button.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../components/ui/empty.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <Specimen className="w-96" name="With an icon and an action">
    <Empty className="w-full">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FileIcon />
        </EmptyMedia>
        <EmptyTitle>No pages yet</EmptyTitle>
        <EmptyDescription>
          Draw one, or ask an agent for a first version.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>New page</Button>
      </EmptyContent>
    </Empty>
  </Specimen>
);
