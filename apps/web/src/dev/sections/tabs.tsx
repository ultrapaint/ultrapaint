import {
  Tabs,
  TabsList,
  TabsPanel,
  TabsTab,
} from "../../components/ui/tabs.tsx";
import { Specimen } from "../specimen.tsx";

const variants = ["default", "line"] as const;

export default () => (
  <>
    {variants.map((variant) => (
      <Specimen className="w-72" key={variant} name={variant}>
        <Tabs defaultValue="design">
          <TabsList variant={variant}>
            <TabsTab value="design">Design</TabsTab>
            <TabsTab data-force="hover" value="code">
              Code
            </TabsTab>
            <TabsTab data-force="focus focus-visible" value="notes">
              Notes
            </TabsTab>
            <TabsTab disabled value="history">
              History
            </TabsTab>
          </TabsList>
          <TabsPanel value="design">The page as it is drawn.</TabsPanel>
          <TabsPanel value="code">The page as code.</TabsPanel>
          <TabsPanel value="notes">What was said about it.</TabsPanel>
        </Tabs>
      </Specimen>
    ))}
  </>
);
