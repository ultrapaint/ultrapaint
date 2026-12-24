import { FileIcon, SquareIcon, TypeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  type DropPosition,
  type LandingStore,
  landingClass,
  useLandingOn,
  useRowDrag,
} from "../../components/ui/row-drag.ts";
import {
  createTreeController,
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemLabel,
} from "../../components/ui/tree.tsx";
import { cn } from "../../lib/cn.ts";
import { FORCED, Specimen } from "../specimen.tsx";

const icon = "size-3.5 shrink-0 text-muted-foreground";

const pages = [
  {
    children: [
      { label: "Header", value: "header" },
      {
        children: [
          { label: "Card number", value: "number" },
          { label: "Name on the card", value: "name" },
        ],
        label: "Payment",
        value: "payment",
      },
    ],
    label: "Checkout",
    value: "checkout",
  },
  { label: "Pricing", value: "pricing" },
  { disabled: true, label: "Archive", value: "archive" },
];

/** Opens a folder whose pages never come, and one whose pages fail to. */
const Loaded = () => {
  const [controller] = useState(() => createTreeController());
  useEffect(() => {
    controller.expand("drafts");
    controller.expand("old");
  }, [controller]);
  return (
    <Tree
      aria-label="Folders"
      controller={controller}
      items={[
        { children: [], label: "Drafts", value: "drafts" },
        { children: [], label: "Old pages", value: "old" },
      ]}
      loadChildren={(value) =>
        value === "old"
          ? Promise.reject(new Error("no answer"))
          : new Promise(() => undefined)
      }
    />
  );
};

const Row = ({ landings, name }: { landings: LandingStore; name: string }) => {
  const landing = useLandingOn(landings, name);
  return (
    <TreeItem className="outline-none" value={name}>
      <TreeItemLabel
        className={cn(
          "flex h-row items-center rounded-md px-2 font-body [:focus-visible>&]:ring-2 [:focus-visible>&]:ring-ring [:focus-visible>&]:ring-inset",
          landing && landingClass[landing]
        )}
        data-row={name}
      >
        {name}
      </TreeItemLabel>
    </TreeItem>
  );
};

/** Drawn by its rows, which are dragged above and below one another. */
const Dragged = () => {
  const [names, setNames] = useState(["Header", "Card", "Footer"]);
  const { landings, onPointerDown } = useRowDrag({
    canDrag: () => true,
    onDrop: (dragged, over, position) =>
      setNames((was) => {
        const rest = was.filter((name) => name !== dragged);
        const at = rest.indexOf(over) + (position === "after" ? 1 : 0);
        return rest.toSpliced(at, 0, dragged);
      }),
    positionAt: (dragged, over, y): DropPosition | null => {
      if (dragged === over) {
        return null;
      }
      return y < 0.5 ? "before" : "after";
    },
  });
  return (
    <Tree
      aria-label="Layers"
      bare
      className="w-full select-none"
      onPointerDown={onPointerDown}
      walkOnly
    >
      {names.map((name) => (
        <Row key={name} landings={landings} name={name} />
      ))}
    </Tree>
  );
};

export default () => (
  <>
    <Specimen name="Rows with icons">
      <Tree
        aria-label="Layers"
        defaultExpanded={["page", "card"]}
        defaultValue="title"
      >
        <TreeItem value="page">
          <TreeItemLabel>
            <FileIcon aria-hidden className={icon} />
            <span className="truncate">Checkout</span>
          </TreeItemLabel>
          <TreeGroup>
            <TreeItem value="card">
              <TreeItemLabel>
                <SquareIcon aria-hidden className={icon} />
                <span className="truncate">Card</span>
              </TreeItemLabel>
              <TreeGroup>
                <TreeItem value="title">
                  <TreeItemLabel>
                    <TypeIcon aria-hidden className={icon} />
                    <span className="truncate">
                      Pay with the card on your account
                    </span>
                  </TreeItemLabel>
                </TreeItem>
              </TreeGroup>
            </TreeItem>
          </TreeGroup>
        </TreeItem>
      </Tree>
    </Specimen>
    <Specimen name="From data">
      <Tree
        aria-label="Pages"
        current="payment"
        defaultExpanded={["checkout"]}
        items={pages}
      />
    </Specimen>
    <Specimen name="Checkable">
      <Tree
        aria-label="Pages to publish"
        checkable
        defaultChecked={["header", "number"]}
        defaultExpanded={["checkout", "payment"]}
        items={pages}
        mode="none"
      />
    </Specimen>
    <Specimen name="Rows that load, and rows that did not">
      <Loaded />
    </Specimen>
    <Specimen name="Rows of its own, dragged into order">
      <Dragged />
    </Specimen>
    <Specimen name="Hover and focus">
      <Tree aria-label="Layers">
        {FORCED.slice(0, 2).map(({ force, name }) => (
          <TreeItem
            data-force={name === "Focus" ? force : undefined}
            key={name}
            value={name}
          >
            <TreeItemLabel data-force={name === "Hover" ? force : undefined}>
              {name}
            </TreeItemLabel>
          </TreeItem>
        ))}
      </Tree>
    </Specimen>
  </>
);
