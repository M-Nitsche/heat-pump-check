import "./env.ts";
import { type JobContext, ServerOptions, cli, defineAgent, llm, voice } from "@livekit/agents";
import * as openai from "@livekit/agents-plugin-openai";
import { AudioStream, RoomEvent, TrackKind, type RemoteTrack } from "@livekit/rtc-node";
import { fileURLToPath } from "node:url";
import { AGENT_INSTRUCTIONS } from "../src/chat/instructions.ts";
import { TOOL_SPECS } from "../src/chat/toolSpecs.ts";
import { AGENT_NAME, DEV_AGENT_NAME, MAX_SESSION_MINUTES } from "../src/shared/voice.ts";

// The voice and chat agent. It only talks: every tool call goes over LiveKit RPC to the
// homeowner's browser, which holds the question tree, the answers and the rules engine.
// So the browser's state is the single source of truth for chat, voice and the wizard.
// `tsx agent.ts dev` on a laptop, `tsx agent.ts start` in the LiveKit Cloud container.

const RPC_TIMEOUT_MS = 15_000;
const GOODBYE_MS = 10_000;
const dev = process.argv.includes("dev");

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
        // Push to talk (below): the browser decides when a turn ends, not the model's voice detection.
        // No server-side noise reduction: the browser already suppresses noise, and "near_field"
        // filtered out a laptop mic's voice at arm's length (empty transcripts).
        turnDetection: null,
      }),
      // Demos happen in loud rooms, where voice detection keeps hearing "speech" from the background,
      // so a turn never ends and nothing gets answered. The homeowner taps to talk and taps when done.
      turnDetection: "manual",
      maxToolSteps: 6,
    });

    // How much audio each turn carried and how loud, to tell a silent or muffled mic from a recognition problem.
    const turn = { open: false, seconds: 0, sumSq: 0, samples: 0 };
    const measure = async (track: RemoteTrack) => {
      for await (const frame of new AudioStream(track)) {
        if (!turn.open) continue;
        turn.seconds += frame.samplesPerChannel / frame.sampleRate;
        for (const v of frame.data) turn.sumSq += (v / 32768) ** 2;
        turn.samples += frame.data.length;
      }
    };
    const isMic = (track: RemoteTrack, identity: string) => identity === homeowner.identity && track.kind === TrackKind.KIND_AUDIO;
    ctx.room.on(RoomEvent.TrackSubscribed, (track, _pub, p) => {
      if (isMic(track, p.identity)) void measure(track);
    });
    for (const pub of homeowner.trackPublications.values()) if (pub.track && isMic(pub.track, homeowner.identity)) void measure(pub.track);

    me.registerRpcMethod("start_turn", async () => {
      console.log(`[turn] started by ${homeowner.identity}`);
      Object.assign(turn, { open: true, seconds: 0, sumSq: 0, samples: 0 });
      session.interrupt();
      session.clearUserTurn();
      return "ok";
    });
    me.registerRpcMethod("end_turn", async () => {
      turn.open = false;
      const level = Math.sqrt(turn.sumSq / Math.max(1, turn.samples));
      console.log(`[turn] ended by ${homeowner.identity}: ${turn.seconds.toFixed(1)} s of audio, level ${level.toFixed(4)}`);
      session.commitUserTurn();
      return "ok";
    });
    me.registerRpcMethod("cancel_turn", async () => {
      session.clearUserTurn();
      return "ok";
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

    const limit = setTimeout(() => {
      session.generateReply({
        instructions: `This demo conversation has reached its ${MAX_SESSION_MINUTES}-minute limit. Say so in one friendly sentence and point them to their result on screen, where every answer so far is kept.`,
      });
      setTimeout(() => ctx.shutdown("session time limit"), GOODBYE_MS);
    }, MAX_SESSION_MINUTES * 60_000);
    ctx.addShutdownCallback(async () => clearTimeout(limit));
  },
});

cli.runApp(new ServerOptions({ agent: fileURLToPath(import.meta.url), agentName: process.env.LIVEKIT_AGENT_NAME || (dev ? DEV_AGENT_NAME : AGENT_NAME) }));
