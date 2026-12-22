import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from "../../components/ui/meter.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    {[0, 68, 100].map((value) => (
      <Specimen key={value} name={`At ${value}`}>
        <Meter value={value}>
          <MeterLabel>Storage</MeterLabel>
          <MeterValue />
          <MeterTrack>
            <MeterIndicator />
          </MeterTrack>
        </Meter>
      </Specimen>
    ))}
  </>
);
