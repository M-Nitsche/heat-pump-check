import "./env.ts";
import { type JobContext, ServerOptions, cli, defineAgent, llm, voice } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import { fileURLToPath } from "node:url";
import { AGENT_INSTRUCTIONS } from "../src/chat/instructions.ts";
import { TOOL_SPECS } from "../src/chat/toolSpecs.ts";

// The voice and chat agent. It only talks: every tool call goes over LiveKit RPC to the
// homeowner's browser, which holds the question tree, the answers and the rules engine.
// So the browser's state is the single source of truth for chat, voice and the wizard.

const RPC_TIMEOUT_MS = 15_000;

export default defineAgent({
  entry: async (ctx: JobContext) => {
    await ctx.connect();
    const homeowner = await ctx.waitForParticipant();
    const me = ctx.room.localParticipant!;

    const tools = TOOL_SPECS.map((spec) =>
      llm.tool({
        name: spec.name,
        description: spec.description,
        parameters: spec.parameters as never,
        execute: async (args: unknown) => {
          try {
            return await me.performRpc({
              destinationIdentity: homeowner.identity,
              method: spec.name,
              payload: JSON.stringify(args ?? {}),
              responseTimeout: RPC_TIMEOUT_MS,
            });
          } catch (e) {
            return JSON.stringify({ error: `The app didn't respond (${(e as Error).message}). Apologise briefly and try again.` });
          }
        },
      }),
    );

    const session = new voice.AgentSession({
      llm: new openai.realtime.RealtimeModel({
        model: process.env.OPENAI_REALTIME_MODEL || undefined,
        voice: process.env.OPENAI_REALTIME_VOICE || undefined,
      }),
      maxToolSteps: 6,
    });

    // The browser tells the agent about things that happen outside the conversation, e.g. an upload that was read.
    me.registerRpcMethod("app_event", async (data) => {
      session.generateReply({ instructions: data.payload });
      return "ok";
    });

    await session.start({
      agent: new voice.Agent({ instructions: AGENT_INSTRUCTIONS, tools }),
      room: ctx.room,
      inputOptions: { participantIdentity: homeowner.identity },
    });
    session.generateReply({ instructions: "Begin now: call get_state, greet the homeowner in one sentence and ask the first question." });
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url) }));
