// An invented practice bank in the shape the model must return. Used by tests and by the
// demo server's fake AI endpoint, so no request ever reaches a real provider.
export function fakeBank(misconceptions = [], { practice = [2, 2, 2], checks = 6 } = {}) {
  const questions = [];
  let n = 0;
  const q = (purpose, difficulty) => {
    n++;
    return {
      purpose, difficulty, kind: "multiple_choice",
      prompt: `Practice ${n}: a bean plant sits in a sunny window. Which of these does it use to build sugar in its leaves (case ${n})?`,
      explanation: "Leaves take in carbon dioxide from the air and use light energy to make sugar.",
      options: ["Carbon dioxide from the air", "Soil it pulls up through the roots", "Oxygen it breathes in"],
      correctIndex: 0,
      hint: "Think about what enters the leaf, not what the roots carry.",
      misconceptions: ["", misconceptions[0] ?? "Thinks a plant gets its food from the soil.", "Mixes up what a plant takes in with what it gives out."],
    };
  };
  ["easy", "medium", "hard"].forEach((level, i) => { for (let k = 0; k < practice[i]; k++) questions.push(q("practice", level)); });
  for (let k = 0; k < checks; k++) questions.push(q("check", k % 2 ? "hard" : "medium"));
  return {
    explanation: "Think of a leaf as a small kitchen. Air brings in carbon dioxide, the roots bring water, and sunlight is the heat for cooking. The leaf cooks these into sugar, and oxygen is what is left over.",
    workedExample: {
      problem: "A potted plant is kept in a dark cupboard for a week. Why does it stop growing?",
      steps: ["Name what a plant needs to make food: light, water and carbon dioxide.", "In the cupboard, light is missing.", "Without light the leaves cannot make sugar, so there is nothing to grow with."],
      answer: "It has no light, so its leaves cannot make food.",
    },
    remedies: misconceptions.map((misconception) => ({ misconception, hint: "Roots bring water and minerals, not food. The food is made in the leaves from air and water, using light." })),
    questions,
  };
}
