import { useCallback } from "react";
import {
  useVirtualRows,
  VirtualRows,
} from "../../components/ui/virtual-rows.tsx";
import { Specimen } from "../specimen.tsx";

const LAYERS = Array.from({ length: 5000 }, (_, i) => ({
  key: `layer-${i}`,
  size: i % 10 === 0 ? 40 : 28,
}));

const Rows = () => {
  const list = useVirtualRows({ padding: 4, rows: LAYERS });
  const scroller = useCallback(
    (el: HTMLDivElement | null) => list.connect(el),
    [list]
  );
  return (
    <div
      className="h-32 w-full overflow-auto rounded-lg border font-body"
      ref={scroller}
    >
      <VirtualRows end={4} list={list}>
        {(index) => (
          <div
            className="flex items-end px-2 pb-1"
            style={{ height: LAYERS[index]?.size }}
          >
            Layer {index + 1}
          </div>
        )}
      </VirtualRows>
    </div>
  );
};

export default () => (
  <Specimen name="5,000 rows of two heights">
    <Rows />
  </Specimen>
);
