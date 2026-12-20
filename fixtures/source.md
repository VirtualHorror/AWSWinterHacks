# Dec 15, 2025 Yamuna Expressway Four-Area Weather Fixture

- **Fixture ID:** `dec15-2025-yamuna-corridor`
- **Raw Bytes File:** `fixtures/dec15-2025.raw.json` (10,439 bytes)
- **Metadata & Digest:** `fixtures/dec15-2025.meta.json`
- **SHA-256 (verbatim raw response bytes):** `4a6839db7b28b4943f095438f252dfe2c89848a423b76398c56644a8206cd8ce`
- **Provider:** [Open-Meteo Historical Forecast API](https://open-meteo.com/en/docs/historical-forecast-api)
- **License:** [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- **Attribution:** Weather data by Open-Meteo (CC BY 4.0); area samples and screening rules by KohraGuard.

## Exact Reproducible Query

```text
https://historical-forecast-api.open-meteo.com/v1/forecast?latitude=28.47,28.12,27.50,27.18&longitude=77.51,77.56,77.67,78.01&start_date=2025-12-14&end_date=2025-12-15&hourly=visibility,temperature_2m,dew_point_2m,wind_speed_10m,relative_humidity_2m&wind_speed_unit=ms&timezone=GMT
```

## Provenance & Limitations

1. These values are archived gridded weather-model estimates for four reference points along the Greater Noida → Jewar → Mathura → Agra corridor. They are **not** roadside optical visibility sensor readings.
2. At `2025-12-14T23:00` GMT (`04:30 IST` on Monday, 15 December 2025):
   - Greater Noida (`28.50615, 77.50853`, offset 4.02 km): `6,400 m`, `10.4°C / 10.2°C`, `1.49 m/s`, `99% RH`
   - Jewar (`28.154655, 77.579185`, offset 4.29 km): `8,400 m`, `10.1°C / 9.4°C`, `1.77 m/s`, `96% RH`
   - Mathura (`27.521967, 77.70437`, offset 4.18 km): `80 m`, `10.0°C / 9.9°C`, `1.38 m/s`, `100% RH`
   - Agra (`27.170473, 77.973274`, offset 3.78 km): `100 m`, `10.4°C / 10.4°C`, `1.27 m/s`, `100% RH`
   - Arithmetic mean across the 4 points: `3,745 m`; corridor minimum: `80 m` (Mathura).
3. Later archive rows (`09:30 IST` north clears to `10,080 m / 8,400 m` while south remains `120 m / 100 m`; `11:30` & `12:30 IST` recovery pair) are revealed separately as **Archive hindsight**, never leaked into the 05:15 IST dispatch decision.
4. `npm run verify` recomputes the SHA-256 of `fixtures/dec15-2025.raw.json` against `fixtures/dec15-2025.meta.json` and fails immediately on any drift.
