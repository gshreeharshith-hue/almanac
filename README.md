# Almanac

Weather and air quality for any place — current conditions, a 24-hour chart (temperature, rain, wind), a 7-day outlook and a 5-day air-quality forecast.

- Installable PWA, works offline with the last saved forecast
- Location search and "use my location"
- Light / dark / auto theme, °C / °F
- Plain HTML, CSS and JavaScript — no build step, no API key

Data from [Open-Meteo](https://open-meteo.com/) (forecast and CAMS air quality).

## Run locally

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173.

## Updating

After changing files, bump `VERSION` in `sw.js` so installed copies pick up the new version.
