import type { SupabaseClient } from "@supabase/supabase-js";

import type { Locale } from "@/i18n/config";
import { pick } from "@/i18n/define";
import { schoolActions } from "@/i18n/messages/school-actions";

export type AxisLevel = "none" | "core" | "expanded" | "advanced";

/**
 * The levels in order. Each one includes those before it. The database decides which one a class has.
 * `name` and `plan` are product names; what each level does is in the school-analytics catalogue (`axis.level`).
 */
export const AXIS_LEVELS: { id: Exclude<AxisLevel, "none">; feature: string; name: string; plan: string }[] = [
  { id: "core", feature: "axis_core", name: "Axis Core", plan: "Core" }, // i18n-ignore: English reference copy; pages read the catalogue
  { id: "expanded", feature: "axis_expanded", name: "Axis Expanded", plan: "Growth" }, // i18n-ignore: English reference copy; pages read the catalogue
  { id: "advanced", feature: "axis_advanced", name: "Axis Advanced", plan: "Scale" }, // i18n-ignore: English reference copy; pages read the catalogue
];

/** Shown when a class's school has no active plan. */
export const noAxisMessage = (locale: Locale) => pick(schoolActions, locale).planRules.noAxis;
/** The English sentence, kept for existing callers. */
export const NO_AXIS = noAxisMessage("en");

/** Before migration 055 there are no levels, and every class works as it did. */
export async function classAxisLevel(supabase: Pick<SupabaseClient, "rpc">, classroomId: string): Promise<AxisLevel> {
  const { data, error } = await supabase.rpc("classroom_axis_level", { p_classroom_id: classroomId });
  if (error) return error.code === "PGRST202" ? "expanded" : "none";
  return (data as AxisLevel | null) ?? "none";
}

/** Reading results comes with every level. Practice and comparison start at Expanded. */
export const canPractise = (level: AxisLevel) => level === "expanded" || level === "advanced";
