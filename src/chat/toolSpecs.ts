// The tools the conversation agent can call, as plain JSON schema so any LLM runtime can
// use them (the LiveKit agent in voice-agent/ imports this file). They are generic: the
// question tree comes back from get_state, so changing src/questions/tree.ts needs no
// change here. The browser runs them (src/chat/tools.ts) against the app's live state.

export interface ToolSpec {
  name: ToolName;
  description: string;
  parameters: Record<string, unknown>;
}

export type ToolName = "get_state" | "answer" | "request_upload" | "continue_check" | "get_result" | "show_result";

const NO_PARAMS = { type: "object", properties: {}, required: [], additionalProperties: false };

export const TOOL_SPECS: ToolSpec[] = [
  {
    name: "get_state",
    description:
      "Read where the check stands: what's answered, the current result in one line, and the next step to take (a question to ask, a double-check, a no-go to explain, or done). Call it at the start and whenever you are unsure what to do next.",
    parameters: NO_PARAMS,
  },
  {
    name: "answer",
    description:
      'Save what the homeowner said, as soon as they say it. One entry per question; several at once when they volunteer more. value is a choice id, a number, a list of choice ids for multi questions ([] for none), or "dont_know". Returns what was saved, any errors to clarify, and the next step.',
    parameters: {
      type: "object",
      properties: {
        answers: {
          type: "array",
          items: {
            type: "object",
            properties: {
              question_id: { type: "string", description: "A question_id from get_state or a previous step." },
              value: {
                anyOf: [{ type: "string" }, { type: "number" }, { type: "array", items: { type: "string" } }],
                description: 'Choice id, number, list of choice ids, or "dont_know".',
              },
              unit: { type: ["string", "null"], description: "Only for numbers given in another unit, using a unit id from the question, e.g. litres_oil." },
            },
            required: ["question_id", "value", "unit"],
            additionalProperties: false,
          },
        },
      },
      required: ["answers"],
      additionalProperties: false,
    },
  },
  {
    name: "request_upload",
    description:
      "Show an upload button in the chat: the energy bill (photo or PDF), a radiator photo, or a photo of the outdoor spot. The app reads the file and tells you what it found; wait for that.",
    parameters: {
      type: "object",
      properties: { kind: { type: "string", enum: ["bill", "radiator", "outdoor"] } },
      required: ["kind"],
      additionalProperties: false,
    },
  },
  {
    name: "continue_check",
    description: "After a no-go, the homeowner wants to carry on with the remaining questions anyway.",
    parameters: NO_PARAMS,
  },
  {
    name: "get_result",
    description:
      "The full result from the app's rules engine: colour, confidence, heat pump size, running costs, every check with its reason, what the homeowner can do, what a technician must check, and the assumptions. Use it to explain; never state numbers it doesn't contain.",
    parameters: NO_PARAMS,
  },
  {
    name: "show_result",
    description: "Switch the screen to the full result report.",
    parameters: NO_PARAMS,
  },
];
