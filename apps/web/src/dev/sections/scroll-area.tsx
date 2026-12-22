import {
  ScrollArea,
  ScrollAreaContent,
  ScrollAreaItem,
  ScrollAreaScrollToEnd,
  ScrollAreaViewport,
} from "../../components/ui/scroll-area.tsx";
import { Specimen } from "../specimen.tsx";

const versions = Array.from({ length: 24 }, (_, i) => `Version ${i + 1}`);

export default () => (
  <Specimen name="Scrolls, and goes to its end">
    <ScrollArea className="h-48 w-full rounded-lg border">
      <ScrollAreaViewport>
        <ScrollAreaContent className="gap-1 p-3">
          {versions.map((version) => (
            <ScrollAreaItem className="font-body" key={version}>
              {version}
            </ScrollAreaItem>
          ))}
        </ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollToEnd />
    </ScrollArea>
  </Specimen>
);
