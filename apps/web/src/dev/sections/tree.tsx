import { FileIcon, SquareIcon, TypeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import {
  createTreeController,
  Tree,
  TreeGroup,
  TreeItem,
  TreeItemLabel,
} from "../../components/ui/tree.tsx";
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
