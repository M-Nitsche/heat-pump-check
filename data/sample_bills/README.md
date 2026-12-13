# Sample bills

Made-up German energy bills for trying the bill upload. Suppliers and customers are invented, every page has a "MUSTER" watermark and says that it is a test document. They are generated from the made-up homes in [example_homes.json](../example_homes.json):

```bash
python3 scripts/make-test-bills.py
```

| File | What the app should read |
|---|---|
| `bungalow_erdgas_jahresrechnung_2025` | Natural gas, 12,400 kWh over 365 days. Last year's number next to it must not be picked. |
| `lpg_fluessiggas_jahresrechnung_2025` | LPG through a gas meter, 11,900 kWh over 365 days. |
| `farmhouse_heizoel_jahresuebersicht_2025` | Heating oil, 6,100 litres, so 61,000 kWh over 365 days. |
| `farmhouse_heizoel_lieferung_ohne_zeitraum` | One oil delivery without a billing period. The app should not fill it in and ask for the yearly amount. |

The PNG files are the first page as an image, for trying the photo path. Reading a bill needs an AI key.
