# Heat Pump Ready?

A web app that tells homeowners whether their house is likely to suit a heat pump. You answer a few questions and get a traffic light result with the reasons, an estimated size, costs and a next step.

<p align="center">
  <img src="docs/images/intro.jpg" alt="Start page asking whether a heat pump would work in your home, with a picture of an outdoor unit" width="720">
</p>

We built it as a team of three at the WATT THE HACK hackathon on 23 and 24 October 2026, for a challenge set by the company nuuEnergy. The prototype is our own work, and nuuEnergy does not run or endorse it.

## What you can do with it

**Answer one question at a time.** Seven questions lead to a first result. More questions about radiators, hot water and neighbours make it more precise, now or later.

**Upload a bill or a photo.** The app can read the yearly consumption from an energy bill, recognise a radiator and look at the spot for the outdoor unit. It shows what it read so you can correct it.

**Talk it through.** A chat and voice assistant asks the same questions and fills in the same answers.

**Understand the result.** Every number opens its calculation. Switches show what would change, for example if a technician confirms a two-pipe system.

**Send a brief to an installer.** One page with the answers, the estimate and what to check on site, with a QR code and a print view.

<p align="center">
  <img src="docs/images/report.png" alt="Result for a made-up house from 1992: check first, 15.2 kW heat pump, running costs, savings, upfront cost and a next step" width="720">
</p>

## How it works

**Rules decide, AI only reads.** A deterministic engine in plain TypeScript sets the colour, the size and the costs. AI models read bills and photos and hold the conversation. Start with [`assess.ts`](src/engine/assess.ts).

**Two estimates of the heat load.** One comes from the yearly consumption, the other from floor area and building age. When they disagree, the engine says so, explains why and picks the more plausible one. See [`heatLoad.ts`](src/engine/heatLoad.ts).

**One question tree for everything.** The questions are data in [`tree.ts`](src/questions/tree.ts). [`flow.ts`](src/questions/flow.ts) walks them, skips what does not apply and asks again when answers contradict each other. The guided check and the assistant both use it.

**The assistant works on the page.** The voice agent runs on LiveKit, and each of its tool calls goes to the browser, which holds the answers and the engine. The agent is told never to state a number of its own. See [`agent.ts`](voice-agent/agent.ts) and [`tools.ts`](src/chat/tools.ts).

**Nothing stored.** The installer brief travels in the part of the link that browsers do not send to a server, see [`encode.ts`](src/brief/encode.ts). Photos lose their metadata before they leave the device, see [`image.ts`](src/lib/image.ts).

**A cap on AI costs.** [`analyze.ts`](functions/api/analyze.ts) is a Cloudflare Pages Function that keeps the key on the server, checks the model's answer against a schema and counts calls per day and visitor.

## Where the numbers come from

The numbers the engine uses are in [`constants.ts`](src/engine/constants.ts), with notes on their source. The rules of thumb for heat load, full-load hours, efficiency and energy prices were given by the challenge. Upfront costs are based on offers evaluated by Verbraucherzentrale Rheinland-Pfalz, ADAC and consumer guides, and the subsidy follows the KfW rules as of October 2026. Values marked "ours" are our own assumptions.

The homes in [`example_homes.json`](data/example_homes.json) and the bills in [`sample_bills`](data/sample_bills) are made up.

## Running it

You need Node 20.19 or newer.

```bash
npm ci
npm test
npm run dev
```

The guided check, the examples, the result and the installer brief work without any key.

Reading bills and photos needs an OpenAI or Anthropic key. Copy `.dev.vars.example` to `.dev.vars`, fill in a key, and run `npm run build && npm run dev:api` next to `npm run dev`. The assistant also needs an OpenAI key and `livekit-server`, then `npm run voice:install` and `npm run voice`.

If you deploy it, put `/api/voice` behind a login first, because every minute of conversation costs money.

## Who did what

- [@coalr](https://github.com/coalr) set up the prototype with the rules engine and the AI proxy, and built the one-question-per-screen check, the installer brief and the photo screens.
- [@momenator](https://github.com/momenator) built the layered result page with its explanations, the what-if switches and the upfront costs with subsidies.
- [@M-Nitsche](https://github.com/M-Nitsche) built the question tree, the chat and voice assistant with its mascot, the address map and the sample bills, and restyled the app.

We worked with Claude Code, which is named as co-author in most commits.

## Status

A hackathon prototype from those two days. The result is a first estimate and does not replace a visit by an installer.

This copy leaves out the challenge text, the building data and photos from nuuEnergy, their logo, and our internal notes. They are also gone from the older commits, so those do not build on their own.

<sub>Screenshots show made-up homes. The picture of the heat pump is generated. Maps use [Leaflet](https://leafletjs.com) and © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, address search uses [Photon](https://photon.komoot.io) by komoot.</sub>
