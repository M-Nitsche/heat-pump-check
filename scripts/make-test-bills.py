#!/usr/bin/env python3
"""Generate fake annual energy bills that match the example homes.

Reads data/example_homes.json, so every bill's consumption, fuel and place come from the
made-up example homes: reading a bill in the app must give the building's annual_consumption_kwh exactly.
Suppliers, customers and numbers like meter IDs are made up, every page carries a faint
"MUSTER" watermark and a test-document footer.

Writes to data/sample_bills/: one PDF per example home, a PNG "scan" of its first page (for
the photo path), and one oil delivery invoice without a billing period (an edge case: the
app must not treat a single delivery as a year).

Needs Google Chrome (HTML → PDF) and poppler's pdftoppm (PDF → PNG). Usage:
    python3 scripts/make-test-bills.py
"""

import json
import os
import subprocess
import tempfile
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "sample_bills"
CHROME = os.environ.get("CHROME", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")

PERIOD = (date(2025, 1, 1), date(2025, 12, 31))
BILL_DATE = date(2026, 1, 21)
VAT = 0.19
KWH_PER_LITRE_OIL = 10  # same factor as in src/engine/constants.ts

# Gas meter conversion: kWh = m³ × Zustandszahl × Brennwert. The values are made up but plausible:
# propane runs at higher pressure and holds more energy per m³.
NATURAL_GAS = {"zustandszahl": 0.9135, "brennwert": 11.271}
PROPANE = {"zustandszahl": 0.9402, "brennwert": 28.100}


def de(x: float, decimals: int = 0) -> str:
    """German number format: 12.345 / 1.234,56."""
    s = f"{x:,.{decimals}f}"
    return s.replace(",", "#").replace(".", ",").replace("#", ".")


def eur(x: float) -> str:
    return f"{de(x, 2)} €"


def d(x: date) -> str:
    return x.strftime("%d.%m.%Y")


def region(location: str) -> tuple[str, str]:
    """('34xxx', 'Kassel') from 'Kassel (34xxx)'."""
    city, plz = location.rstrip(")").split(" (")
    return plz, city


def meter_diff(kwh: int, gas: dict) -> float:
    """Meter difference in m³ (3 decimals) that rounds to exactly `kwh`."""
    factor = gas["zustandszahl"] * gas["brennwert"]
    m3 = round(kwh / factor, 3)
    while round(m3 * factor) != kwh:
        m3 = round(m3 + (0.001 if round(m3 * factor) < kwh else -0.001), 3)
    return m3


CSS = """
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; font: 10pt/1.4 "Helvetica Neue", Arial, sans-serif; color: #1d1d1b; }
.page { width: 210mm; height: 297mm; padding: 16mm 18mm 14mm 22mm; position: relative; overflow: hidden; page-break-after: always; }
.page:last-child { page-break-after: auto; }
.page::before { content: "MUSTER"; position: absolute; top: 42%; left: 8%; font-size: 120pt; font-weight: 800;
  color: rgba(0, 0, 0, 0.045); transform: rotate(-28deg); letter-spacing: 8pt; pointer-events: none; }
.head { display: flex; justify-content: space-between; align-items: flex-start; }
.logo { display: flex; align-items: center; gap: 8pt; font-weight: 800; font-size: 15pt; letter-spacing: -0.3pt; }
.logo i { width: 24pt; height: 24pt; border-radius: 5pt; display: inline-block; }
.sender { font-size: 7pt; color: #555; border-bottom: 0.5pt solid #999; display: inline-block; margin: 14mm 0 2mm; }
.addr { font-size: 10.5pt; line-height: 1.45; height: 30mm; }
.info { font-size: 8.5pt; line-height: 1.5; text-align: right; color: #333; }
.info b { color: #111; }
h1 { font-size: 15pt; margin: 6mm 0 1mm; }
h2 { font-size: 11.5pt; margin: 7mm 0 2mm; }
.sub { color: #444; margin: 0 0 4mm; }
table { width: 100%; border-collapse: collapse; margin: 2mm 0; }
th, td { padding: 4pt 5pt; text-align: left; vertical-align: top; }
th { font-size: 8.5pt; color: #444; font-weight: 600; border-bottom: 0.8pt solid #333; }
td { border-bottom: 0.4pt solid #ccc; }
td.n, th.n { text-align: right; white-space: nowrap; }
tr.sum td { border-top: 1pt solid #333; border-bottom: none; font-weight: 700; }
tr.total td { font-size: 12pt; font-weight: 800; border-bottom: 1.2pt double #333; }
table.meter th, table.meter td { font-size: 8.5pt; padding: 4pt 3pt; }
.box { border: 0.8pt solid #bbb; border-radius: 4pt; padding: 3mm 4mm; margin: 4mm 0; background: #fafafa; }
.small { font-size: 8pt; color: #555; }
.foot { position: absolute; left: 22mm; right: 18mm; bottom: 10mm; font-size: 7pt; color: #777; border-top: 0.4pt solid #bbb; padding-top: 2mm; }
.foot b { color: #b00020; }
"""


def page(supplier: dict, body: str, n: int, of: int) -> str:
    return f"""<section class="page">
  <div class="head">
    <div class="logo"><i style="background:{supplier['color']}"></i>{supplier['name']}</div>
    <div class="small">Seite {n} von {of}</div>
  </div>
  {body}
  <div class="foot">{supplier['legal']}<br>
    <b>TESTDOKUMENT:</b> fiktiver Versorger, fiktive Kundendaten, keine echte Rechnung. Erstellt zum Testen des Prototyps
    „Heat Pump Ready?“ (WATT THE HACK 2026).</div>
</section>"""


def letterhead(supplier: dict, customer: dict, info: list[tuple[str, str]]) -> str:
    rows = "<br>".join(f"{k}: <b>{v}</b>" for k, v in info)
    return f"""<div class="head">
    <div>
      <div class="sender">{supplier['name']} / {supplier['address']}</div>
      <div class="addr">{customer['name']}<br>{customer['street']}<br>{customer['plz']} {customer['city']}</div>
    </div>
    <div class="info">{supplier['contact']}<br><br>{rows}</div>
  </div>"""


def html(title: str, pages: list[str]) -> str:
    return f'<!doctype html><html lang="de"><head><meta charset="utf-8"><title>{title}</title><style>{CSS}</style></head><body>{"".join(pages)}</body></html>'


def gas_bill(b: dict, lpg: bool) -> tuple[str, str]:
    kwh = int(b["annual_consumption_kwh"])
    plz, city = region(b["location"])
    start, end = PERIOD
    days = (end - start).days + 1
    gas = PROPANE if lpg else NATURAL_GAS
    m3 = meter_diff(kwh, gas)
    old = 4812.375 if lpg else 18642.115
    prev_kwh = round(kwh * 1.04)  # last year's bill, 366 days (2024)
    ap = 0.1020 if lpg else 0.0945  # Arbeitspreis netto €/kWh
    gp = 8.50 if lpg else 12.90  # Grundpreis netto €/Monat
    abschlag = 108 if lpg else 155
    fuel = "Flüssiggas (Propan)" if lpg else "Erdgas"
    product = "Muster Flüssiggas Komfort (mit Gaszähler)" if lpg else "Muster Erdgas Klassik"
    supplier = (
        {"name": "Muster Flüssiggas GmbH", "color": "#e05a1c", "address": "Tankweg 3, 85000 Musterhausen",
         "contact": "Kundenservice 0800 000 00 01 (kostenfrei)<br>service@muster-fluessiggas.example",
         "legal": "Muster Flüssiggas GmbH / Tankweg 3 / 85000 Musterhausen / Amtsgericht Musterstadt HRB 00000"}
        if lpg else
        {"name": "Musterwerke Energie GmbH", "color": "#1f6f9c", "address": "Am Gaswerk 1, 80000 Musterstadt",
         "contact": "Kundenservice 0800 000 00 02 (kostenfrei)<br>kundenservice@musterwerke.example",
         "legal": "Musterwerke Energie GmbH / Am Gaswerk 1 / 80000 Musterstadt / Amtsgericht Musterstadt HRB 11111"}
    )
    customer = {"name": "Herr Max Mustermann" if lpg else "Frau Erika Musterfrau",
                "street": "Lindenweg 7" if lpg else "Birkenstraße 21", "plz": plz, "city": city}

    energy = kwh * ap
    base = gp * 12
    net = round(energy + base, 2)
    vat = round(net * VAT, 2)
    gross = round(net + vat, 2)
    paid = abschlag * 12
    due = round(gross - paid, 2)
    new_abschlag = round(gross / 12)

    p1 = letterhead(supplier, customer, [("Kundennummer", "40 1234 5678" if lpg else "21 9876 5432"),
                                         ("Rechnungsnummer", "R-2026-004711" if lpg else "R-2026-008150"),
                                         ("Rechnungsdatum", d(BILL_DATE))]) + f"""
  <h1>Ihre Jahresrechnung 2025 für {fuel}</h1>
  <p class="sub">Verbrauchsstelle: {customer['street']}, {plz} {city} / Tarif: {product}</p>
  <p>Guten Tag,<br>für den Abrechnungszeitraum vom <b>{d(start)} bis {d(end)}</b> ({days} Tage) berechnen wir Ihnen:</p>
  <table>
    <tr><th></th><th class="n">Verbrauch letzte Rechnung<br>(366 Tage)</th><th class="n">Verbrauch aktuelle Rechnung<br>({days} Tage)</th><th class="n">Bruttobetrag</th></tr>
    <tr><td>{fuel}</td><td class="n">{de(prev_kwh)} kWh</td><td class="n"><b>{de(kwh)} kWh</b></td><td class="n">{eur(gross)}</td></tr>
    <tr class="sum"><td colspan="3">Gesamtbetrag</td><td class="n">{eur(gross)}</td></tr>
    <tr><td colspan="3">Von Ihnen bereits bezahlt (12 Abschläge à {eur(abschlag)})</td><td class="n">– {eur(paid)}</td></tr>
    <tr class="total"><td colspan="3">{"Nachzahlung" if due >= 0 else "Guthaben"}</td><td class="n">{eur(abs(due))}</td></tr>
  </table>
  <p>Wir buchen den Betrag am 06.02.2026 per SEPA-Lastschrift von Ihrem Konto ab.
  Ihr neuer monatlicher Abschlag ab März 2026: <b>{eur(new_abschlag)}</b>.</p>
  <div class="box small">Die Berechnung im Einzelnen, Ihre Zählerstände und den Vergleich mit dem Vorjahr finden Sie auf Seite 2.
  Bei Fragen erreichen Sie uns kostenfrei unter der oben genannten Nummer.</div>"""

    per_day = kwh / days
    p2 = f"""
  <h1>Rechnungsdetails {fuel} 2025</h1>
  <h2>Zählerstände und Verbrauch {d(start)} bis {d(end)}</h2>
  <table class="meter">
    <tr><th>Zählernummer</th><th class="n">Stand alt</th><th class="n">Stand neu</th><th class="n">Menge</th>
        <th class="n">Zustandszahl</th><th class="n">Brennwert</th><th class="n">Verbrauch</th></tr>
    <tr><td>{"7FLG-0042-118" if lpg else "1ESY-1160-2234"}</td>
        <td class="n">{de(old, 3)} m³</td><td class="n">{de(old + m3, 3)} m³</td><td class="n">{de(m3, 3)} m³</td>
        <td class="n">{de(gas['zustandszahl'], 4)}</td><td class="n">{de(gas['brennwert'], 3)} kWh/m³</td><td class="n"><b>{de(kwh)} kWh</b></td></tr>
  </table>
  <p class="small">Umrechnung: Menge (m³) × Zustandszahl × Brennwert = Verbrauch (kWh), gerundet auf volle kWh.</p>
  <h2>Preise und Beträge</h2>
  <table>
    <tr><th>Position</th><th class="n">Menge</th><th class="n">Preis netto</th><th class="n">Betrag netto</th></tr>
    <tr><td>Arbeitspreis {fuel}</td><td class="n">{de(kwh)} kWh</td><td class="n">{de(ap * 100, 2)} ct/kWh</td><td class="n">{eur(energy)}</td></tr>
    <tr><td>Grundpreis{" (Zählermiete und Service)" if lpg else ""}</td><td class="n">12 Monate</td><td class="n">{eur(gp)}/Monat</td><td class="n">{eur(base)}</td></tr>
    <tr class="sum"><td colspan="3">Summe netto</td><td class="n">{eur(net)}</td></tr>
    <tr><td colspan="3">Umsatzsteuer 19 %</td><td class="n">{eur(vat)}</td></tr>
    <tr class="total"><td colspan="3">Rechnungsbetrag brutto</td><td class="n">{eur(gross)}</td></tr>
  </table>
  <p class="small">Im Arbeitspreis enthalten: Energiesteuer, CO₂-Kosten nach BEHG (55 €/t in 2025){", Netzentgelte und Konzessionsabgabe" if not lpg else ""}.</p>
  <h2>Ihr Verbrauch im Vergleich</h2>
  <table>
    <tr><th>Zeitraum</th><th class="n">Tage</th><th class="n">Verbrauch</th><th class="n">pro Tag</th></tr>
    <tr><td>01.01.2024–31.12.2024</td><td class="n">366</td><td class="n">{de(prev_kwh)} kWh</td><td class="n">{de(prev_kwh / 366, 1)} kWh</td></tr>
    <tr><td>{d(start)}–{d(end)}</td><td class="n">{days}</td><td class="n">{de(kwh)} kWh</td><td class="n">{de(per_day, 1)} kWh</td></tr>
  </table>
  <h2>Ihre Abschläge 2026</h2>
  <p>Ab 01.03.2026 monatlich {eur(new_abschlag)}, jeweils zum 1. des Monats.</p>"""

    name = f"{b['building_id']}_{'fluessiggas' if lpg else 'erdgas'}_jahresrechnung_2025"
    return name, html(f"Jahresrechnung {fuel} 2025", [page(supplier, p1, 1, 2), page(supplier, p2, 2, 2)])


OIL_SUPPLIER = {"name": "Muster Brennstoffe Nord KG", "color": "#2e7d32", "address": "Hafenstraße 9, 20000 Musterhafen",
                "contact": "Bestellung und Service 0800 000 00 03<br>info@muster-brennstoffe.example",
                "legal": "Muster Brennstoffe Nord KG / Hafenstraße 9 / 20000 Musterhafen / Amtsgericht Musterhafen HRA 22222"}


def oil_overview(b: dict) -> tuple[str, str]:
    litres = round(b["annual_consumption_kwh"] / KWH_PER_LITRE_OIL)
    plz, city = region(b["location"])
    start, end = PERIOD
    days = (end - start).days + 1
    level = 2350
    third = litres // 3
    deliveries = [(date(2025, 2, 10), third, 0.97), (date(2025, 7, 9), third, 0.94), (date(2025, 11, 6), litres - 2 * third, 1.05)]
    cost = round(sum(l * p for _, l, p in deliveries), 2)
    customer = {"name": "Herr Jonas Beispiel", "street": "Eichenallee 4", "plz": plz, "city": city}
    rows = "".join(
        f'<tr><td>{d(when)}</td><td>Heizöl EL schwefelarm</td><td class="n">{de(l)} l</td><td class="n">{de(p, 2)} €/l</td><td class="n">{eur(l * p)}</td></tr>'
        for when, l, p in deliveries
    )
    body = letterhead(OIL_SUPPLIER, customer, [("Kundennummer", "HH-55 0815"), ("Belegnummer", "JU-2025-0815"), ("Datum", d(BILL_DATE))]) + f"""
  <h1>Ihre Heizöl-Jahresübersicht 2025</h1>
  <p class="sub">Tankservice mit Füllstandsmessung / Lieferadresse: {customer['street']}, {plz} {city} / Tank: 6.000 l (Batterietank, Keller)</p>
  <p>Guten Tag,<br>hier ist Ihre Übersicht für den Zeitraum vom <b>{d(start)} bis {d(end)}</b> ({days} Tage).</p>
  <h2>Lieferungen im Zeitraum</h2>
  <table>
    <tr><th>Lieferdatum</th><th>Produkt</th><th class="n">Menge</th><th class="n">Preis brutto</th><th class="n">Betrag brutto</th></tr>
    {rows}
    <tr class="sum"><td colspan="2">Summe Lieferungen</td><td class="n">{de(litres)} l</td><td></td><td class="n">{eur(cost)}</td></tr>
  </table>
  <h2>Ihr Verbrauch laut Füllstandsmessung</h2>
  <table>
    <tr><td>Füllstand am {d(start)}</td><td class="n">{de(level)} l</td></tr>
    <tr><td>+ Lieferungen</td><td class="n">{de(litres)} l</td></tr>
    <tr><td>– Füllstand am {d(end)}</td><td class="n">{de(level)} l</td></tr>
    <tr class="total"><td>Verbrauch {d(start)}–{d(end)}</td><td class="n">{de(litres)} l ≙ {de(litres * KWH_PER_LITRE_OIL)} kWh</td></tr>
  </table>
  <p class="small">Umrechnung: 1 Liter Heizöl EL ≈ 10 kWh. Vorjahr (2024): {de(round(litres * 1.04))} l. Alle Preise inkl. 19 % USt., Energiesteuer und CO₂-Kosten nach BEHG.
  Die Lieferungen wurden jeweils bei Lieferung in Rechnung gestellt und sind bezahlt; diese Übersicht ist keine Zahlungsaufforderung.</p>
  <div class="box small">Tipp: Mit der automatischen Füllstandsmessung bestellen wir rechtzeitig nach, bevor Ihr Tank unter 1.000 l fällt.</div>"""
    return f"{b['building_id']}_heizoel_jahresuebersicht_2025", html("Heizöl-Jahresübersicht 2025", [page(OIL_SUPPLIER, body, 1, 1)])


def oil_delivery(b: dict) -> tuple[str, str]:
    """A single delivery invoice: no billing period, so it must not be read as a year."""
    litres = round(b["annual_consumption_kwh"] / KWH_PER_LITRE_OIL) // 2
    plz, city = region(b["location"])
    price = 0.98
    gross = round(litres * price, 2)
    net = round(gross / (1 + VAT), 2)
    customer = {"name": "Herr Jonas Beispiel", "street": "Eichenallee 4", "plz": plz, "city": city}
    body = letterhead(OIL_SUPPLIER, customer, [("Kundennummer", "HH-55 0815"), ("Rechnungsnummer", "RE-2025-1106"), ("Rechnungsdatum", "06.11.2025")]) + f"""
  <h1>Rechnung Heizöllieferung</h1>
  <p class="sub">Lieferadresse: {customer['street']}, {plz} {city} / Lieferdatum: 06.11.2025 / Lieferschein LS-778812</p>
  <table>
    <tr><th>Position</th><th class="n">Menge</th><th class="n">Preis brutto</th><th class="n">Betrag brutto</th></tr>
    <tr><td>Heizöl EL schwefelarm, Lieferung per Tankwagen</td><td class="n">{de(litres)} l</td><td class="n">{de(price, 2)} €/l</td><td class="n">{eur(gross)}</td></tr>
    <tr><td>Anfahrt</td><td class="n">1</td><td class="n">{eur(0)}</td><td class="n">{eur(0)}</td></tr>
    <tr class="sum"><td colspan="3">Rechnungsbetrag brutto</td><td class="n">{eur(gross)}</td></tr>
    <tr><td colspan="3">darin enthalten: Nettobetrag {eur(net)}, Umsatzsteuer 19 %</td><td class="n">{eur(gross - net)}</td></tr>
  </table>
  <p>Zahlbar innerhalb von 14 Tagen ohne Abzug. Vielen Dank für Ihren Auftrag.</p>
  <p class="small">Preis inkl. Energiesteuer und CO₂-Kosten nach BEHG.</p>"""
    return f"{b['building_id']}_heizoel_lieferung_ohne_zeitraum", html("Rechnung Heizöllieferung", [page(OIL_SUPPLIER, body, 1, 1)])


def render(name: str, doc: str, png: bool) -> None:
    pdf = OUT / f"{name}.pdf"
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "bill.html"
        src.write_text(doc, encoding="utf-8")
        subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--no-pdf-header-footer", f"--print-to-pdf={pdf}", src.as_uri()],
                       check=True, capture_output=True)
    if png:
        subprocess.run(["pdftoppm", "-png", "-r", "110", "-f", "1", "-l", "1", "-singlefile", str(pdf), str(OUT / name)], check=True)
    print(f"wrote {pdf.relative_to(ROOT)}{' (+ .png)' if png else ''}")


def main() -> None:
    OUT.mkdir(exist_ok=True)
    homes = {b["building_id"]: b for b in json.loads((ROOT / "data" / "example_homes.json").read_text())}
    # One home per fuel is enough: natural gas, LPG and oil.
    for b in (homes["bungalow"], homes["lpg"], homes["farmhouse"]):
        carrier, detail = b["energy_carrier"], (b.get("energy_carrier_detail") or "").lower()
        if carrier == "gas":
            render(*gas_bill(b, lpg="lpg" in detail or "flüssiggas" in detail), png=True)
        elif carrier == "oil":
            render(*oil_overview(b), png=True)
            render(*oil_delivery(b), png=False)


if __name__ == "__main__":
    main()
