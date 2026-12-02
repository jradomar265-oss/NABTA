import {
  createOpenAILessonContextGenerator,
  type OpenAILessonContextOptions,
} from "./lesson-context-openai";
import type { LessonContextGenerator } from "./lesson-context";

/**
 * Provider boundary for live lesson-context generation.
 *
 * Kept as a thin, named factory so the resolver has one obvious place to swap
 * providers. This module contains no transport logic and performs no network
 * access itself — the OpenAI adapter owns that.
 */

export type LiveLessonContextGeneratorOptions = OpenAILessonContextOptions;

/** Create the live lesson-context generator (currently the OpenAI adapter). */
export function createLiveLessonContextGenerator(
  options: LiveLessonContextGeneratorOptions,
): LessonContextGenerator {
  return createOpenAILessonContextGenerator(options);
}
