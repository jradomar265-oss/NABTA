import type { SupabaseClient } from "@supabase/supabase-js";

export type AxisLevel = "none" | "core" | "expanded" | "advanced";

/** The levels in order. Each one includes those before it. The database decides which one a class has. */
export const AXIS_LEVELS: { id: Exclude<AxisLevel, "none">; feature: string; name: string; plan: string; does: string }[] = [
  { id: "core", feature: "axis_core", name: "Axis Core", plan: "Core", does: "The agent reads a class's results and names the weakest point." },
  { id: "expanded", feature: "axis_expanded", name: "Axis Expanded", plan: "Growth", does: "It also prepares practice for the teacher to approve, then compares before and after." },
  { id: "advanced", feature: "axis_advanced", name: "Axis Advanced", plan: "Scale", does: "Owners and admins see where every class needs help, in one view." },
];

export const NO_AXIS = "Your school has no active plan, so NABTA Axis is off for this class.";

/** Before migration 055 there are no levels, and every class works as it did. */
export async function classAxisLevel(supabase: Pick<SupabaseClient, "rpc">, classroomId: string): Promise<AxisLevel> {
  const { data, error } = await supabase.rpc("classroom_axis_level", { p_classroom_id: classroomId });
  if (error) return error.code === "PGRST202" ? "expanded" : "none";
  return (data as AxisLevel | null) ?? "none";
}

/** Reading results comes with every level. Practice and comparison start at Expanded. */
export const canPractise = (level: AxisLevel) => level === "expanded" || level === "advanced";