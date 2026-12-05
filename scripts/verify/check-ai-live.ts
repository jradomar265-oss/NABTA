// Shows which AI each feature would use with the server's environment. Makes no provider
// call and never prints a key: only "mock" or "live" and the provider label (model name).
import * as nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());

async function main() {
  const ai = await import("../../src/lib/ai");
  const rows: [string, () => { setup: { isMock: boolean; label: string } }][] = [
    ["Lesson analyser", () => ai.resolveLessonAnalyzer()],
    ["Challenge generator", () => ai.resolveChallengeGenerator()],
    ["Learning analyst", () => ai.resolveLearningAnalyst()],
    ["Study buddy (companion)", () => ai.resolveCompanion()],
  ];
  for (const [name, resolve] of rows) {
    try {
      const { setup } = resolve();
      console.log(`${setup.isMock ? "MOCK" : "LIVE"}  ${name}: ${setup.label}`);
    } catch (error) {
      console.log(`ERROR ${name}: ${(error as Error).message}`);
    }
  }
  try {
    const context = ai.resolveLessonContextGenerator();
    console.log(`${context.setup?.isMock ? "MOCK" : "LIVE"}  Lesson context: ${context.setup?.label ?? "configured"}`);
  } catch (error) {
    console.log(`ERROR Lesson context: ${(error as Error).message}`);
  }
  console.log(`${process.env.AI_PROVIDER === "openai" ? "LIVE" : "MOCK"}  Follow-up agent (NABTA Axis): capped at USD 1 in total by the database`);
}
main();
