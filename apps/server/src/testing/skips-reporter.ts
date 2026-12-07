/**
 * Names, once the run ends, every test skipped with a reason (`skipUnlessConfined`): the default
 * reporter only counts skips, and a run on a machine whose sandbox could not start would read as
 * one that checked it. CI's `check` says here whether it confined the agents of its tests.
 */
import type { Reporter, TestModule } from "vitest/node";

export default class SkipsReporter implements Reporter {
  onTestRunEnd(modules: readonly TestModule[]) {
    const skipped = modules.flatMap((module) =>
      [...module.children.allTests("skipped")].flatMap((test) => {
        const result = test.result();
        return result.state === "skipped" && result.note
          ? [
              `  ↓ ${module.relativeModuleId} > ${test.fullName}: ${result.note}`,
            ]
          : [];
      })
    );
    if (skipped.length > 0) {
      process.stdout.write(`\nSkipped, and why:\n${skipped.join("\n")}\n`);
    }
  }
}
