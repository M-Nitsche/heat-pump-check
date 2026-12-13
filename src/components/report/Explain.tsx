import { EFFICIENT_FLOW_C, FULL_LOAD_HOURS, HOT_WATER_KWH_PER_PERSON, JAZ, KFW_358, KFW_458, PRICE_HP_ELECTRICITY_EUR_PER_KWH } from "../../engine/constants";
import type { Assessment, BuildingInput, Verdict } from "../../engine/types";
import { blockingChecks } from "../../engine/whatIf";
import { eur, Icon, kw, STATUS_ICON } from "../ui";

// Plain-language explanations, shown only on request. Every number comes from the engine's
// result for this home; nothing here calculates on its own.

const n = (v: number) => Math.round(v).toLocaleString("en");
const pct = (v: number) => `${Math.round(v * 100)} %`;
const ct = (eurPerKwh: number) => `${Math.round(eurPerKwh * 100)} ct`;

const RULES: [Verdict, string, string][] = [
  ["green", "Green: likely suitable", "Nothing we found has to be checked before a heat pump. A technician still visits to plan the details."],
  ["yellow", "Yellow: check first", "A heat pump most likely works, but something has to be checked on site first, or key facts are still missing."],
  ["red", "Red: not ready as is", "We found a real obstacle, for example radiators that need water hotter than 60 °C. Often fixable, but not as the house is today."],
];

export function VerdictExplainer({ a, input, hasWhatIf }: { a: Assessment; input: BuildingInput; hasWhatIf: boolean }) {
  const blocking = blockingChecks(input, a);
  const assumed = Object.keys(a.assumedInputs).length;
  return (
    <div className="explain">
      <h4>How we pick the colour</h4>
      <ul className="rules">
        {RULES.map(([v, title, text]) => (
          <li key={v} className={v === a.verdict ? "current" : ""}>
            <i className={`dot ${v}`} aria-hidden />
            <div>
              <b>{title}</b>
              {v === a.verdict && <span className="you">your home</span>}
              <div>{text}</div>
            </div>
          </li>
        ))}
      </ul>
      <p className="note">Missing information never makes a home red. It only lowers our confidence.</p>

      <h4>Why {a.verdict} for this home</h4>
      {blocking.length ? (
        <ul className="reasons">
          {blocking.map((c) => (
            <li key={c.id}>
              <span className={`ic s-${c.status}`} aria-hidden>
                <Icon name={STATUS_ICON[c.status]} />
              </span>
              <div>
                <b>{c.title}</b>
                <div>{c.detail}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nothing we found needs checking before a heat pump.</p>
      )}
      {hasWhatIf && a.verdict !== "green" && <p>Flip the switches under "What if…?" below to see what would change the colour.</p>}

      <h4>What "confidence: {a.confidence}" means</h4>
      <p>
        How sure we are about this answer, not how good your home is. It goes up when we have your bill, the basic facts about the
        building and details about the heating, and when our two ways of estimating the heat need agree.
        {assumed > 0 && ` For this home we had to assume or estimate ${assumed} value${assumed > 1 ? "s" : ""} (marked "assumed" or "estimated" in your answers).`}
      </p>
      <Glossary />
    </div>
  );
}

const WORDS: [string, string][] = [
  ["kW and kWh", "kW (kilowatt) is power: how much heat at one moment. kWh is energy over time: 1 kW for one hour is 1 kWh. Your bill counts kWh."],
  ["Heat load (heat pump size)", "The heat your home loses on the coldest day, in kW. The heat pump must be able to deliver that much."],
  ["W/m²", "Watts per square metre: how much heat each m² of your home loses on the coldest day. Lower means better insulated."],
  ["Flow temperature", `How hot the water going into your radiators is. Heat pumps work best up to about ${EFFICIENT_FLOW_C} °C.`],
  ["JAZ (efficiency)", "How many kWh of heat a heat pump makes from 1 kWh of electricity over a year. JAZ 3.5 means 1 kWh of electricity gives 3.5 kWh of heat."],
  ["KfW 458", "The federal grant programme for new heating in existing homes. You apply online before the work starts."],
  ["Single-pipe / two-pipe", "In a two-pipe system every radiator gets hot water directly. In a single-pipe system the water flows from radiator to radiator, so the last ones get cooler water."],
];

/** Collapsed by default, so it only takes space when someone wants it. */
function Glossary() {
  return (
    <details className="glossary">
      <summary>Words we use</summary>
      <dl>
        {WORDS.map(([term, text]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

export type Kpi = "size" | "costs" | "savings" | "invest";

export function KpiExplainer({ which, a, input }: { which: Kpi; a: Assessment; input: BuildingInput }) {
  return (
    <div className="explain">
      {which === "size" ? (
        <SizeText a={a} input={input} />
      ) : which === "costs" ? (
        <CostsText a={a} />
      ) : which === "savings" ? (
        <SavingsText a={a} />
      ) : (
        <InvestmentText a={a} input={input} />
      )}
      <Glossary />
    </div>
  );
}

function SizeText({ a, input }: { a: Assessment; input: BuildingInput }) {
  const { heatLoad: L } = a;
  const c = L.consumption;
  return (
    <>
      <h4>How big the heat pump must be</h4>
      <p>
        A heat pump is sized for the coldest day of the year: how much heat your home loses then. That is a power, measured in
        kilowatts (kW), a bit like a car's horsepower. It is not the energy you use over the year.
      </p>
      {L.best == null ? (
        <p>We can't estimate it yet. Add your yearly consumption from the bill, or the floor area and the year the house was built.</p>
      ) : (
        <>
          <p>We estimate it in two independent ways:</p>
          <ol className="steps-calc">
            {c && (
              <li>
                <b>From your bill.</b> You use {n(c.consumptionKwh)} kWh a year. An older boiler turns about {pct(c.usefulHeatFactor)} of
                that into heat: {n(c.consumptionKwh * c.usefulHeatFactor)} kWh. Minus about {n(c.hotWaterKwh)} kWh for hot water (roughly{" "}
                {n(HOT_WATER_KWH_PER_PERSON)} kWh per person) leaves {n(c.consumptionKwh * c.usefulHeatFactor - c.hotWaterKwh)} kWh for
                heating the rooms. A heating system runs the equivalent of about {n(FULL_LOAD_HOURS)} hours a year at full power, so:{" "}
                {n(c.consumptionKwh * c.usefulHeatFactor - c.hotWaterKwh)} ÷ {n(FULL_LOAD_HOURS)} h = <b>{kw(c.kw)}</b>.
                {c.reliability === "lowerBound" && ` This is only a minimum: ${c.reliabilityReason}.`}
              </li>
            )}
            {L.area && (
              <li>
                <b>From size and age.</b> A house like yours ({L.area.bandReason}) typically loses {L.area.wPerM2.low}–{L.area.wPerM2.high}{" "}
                watts per m² on the coldest day. {input.floor_area_m2 != null && `${n(input.floor_area_m2)} m² × that = `}
                <b>
                  {kw(L.area.kw.low)}–{kw(L.area.kw.high)}
                </b>
                .
              </li>
            )}
          </ol>
          <p>
            We go with <b>about {kw(L.best)}</b>, because {L.methodReason}. The range {kw(L.range!.low)}–{kw(L.range!.high)} covers both
            ways. A technician calculates the exact value room by room.
          </p>
        </>
      )}
    </>
  );
}

const JAZ_ROWS: [keyof typeof JAZ, string][] = [
  ["underfloor", "Underfloor heating (water ~35 °C)"],
  ["le55", `Radiators, water up to ${EFFICIENT_FLOW_C} °C`],
  ["55to60", `Radiators, water ${EFFICIENT_FLOW_C}–60 °C`],
];

function CostsText({ a }: { a: Assessment }) {
  const c = a.costs;
  if (!c) {
    return (
      <>
        <h4>Running costs</h4>
        <p>
          {a.flow.jaz == null
            ? "Your radiators seem to need water hotter than 60 °C. The hackathon challenge gave no efficiency value for that, so we don't guess the costs."
            : "We need your yearly consumption, or the floor area and year, to estimate running costs."}
        </p>
      </>
    );
  }
  return (
    <>
      <h4>How we calculate the running costs</h4>
      <p>
        <b>Heat you need.</b>{" "}
        {c.fuelFromBill
          ? `You buy ${n(c.fuelKwh)} kWh of fuel a year; about ${n(c.usefulHeatKwh)} kWh of it ends up as heat in your rooms and hot water.`
          : `Without a bill, we estimate the heat from the heat pump size: about ${n(c.usefulHeatKwh)} kWh a year for heating and hot water.`}{" "}
        A heat pump has to deliver the same.
      </p>
      <p>
        <b>Heat pump efficiency.</b> A heat pump makes several kWh of heat from 1 kWh of electricity. How many depends on how hot the
        water in your heating has to be: the cooler, the better.
      </p>
      <table className="jaz">
        <tbody>
          {JAZ_ROWS.map(([k, label]) => (
            <tr key={k} className={JAZ[k] === a.flow.jaz ? "current" : ""}>
              <td>{label}</td>
              <td>
                {JAZ[k].toFixed(1)} kWh heat per kWh{JAZ[k] === a.flow.jaz && <span className="you">your home</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        For your home: {a.flow.reason}. So: {n(c.usefulHeatKwh)} kWh ÷ {a.flow.jaz} = {n(c.heatPumpElectricityKwh)} kWh of electricity ×{" "}
        {ct(PRICE_HP_ELECTRICITY_EUR_PER_KWH)} = <b>{eur(c.heatPumpEur)} a year</b>.
      </p>
      {c.todayEur != null && c.fuelPriceEurPerKwh != null && (
        <p>
          <b>Today.</b> {n(c.fuelKwh)} kWh × {ct(c.fuelPriceEurPerKwh)} = <b>{eur(c.todayEur)} a year</b>.
        </p>
      )}
      <p className="note">The hackathon challenge fixed all prices so every result is comparable. Your real prices may differ.</p>
    </>
  );
}

function SavingsText({ a }: { a: Assessment }) {
  const c = a.costs;
  if (!c || c.todayEur == null) {
    return (
      <>
        <h4>What you could save</h4>
        <p>We can only compare with gas and heating oil, and we need running costs for both sides.</p>
      </>
    );
  }
  return (
    <>
      <h4>What you could save</h4>
      <p>
        Today's heating costs minus the heat pump's. With our estimate: {eur(c.todayEur)} − {eur(c.heatPumpEur)} ={" "}
        <b>{eur(c.todayEur - c.heatPumpEur)} a year</b>.
      </p>
      <p>
        How much exactly depends on the water temperature your heating needs. To be careful, the tile starts from the case where it needs
        warmer water (heat pump {eur(c.heatPumpRangeEur.high)}, you save {eur(c.todayEur - c.heatPumpRangeEur.high)}) and goes up to the
        case where cooler water is enough (heat pump {eur(c.heatPumpRangeEur.low)}, you save {eur(c.todayEur - c.heatPumpRangeEur.low)}).
      </p>
      <p className="note">This is about running costs only. Buying and installing the heat pump is under "Upfront cost".</p>
    </>
  );
}

const range = (r: { low: number; high: number }) => `${eur(r.low)}–${eur(r.high)}`;
const pctOf = (rate: number) => `${Math.round(rate * 100)} %`;
const APPLIES: Record<"yes" | "maybe" | "no", string> = { yes: "applies", maybe: "check", no: "doesn't apply" };

function InvestmentText({ a, input }: { a: Assessment; input: BuildingInput }) {
  const inv = a.investment;
  if (!inv) {
    return (
      <>
        <h4>What it would cost to install</h4>
        <p>We need the heat pump size first. Add your yearly consumption, or the floor area and the year the house was built.</p>
      </>
    );
  }
  const yearly = a.costs?.todayEur != null ? a.costs.todayEur - a.costs.heatPumpEur : null;
  return (
    <>
      <h4>What it would cost to install</h4>
      <p>
        German prices including VAT, per item as a range: the exact price depends on the installer and your house. Items not every home
        needs start at 0 €.
      </p>
      <div className="scroll-x">
        <table className="invest">
          <tbody>
            {inv.items.map((i) => (
              <tr key={i.id}>
                <td>
                  <b>{i.label}</b>
                  <div className="small muted">{i.note}</div>
                </td>
                <td className="num">{range(i.eur)}</td>
              </tr>
            ))}
            <tr className="total">
              <td>Total before subsidy</td>
              <td className="num">{range(inv.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="note">
        For comparison: 160 real offers for single-family homes in 2025/26 ranged from {eur(inv.market.low)} to {eur(inv.market.high)}, about{" "}
        {eur(inv.market.mean)} on average (Verbraucherzentrale Rheinland-Pfalz).
      </p>
      {!!inv.notIncluded.length && (
        <>
          <p className="flush">
            <b>Not included</b>
          </p>
          <ul className="plain">
            {inv.notIncluded.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </>
      )}

      <h4>Subsidy (KfW programme 458)</h4>
      <div className="scroll-x">
        <table className="invest">
          <tbody>
            {inv.subsidies.map((s) => (
              <tr key={s.id} className={s.rate === inv.netRate ? "current" : ""}>
                <td>
                  <b>
                    {s.label}: {pctOf(s.rate)} in total
                  </b>{" "}
                  <span className={`applies ${s.applies}`}>{APPLIES[s.applies]}</span>
                  <div className="small muted">{s.condition}</div>
                </td>
                <td className="num">{range(s.grantEur)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        We count the {pctOf(inv.netRate)} that clearly applies to your home: you would pay about <b>{range(inv.net)}</b> after the subsidy.
      </p>
      <p className="note">
        The grant covers at most {eur(KFW_458.eligibleCostCapEur)} of costs (until {KFW_458.capValidUntil}; the cap then falls every half
        year), and only while funds last. Apply to KfW before the work starts; your contract with the installer should depend on the grant.
        A lower base grant for heat pumps made outside the EU is planned for 2027.
      </p>
      <p>
        <b>Paying the rest.</b> If you live in the house and your taxable household income is up to {eur(KFW_358.incomeLimitEur)}, KfW lends
        you the rest at a reduced interest rate (loan 358, up to {eur(KFW_358.maxLoanPerUnitEur)} per home). You can apply once the grant is
        approved.
      </p>

      <h4>When it pays back</h4>
      {inv.paybackYears && yearly != null ? (
        <>
          <p>
            {range(inv.net)} ÷ {eur(yearly)} saved a year = about{" "}
            <b>
              {Math.round(inv.paybackYears.low)}–{Math.round(inv.paybackYears.high)} years
            </b>
            .
          </p>
          {inv.paybackYears.high > 20 && input.energy_carrier === "gas" && (
            <p className="note">
              It pays back slowly here, mainly because gas is cheap compared with electricity at these fixed prices.
            </p>
          )}
          <p className="note">
            This compares with keeping your current heating. If it needs replacing soon anyway, the real extra cost of the heat pump is
            smaller. Maintenance is not included.
          </p>
        </>
      ) : (
        <p>At these prices the heat pump would not be cheaper to run than your current heating, so it doesn't pay back through running costs.</p>
      )}
    </>
  );
}
