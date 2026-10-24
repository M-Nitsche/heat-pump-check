// Agent names for LiveKit's explicit dispatch, shared by the token Function and voice-agent/.
// A room only gets the agent its token names, so a laptop running `npm run voice` never
// answers someone on the deployed site, and the other way round.

/** The agent hosted on LiveKit Cloud (`lk agent deploy`). */
export const AGENT_NAME = "heat-pump-check";
/** The agent `npm run voice` starts on a laptop. */
export const DEV_AGENT_NAME = "heat-pump-check-dev";
/** ours: a cap per conversation, so a forgotten tab can't keep the realtime model running. */
export const MAX_SESSION_MINUTES = 10;
