import { useState } from "react";
import { SidePanel } from "../../components/ui/side-panel.tsx";
import { Specimen } from "../specimen.tsx";

const card =
  "pointer-events-auto rounded-lg border bg-card p-2 font-body text-card-foreground";

const Side = ({
  away = false,
  name,
  side,
}: {
  away?: boolean;
  name: string;
  side: "left" | "right";
}) => {
  const [collapsed, setCollapsed] = useState(away);
  const [size, setSize] = useState(120);
  return (
    <div className="h-28 w-full rounded-lg bg-muted p-1">
      <SidePanel
        aria-label={`Resize ${name}`}
        collapsed={collapsed}
        defaultSize={120}
        maxSize={160}
        minSize={80}
        onCollapsedChange={setCollapsed}
        onSizeChange={setSize}
        side={side}
        size={size}
      >
        <div className={collapsed ? card : `${card} min-h-0 flex-1`}>
          {name}
        </div>
      </SidePanel>
    </div>
  );
};

export default () => (
  <>
    <Specimen name="On the left">
      <Side name="Layers" side="left" />
    </Specimen>
    <Specimen name="On the right">
      <Side name="Design" side="right" />
    </Specimen>
    <Specimen name="Put away">
      <Side away name="Layers" side="left" />
    </Specimen>
  </>
);
