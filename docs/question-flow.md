# Question flow spec

The guided check as one question per screen, tapped rather than typed. It replaces the earlier three steps (bill → photos → five facts).

**Status:** the one-question-per-screen wizard is built (`src/components/flow/Questions.tsx`, `Illustrations.tsx`, `Uploads.tsx`), but it renders the shared question tree in `src/questions/tree.ts` rather than the screen list below. The tree is the source of truth: the chat bot walks the same questions, and `nextStep()`/`applyAnswer()` in `src/questions/flow.ts` decide the order, the skips, the contradiction reviews and the no-go stop for both. This document is kept as the reasoning behind the questions; where it differs from the tree, the tree wins. Differences worth knowing:

- No house-type question, and per-room heating is the tree's "No water system" delivery answer.
- Renovation is one question (no / some / fully), not a list of measures.
- Year and area are asked as picture bands in the wizard (open-ended area bands ask for the number); values picked from a band get the "picked from a range" source.
- The tree adds questions this spec didn't have: distance to neighbours, whether all rooms are heated, boiler age.
- Not built: the boiler and thermometer photo tasks (open question 5).

## Goals

- **Simple.** One question per screen, big tap targets, a picture wherever it helps people choose. About 12 screens; most take a single tap, so the "3 minutes" promise still holds.
- **Answers people are sure of.** Easy, certain questions come first and uncertain ones last. Anything a homeowner can't judge reliably (one-pipe vs. two-pipe, legal rules) is asked by photo or left to the technician instead.
- **Enough for the engine.** Every field the heat-load and flow-temperature logic uses is covered (see [Coverage](#coverage)).
- **Honest.** Every screen has **Don't know**. A missing answer never makes the result red. Today most missing fields are listed in the `missing` check in `assess.ts`, but not all of them lower `confidenceOf()`, and a missing renovation status isn't listed at all. Closing that gap is engine change 6 below.

## Screen anatomy

Every question screen has the same parts:

- A progress bar and a **Back** button. Answers stay when you go back.
- The question as the heading, in plain words.
- 2–6 option cards, each with an illustration and a one-line label.
- **Don't know**, always last and styled like the other options, not hidden.
- A **"Not sure? Take a photo"** button where a photo fallback exists. It uses the existing upload component; the AI result fills the answer, and the user confirms it before moving on.
- An optional **"Why we ask"** fold-out: one or two sentences.

Tapping an option moves to the next screen straight away; there's no Next button except on number inputs.

## The screens

### 1 · House type

**Question:** What kind of home do you live in?

| Option | Illustration |
|---|---|
| Detached house | free-standing house with garden all around |
| Semi-detached or end of terrace | two joined houses, one side free |
| Mid-terrace | row of houses, neighbours on both sides |
| Flat in a block | apartment building, one window highlighted |
| Don't know | — |

- **Engine field:** none yet → proposed new field `house_type`. Until then, *semi-detached* and *mid-terrace* write `"semi-detached"` / `"terraced"` into `building_notes`, which `signals.ts` already detects as `attachedHouse`.
- **Used for:** wording of the outdoor-unit screen (a mid-terrace house usually has fewer places for the unit and is closer to neighbours) and the flat branch.
- **Branch:** *Flat* → a short info screen: "In a block of flats, the heating decision is usually made by all the owners together. You can still continue to see what applies to your building." Continue or leave. (Open question 1.)

### 2 · Heating layout

**Question:** Is your home heated by one central heating system?

| Option | Illustration |
|---|---|
| Yes, one system for the whole house | one boiler, pipes going to every room |
| No, each room or floor has its own | stove / night-storage heater / gas heater per floor |
| A mix of both | central boiler plus a stove in the living room |
| Don't know | — |

- **Engine field:** none yet → proposed new field `heating_layout`.
- **Branch:**
  - *Each room or floor* → the engine can't assess this yet. Ask only 5–7, so the result can give an area-based heat-load range, and show a yellow result: "A heat pump needs a central heating system with pipes to every room. A technician can tell you what that would take." Don't ask for consumption here: spread over several fuels and meters, without the fuel, hot-water and household answers, the engine would read it as gas and show a wrong load and wrong costs.
  - *A mix* → continue as central. Screen 3 then asks which other heat source it is (see below); nothing is pre-ticked.

### 3 · Heating type

**Question:** What does your central heating run on?

| Option | Illustration | Maps to |
|---|---|---|
| Gas | wall-hung gas boiler | `energy_carrier: "gas"` |
| Oil | floor boiler with oil tank | `energy_carrier: "oil"` |
| District heating | transfer station with two pipes from the street | `energy_carrier: "district"` |
| Electric | electric boiler / heating rod | `energy_carrier: "electric"` |
| Wood or pellets | pellet boiler | `energy_carrier_detail: "wood"` (no carrier value yet) |
| Liquid gas (LPG) | tank in the garden | `energy_carrier: "gas"`, `energy_carrier_detail: "LPG"` |
| Already a heat pump | outdoor unit | ends the flow (see branch) |
| Don't know | — | `null` |

Below the options: **"Do you also heat with something else?"** with *No* · *Wood stove or fireplace* · *Electric heaters* · *Don't know*. It's shown open when screen 2 was *A mix*, folded otherwise.

- Only *Wood stove or fireplace* writes `"wood stove"` into `building_notes`, which `src/engine/signals.ts` detects as `otherHeatSource`. That marks consumption as a lower bound, so the engine relies more on the area estimate.
- *Electric heaters* also mean the bill understates heat demand, but the engine has no signal for it yet. Proposed: its own field `other_heat_source` covering both (open question 3).

- **Photo fallback:** the boiler and its nameplate → **new AI task `boiler`**: reads the fuel type and, if visible, year and output. Needs a prompt and a test set (open question 5).
- **Shortcut:** a link reading "Have your yearly bill at hand? Upload it now and we'll skip two questions." The `bill` task fills screen 3 and screen 11; both are then shown pre-filled for confirmation instead of asked.
- **Branch:**
  - *District heating* → no extra question. Some towns require homes to stay connected to the district-heating network, and homeowners rarely know whether theirs does. The engine adds an `info` check plus a technician item ("Check whether the municipality requires you to stay connected"). Never red.
  - *Already a heat pump* → a short end screen: "You already have one. A technician can check whether it's running efficiently." No result card.
  - *Wood, pellets* → continue; the engine needs a carrier value and prices for these first (open question 4).

### 4 · Hot water

**Question:** Does your heating also make your hot water?

| Option | Illustration |
|---|---|
| Yes | boiler with a hot-water tank next to it |
| No, separately (electric water heater, instant heater) | small heater above the sink |
| Don't know | — |

- **Engine field:** `hot_water_via_heating` (`true` / `false` / `null`).
- **Why it matters:** the engine subtracts hot water from your consumption to get the heating part.

### 5 · Year built

**Question:** When was your house built?

| Option | Illustration | Value sent |
|---|---|---|
| Before 1949 | old brick house, small windows | 1935 |
| 1949–1978 | post-war house, simple shape | 1965 |
| 1979–1994 | 80s house with brown windows | 1987 |
| 1995–2001 | 90s house | 1998 |
| 2002 or later | modern house, large windows | 2010 |
| Don't know | — | `null` |

- **Engine field:** `construction_year`.
- The bands line up with the engine's cut-offs (1979 and 2002 in `pickAreaBand`, `src/engine/heatLoad.ts`), so picking a band never changes the heat-load band compared with typing the exact year. The extra splits are only there so people recognise their house.
- The value sent is a representative year, so the report must not label it "you". `AssumedInputs` only covers empty fields the engine fills in, so this needs a new `FieldSource` value `"range"` in `src/lib/sources.ts` with the badge "picked from a range" (engine change 7). Optionally there's a "Type the exact year" link.

### 6 · Living area

**Question:** How big is the heated living space?

| Option | Value sent |
|---|---|
| Under 100 m² | opens the number input |
| 100–150 m² | 125 |
| 150–200 m² | 175 |
| 200–250 m² | 225 |
| Over 250 m² | opens the number input |
| Don't know | `null` |

- **Engine field:** `floor_area_m2`.
- **Illustration:** one house outline that grows with each band; no picture per option needed.
- The two open-ended bands have no midpoint that's close enough: a 60 m² or a 400 m² home would be off by far more than 20 %. They open a number input instead ("Roughly how many m²?"); leaving it empty means `null`.
- The closed bands send their midpoint. That can overstate the area by up to 25 % (125 m² for a 100 m² home) or understate it by up to 17 % (125 for 150), so the value gets the "picked from a range" source like the year. A "Type the exact number" link is always there. (Open question 2: should a band widen the area-based range?)
- **Why we ask:** "Without a bill, size and age are how we estimate how much heat your home needs."

### 7 · Renovation

**Question:** What has been renovated since the house was built? *(select all that apply)*

| Option | Illustration |
|---|---|
| Windows replaced | double/triple-glazed window |
| Roof or attic insulated | roof with insulation layer |
| Outer walls insulated | wall with insulation boards |
| Basement ceiling insulated | basement ceiling with insulation |
| Nothing so far | the house as it was built |
| Don't know | — |

- **Engine field:** `renovation_status`. Mapping (our assumption; add to `constants.ts` and to `assumptions` if built):
  - *Nothing* → `"unrenovated"`
  - windows + roof + walls all ticked → `"fully"`
  - anything else ticked → `"partially"`
  - *Don't know* → `null`
- Multi-select needs a **Next** button.
- Skip for houses built 2002 or later (the engine already uses the modern band).

### 8 · Heat distribution

**Question:** How do your rooms get their heat?

| Option | Illustration |
|---|---|
| Radiators | living room with a panel radiator under the window |
| Underfloor heating | same room, no radiator, faint heating loops under the floor |
| Both | living room with underfloor heating, bathroom with a towel radiator |
| Don't know | — |

- **Engine field:** `heat_distribution` (`"radiators"` / `"underfloor"` / `"mixed"`).
- **Branch:** *Underfloor* → skip 9 and 10 (the engine already assumes a low flow temperature for underfloor heating).

### 9 · Radiators

**Question:** What do your radiators look like? **Photo first:** the main button is "Take a photo of a radiator with its pipes", with tap options below it.

| Option | Illustration | Maps to |
|---|---|---|
| Flat panels, fairly new | modern panel radiator | `radiator_info: "modern panel radiators"` |
| Old ribbed cast-iron | cast-iron radiator with columns | `radiator_info: "cast-iron radiators"` |
| Don't know | — | — |

Then a second, short question on the same screen: **"How many radiators are there in total?"** as a number stepper (count them room by room), plus *Don't know*. No bands here: a band midpoint as the total could mark an incomplete set of photos as complete (3 photographed radiators against "1–5" sent as 3).

- **Engine fields:** `radiators` (type, size and count from the photos), `pipe_system`, `radiator_info`.
- **Photo fallback:** the existing `radiator` task, which reads the type (10–33), size and pipes. The answer must not contradict the installer labels in the labelled test photos (rule 6).
- **Photos only change the flow estimate when they cover every radiator.** `radiatorInventory()` in `flow.ts` compares the photographed count with a total read from `radiator_info` (`"<n> radiators"`). Without the total, or with fewer photographed than the total, the engine falls back to W/m². So:
  - the counted total is written into `radiator_info` as `"<n> radiators"`;
  - the user photographs one radiator **per type** and says how many of that type there are (`RadiatorObservation.count`);
  - with *Don't know* for the total, the photos still set `pipe_system` but don't decide the flow class.
- **Don't ask one-pipe vs. two-pipe as a tap question.** Hardly anyone knows, and a wrong guess is worse than `"unknown"`. Only the photo sets `pipe_system`.

### 10 · Flow temperature (optional)

**Question:** Do you know how hot the water going to your radiators is on a cold day?

| Option | Value sent |
|---|---|
| Up to 45 °C | 45 |
| 45–55 °C | 55 |
| 55–60 °C | 60 |
| Over 60 °C | 65 |
| Don't know | `null` (default; most people pick this) |

- **Engine field:** `flow_temperature_c`.
- **Illustration:** the thermometer on the pipe leaving the boiler ("Vorlauf"), with the reading circled.
- **Hint:** "Read it on a cold winter day; in summer it says nothing. The number set on the boiler is not the same thing."
- **Photo fallback:** the thermometer **on the supply pipe** → **new AI task `flow_temp`** (open question 5).
  - A boiler display isn't accepted: it may show a set value, the hot-water temperature or a summer reading, and a wrong reading over 60 °C would turn the result red.
  - The task returns `unknown` unless the photo clearly shows a supply-pipe thermometer and its reading (rule 6). The user also confirms "this was taken on a cold day"; without that, the field stays `null`.
- Any value entered counts as measured (`flow.ts` gives it high confidence), and over 60 °C is an `obstacle` (red). So the options must only be offered with the cold-day hint visible.

### 11 · Yearly consumption

**Question:** How much gas, oil or heat did your heating use in total last year? Hint: "The total from your yearly bill, including hot water. Don't subtract anything." Skipped if the bill was uploaded on screen 3.

- **Why "total":** the engine expects the whole amount and subtracts hot water itself (screens 4 and 12). A heating-only number would have hot water subtracted twice and understate the heat load.
- **Main button:** "Upload your yearly bill" → existing `bill` task.
- **Or type it:** number input with a unit picker that depends on the answer to screen 3:
  - natural gas: kWh or m³
  - oil: litres
  - district heating or electric: kWh
  - LPG, wood or pellets: **kWh only**. Their units (litres or kg of LPG, kg of pellets, m³ of wood) need conversion factors the challenge doesn't give; until we add sourced ones (open question 4), people with these fuels type kWh or upload the bill. The picker must branch on `energy_carrier_detail`, not on `energy_carrier`, because LPG is stored as `"gas"`.
- **Engine field:** `annual_consumption_kwh`. Conversion happens in code, not in the user's head. The factors (≈ 10 kWh per m³ of natural gas, ≈ 10 kWh per litre of oil) are new constants (ours) and must appear in `assumptions`.
- **Don't know** is fine: the engine falls back to the area estimate from screens 5–7.

### 12 · People

**Question:** How many people live in your home?

| Options | 1 · 2 · 3 · 4 · 5 or more · Don't know |
|---|---|

- **Engine field:** `persons_in_household` (5+ → 5). Don't know → `DEFAULT_PERSONS` (2), shown as "assumed".
- Skip if screen 4 was "No" (only used for the hot-water share).

### 13 · Space for the outdoor unit

**Question:** Is there a spot for the outdoor unit?

**Illustration:** a unit about 1 m × 1 m × 0.5 m next to a house, with a person for scale, and a dashed circle of a few metres around it.

The explanation, kept short and general:

- The unit stands on the ground or hangs on a wall bracket.
- Air must flow freely in front of it.
- It makes a low hum. Keep it a few metres from your neighbours' bedroom windows.
- Exact distance and noise limits depend on local rules; a technician checks them.

Wording for mid-terrace houses (screen 1) adds: "Front garden or a flat roof also count."

| Option |
|---|
| Yes, there's room |
| Maybe, but it would be tight or close to the neighbours |
| No space at all |
| Don't know |

- **Engine field:** none yet → proposed `outdoor_space`. Until then: the item already on the technician checklist (`assess.ts`), and "No space at all" becomes a `warning`, never an `obstacle` (other placements may exist).
- **Photo fallback:** the existing `outdoor` task, as advice only. It returns candidate spots, risks and technician notes, not a yes/no, so it can't fill this answer. The screen shows what it found, and the user still picks one of the options.

### Dropped: space inside

We don't ask about space indoors. With an existing gas or oil boiler there is almost always room (an oil tank room frees up even more), and homeowners can't judge the size of a buffer tank or indoor unit. Today the technician checklist only mentions storage space when the heating makes hot water, so this needs a permanent item "Space for the indoor unit and buffer tank" in `ALWAYS_TECHNICIAN` (engine change 8).

## Flow overview

```
1 House type ──flat──▶ info screen ──▶ continue
2 Heating layout ──each room──▶ 5 ▶ 6 ▶ 7 ▶ result (yellow)
3 Heating type ──heat pump──▶ end screen
     │ (bill uploaded here → 11 skipped, 3 pre-filled)
4 Hot water
5 Year built
6 Living area
7 Renovation (skipped if built 2002+)
8 Distribution ──underfloor──▶ 11
9 Radiators (photo first)
10 Flow temperature (optional)
11 Consumption (skipped if bill uploaded)
12 People (skipped if hot water is separate)
13 Outdoor space
   ▶ result
```

## Coverage

Every `BuildingInput` field the engine reads, and where it comes from:

| Field | Screen | Fallback if unknown |
|---|---|---|
| `construction_year` | 5 | no area estimate → relies on consumption |
| `floor_area_m2` | 6 | no area estimate; W/m² can't be computed |
| `renovation_status` | 7 | treated as "no renovation documented"; not listed as missing yet (change 6) |
| `energy_carrier` (+ `_detail`) | 3 or bill | no fuel costs |
| `hot_water_via_heating` | 4 | assumed yes |
| `persons_in_household` | 12 | `DEFAULT_PERSONS` |
| `heat_distribution` | 8 | flow class unknown → yellow |
| `radiators`, `radiator_info` | 9 (photos per type + total count) | estimated from W/m² |
| `pipe_system` | 9 (photo only) | `"unknown"` + technician check |
| `flow_temperature_c` | 10 | estimated from distribution and W/m² |
| `annual_consumption_kwh` | 11 or bill | area estimate only |
| `building_notes` | 3 (stove checkbox) | — |
| `rooms`, `location` | not asked | not needed for the verdict |

With screens 5–7 answered, every user gets a heat-load range even without a bill. With a bill as well, the engine can cross-check the two estimates (`CONTRADICTION_RATIO`).

## What has to change outside the UI

These are needed before the related screens can affect the result. Each one is an engine change, so it needs constants with sources, `assumptions` entries and tests in `assess.test.ts`.

1. **New fields** `house_type`, `heating_layout`, `outdoor_space`, and possibly `other_heat_source` in `BuildingInput` (`src/engine/types.ts`). There's no Zod schema for `BuildingInput`; add validation in `assess.ts` (next to the existing range checks) only if needed.
2. **Checks:** per-room heating → yellow with an explanation; district heating → `info` + technician item; no outdoor space → `warning`. Every `warning` and `obstacle` needs a homeowner `action` (`assess.test.ts` checks this), for example:
   - per-room heating: "Ask a heating installer what it would take to add a central heating system with pipes to every room."
   - no outdoor space: "Look for other spots: a side wall, the front garden or a flat roof, and ask your neighbours early if it's close to their windows."
3. **Unit conversion** for m³ of gas and litres of oil (screen 11), as constants.
4. **Renovation mapping** from the multi-select (screen 7), as an assumption shown in the UI.
5. **New AI tasks** `boiler` and `flow_temp`, each with a small labelled test set like the radiator photos. Each one touches:
   - `src/shared/aiSchemas.ts`: a result schema, a new member of the `AnalyzeRequest` union and an entry in `AnalyzeResultMap` (otherwise the Function rejects the request);
   - `functions/api/analyze.ts`: the prompt and the task handler;
   - `src/lib/api.ts` and the screen that applies the result.
6. **Missing answers:** add renovation status to the `missing` check, but only when it can change the area band (built before 2002, or year unknown); screen 7 is skipped for newer houses, so they must not be told it's missing. Also decide which missing fields should lower `confidenceOf()` (today only heat load, distribution, flow and pipe system count).
7. **Range source:** a `FieldSource` `"range"` for year and area picked from a band. `FieldSource` is used in exhaustive `Record`s, so every one needs the new key: `SOURCE_LABEL` in `src/lib/sources.ts`, `TITLE` in `src/components/SourceBadge.tsx`, and `SOURCE_SUMMARY` (plus its loop over sources) in `src/components/report/Summary.tsx`.
8. **Technician item** for indoor-unit and buffer-tank space in `ALWAYS_TECHNICIAN`.

## Open questions

1. **Flats:** do we support them properly, or show the info screen and stop?
2. **Bands as input:** should a year or area band widen the area-based range, or is the band midpoint good enough? (Year bands don't change the result; the closed area bands do, by up to +25 % / −17 %.)
3. **Other heat sources:** keep using `building_notes` for wood stoves, or add a real field that also covers electric heaters?
4. **Wood, pellets, LPG:** the challenge rules of thumb give no prices or useful-heat factors for these. Do we add our own (marked "ours") or show no costs?
5. **New photo tasks:** are boiler and thermometer photos worth the extra AI calls and test sets, or do we launch with only bill, radiator and outdoor?
6. **Radiator photos per type:** asking for one photo and a count per type is more work for the user. Is it worth it, given that without it the photos only set the pipe system?
