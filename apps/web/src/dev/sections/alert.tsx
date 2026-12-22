import { InfoIcon, OctagonXIcon } from "lucide-react";
import {
  Alert,
  AlertAction,
  AlertDescription,
  AlertTitle,
} from "../../components/ui/alert.tsx";
import { Button } from "../../components/ui/button.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <>
    <Specimen className="w-96" name="Default, with an action">
      <Alert>
        <InfoIcon />
        <AlertTitle>The dev server stopped</AlertTitle>
        <AlertDescription>
          Pages show what was drawn last until it runs again.
        </AlertDescription>
        <AlertAction>
          <Button size="sm" variant="outline">
            Start
          </Button>
        </AlertAction>
      </Alert>
    </Specimen>
    <Specimen className="w-96" name="Destructive">
      <Alert variant="destructive">
        <OctagonXIcon />
        <AlertTitle>The page could not be saved</AlertTitle>
        <AlertDescription>
          The disk is full. Free some space, then save again.
        </AlertDescription>
      </Alert>
    </Specimen>
  </>
);
