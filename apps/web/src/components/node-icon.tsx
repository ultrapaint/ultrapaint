import type {
  CombineOperation,
  DesignNode,
} from "@ultrapaint/contracts/document";
import {
  Component,
  File,
  Image,
  type LucideIcon,
  PenTool,
  SquareDashed,
  SquaresExclude,
  SquaresIntersect,
  SquaresSubtract,
  SquaresUnite,
  StretchHorizontal,
  StretchVertical,
  Type,
} from "lucide-react";

/** The icon of each way of combining vectors, in the layers and the inspector alike. */
export const COMBINE_ICONS: Record<CombineOperation, LucideIcon> = {
  exclude: SquaresExclude,
  intersect: SquaresIntersect,
  subtract: SquaresSubtract,
  union: SquaresUnite,
};

/**
 * The icon of a node's type, as the layers show it: one glyph per kind,
 * drawn so a row reads as its layout. A row lays its children side by side, a column one under
 * the other, a group stacks them freely; a combined vector shows how it combines.
 */
export const NodeIcon = ({
  className = "size-3",
  node,
}: {
  className?: string;
  node: DesignNode;
}) => {
  switch (node.type) {
    case "page":
      return <File className={className} />;
    case "row":
      return <StretchVertical className={className} />;
    case "column":
      return <StretchHorizontal className={className} />;
    case "group":
      return <SquareDashed className={className} />;
    case "text":
      return <Type className={className} />;
    case "image":
      return <Image className={className} />;
    case "vector": {
      const Icon = node.combine ? COMBINE_ICONS[node.combine] : PenTool;
      return <Icon className={className} />;
    }
    default:
      return <Component className={className} />;
  }
};
