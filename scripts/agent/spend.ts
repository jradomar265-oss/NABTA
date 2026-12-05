import fs from "node:fs";

/**
 * A hard ceiling for every live measurement together, kept in a file so it survives between runs.
 * The worst case is written down before each request and replaced by the real cost afterwards,
 * so a crash can only overstate what was spent.
 */
export const CAP_USD = 1;
const FILE = "docs/agent-evaluation/spend.json";
/** USD per million tokens. A model that is not listed is refused. */
const PRICES: Record<string, { input: number; output: number }> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
};

function cost(model: string, input: number, output: number): number {
  const price = PRICES[model];
  if (!price) throw new Error(`No price is recorded for ${model}.`);
  return (input * price.input + output * price.output) / 1e6;
}
export const totalSpent = (): number => (fs.existsSync(FILE) ? (JSON.parse(fs.readFileSync(FILE, "utf8")) as { usd: number }).usd : 0);
const save = (usd: number) => fs.writeFileSync(FILE, JSON.stringify({ usd: Math.round(usd * 1e8) / 1e8, capUsd: CAP_USD }, null, 2));

export type Usage = { inputTokens: number; outputTokens: number };

export async function paid<T>(request: { model: string; chars: number; maxOutput: number }, call: () => Promise<{ value: T; usage: Usage | null }>): Promise<{ value: T; usd: number; usage: Usage }> {
  // One token per character is far above the real count, in English and in Arabic.
  const worst = cost(request.model, request.chars, request.maxOutput);
  const before = totalSpent();
  if (before + worst > CAP_USD) throw new Error("spend_cap_reached");
  save(before + worst);
  try {
    const { value, usage } = await call();
    const usd = usage ? cost(request.model, usage.inputTokens, usage.outputTokens) : worst;
    save(before + usd);
    return { value, usd, usage: usage ?? { inputTokens: 0, outputTokens: 0 } };
  } catch (error) {
    // The provider rejected the request before doing any work, so nothing was charged.
    const status = (error as { status?: number }).status ?? Number(/http-(\d+)/.exec(String((error as { detail?: string }).detail))?.[1]);
    if (status >= 400 && status < 500) save(before);
    throw error;
  }
}
