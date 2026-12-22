import { HistoryIcon } from "lucide-react";
import {
  Marker,
  MarkerContent,
  MarkerIcon,
} from "../../components/ui/marker.tsx";
import { Specimen } from "../specimen.tsx";

const variants = ["default", "border", "separator"] as const;

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen className="w-72" key={variant} name={variant}>
        <Marker variant={variant}>
          <MarkerIcon>
            <HistoryIcon />
          </MarkerIcon>
          <MarkerContent>Version 12 restored</MarkerContent>
        </Marker>
      </Specimen>
    ))}
  </>
);
