# Learning follow-up agent: live results, 2026-12-05

All classes are invented. The agent ran on `gpt-4o-mini`, and `gpt-4.1-mini` wrote and checked the questions.

| Set | Result of the last full run | Note |
|---|---|---|
| 22 tuned cases | 21 correct | One (N5) stopped on a provider timeout, saved nothing and said so. It passed when run again. |
| 8 science cases | 8 correct | They also passed 8 of 8 the first time they were ever run. |

- The run file records 20 of 22. M3 was a false alarm: the marked answer, 11/15, is right, but the checker could not read options written as full steps. The checker is fixed.
- Time: about 3 seconds when no practice is needed, 27 to 52 seconds when practice is prepared.
- Cost of the last full run: USD 0.077 for 30 cases. All live runs together: USD 0.362 of the USD 1 cap.
- Exact calculation confirmed 47 fraction answers in the runs of that day. Other questions were checked by a model only, so a teacher must still read them.
- Known weakness: practice on adding fractions sometimes includes a question on comparing or simplifying them.

## One failure and its fix

In the first science run the agent told the teacher that many students confuse chlorophyll with chloroplasts. The class data said nothing of the kind, and the automatic checks had passed it.
The model no longer writes that message. Code writes it from the measured results, and two guard tests try to break this rule.