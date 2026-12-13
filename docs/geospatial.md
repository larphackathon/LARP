# Geospatial system (Prompt 05)

The `/geographic` page is a map workspace built on MapLibre GL JS. Every layer comes from one registry,
`app/src/config/map-layers.ts`, and every layer says what it shows, its data kind, its source, licence,
resolution, coverage, time and limitations. The browser never calls a tile or data provider: raster tiles go
through `/api/tiles/...`, and everything else through `/api/map/*`.

## Map library

MapLibre GL JS 6.22 (decision 003, confirmed in 020). It draws vector, raster and GeoJSON layers with WebGL,
needs no key, and is the library named in `CLAUDE.md`. Leaflet was considered because it is smaller, but it
draws many GeoJSON points and raster layers with DOM and canvas only and would need plugins for vector styles.

- Basemap: [OpenFreeMap](https://openfreemap.org) `positron` (light) and `dark` styles, keyless, attribution
  "OpenFreeMap, © OpenMapTiles, data from OpenStreetMap". If the style fails to load within 10 seconds the map
  switches to a plain background with Natural Earth boundaries and says that the basemap is unavailable.
- The MapLibre worker is copied to `public/vendor/` by `scripts/copy-maplibre-worker.mjs` (runs before `dev`
  and `build`), because Next.js bundling breaks the worker's relative URL.

## Layers

| Group | Layer | Source | Kind | Resolution | Time |
| --- | --- | --- | --- | --- | --- |
| Atmosphere | Temperature, humidity, wind, forecast precipitation (sample grid) | Open-Meteo forecast | forecast | 216 points, 15° | Current and today |
| Atmosphere | PM2.5 (sample grid) | Open-Meteo air quality (CAMS) | forecast | 216 points, 15° (CAMS ~45 km) | Mean of the last 24 hours |
| Atmosphere | Aerosol optical depth | NASA GIBS (MODIS combined) | observed | 10 km retrieval, level 6 tiles | Daily |
| Atmosphere | Precipitation rate | NASA GIBS (IMERG) | observed | ~10 km | Daily |
| Atmosphere | True colour satellite | NASA GIBS (VIIRS NOAA-20) | observed | 250 m at zoom 9 | Daily, from 2018-01-05 |
| Climate | CO₂ per person, renewables share, carbon intensity of electricity | Our World in Data | historical | Country | Annual |
| Climate | 2 m air temperature | NASA GIBS (MERRA-2) | modelled | ~50 km | Monthly |
| Land | Tree cover loss 2001–2025 | Hansen/UMD Global Forest Change v1.13 | observed | 30 m (tiles to zoom 12) | Static |
| Land | Vegetation index (NDVI) | NASA GIBS (VIIRS NOAA-20, 8-day) | observed | ~500 m (level 8) | 8-day, from 2025-09-22 |
| Land | Land cover (IGBP) | NASA GIBS (MODIS) | observed | 500 m | Annual 2001–2024 |
| Land | Land surface temperature, day | NASA GIBS (MODIS Aqua) | observed | 1 km | Daily |
| Water | Surface water occurrence and change 1984–2021 | EC JRC / Google Global Surface Water | observed | 30 m | Static |
| Water | Root-zone soil moisture | NASA GIBS (SMAP L4) | modelled | 9 km | Daily |
| Water | Flood (3-day) | NASA GIBS (MODIS) | observed | 250 m | Daily |
| Risk | Active fires | NASA FIRMS | placeholder | n/a | Needs a free MAP_KEY |
| Risk | Deforestation alerts | Global Forest Watch | placeholder | n/a | Needs an API key |
| Risk | Sentinel imagery | Copernicus Data Space | placeholder | n/a | Needs an account |

Placeholder layers show the reason they are unavailable and never draw anything. GIBS thermal-anomaly layers
are vector tiles that returned 404 when checked on 13 Dec 2026, so they are not offered.

Legends: GIBS legends are proxied from `https://gibs.earthdata.nasa.gov/legends/` (scripts stripped); our own
layers draw ramps or classes from the registry. Colour is never the only carrier: every click gives a text
readout with value, unit, kind and time.

## Licences and attribution

| Source | Licence | Attribution shown |
| --- | --- | --- |
| NASA GIBS | NASA open data, no restrictions, credit requested | "NASA EOSDIS GIBS" plus the product |
| Hansen Global Forest Change | CC BY 4.0 | Hansen/UMD/Google/USGS/NASA |
| JRC Global Surface Water | Free with attribution (Copernicus data policy) | EC JRC / Google, Pekel et al. 2016 |
| Open-Meteo, CAMS | CC BY 4.0 | Open-Meteo.com; Copernicus Atmosphere Monitoring Service |
| Our World in Data | CC BY 4.0 | OWID and the upstream dataset |
| Natural Earth | Public domain | Natural Earth |
| OpenFreeMap | OpenMapTiles and ODbL (OSM) | OpenFreeMap, © OpenMapTiles, © OpenStreetMap contributors |

## Tile proxy

`GET /api/tiles/{layer}/{z}/{x}/{y}?date=YYYY-MM-DD` (annual and monthly layers read the year or month from the date; static layers need none).

- Only layers in the registry are served; the upstream URL is built from the registry template, never from the
  request. `z` must be within the layer's native zoom, `x`/`y` in range, and the date within the product's
  period, or the route answers 400.
- Each source is a `TileSource` adapter (`app/src/adapters/tiles`): 8 s timeout, one retry, circuit breaker,
  token bucket. Upstream 404/204 becomes a transparent PNG (empty tiles are normal for loss and water layers).
- Today's tiles cache for 15 minutes, because GIBS fills the day in as passes arrive; past days and static layers cache for a day.
- Rate limit: bursts of 300, refilled at 10 per second per client.

## Analysis

- **Sample grid** (`services/geo/grid.ts`): one multi-location Open-Meteo request per product for 216 points.
  Every value is a `forecast` ProvenanceRecord with valid time and retrieval time. PM2.5 is the mean of the last
  24 hourly values and needs at least 18 of them.
- **Region context** (`services/geo/region.ts`, `/api/map/region`): country found by point-in-polygon on
  Natural Earth 1:110m; latest OWID values; area-weighted grid mean inside the country (cosine of latitude,
  at least two points), otherwise the nearest point within 1,200 km labelled as such; hotspots within the
  country or 1,500 km. Output is validated by a Zod schema (`schemaVersion` 1.0) so the AI assistant can use it.
- **Hotspot screening** (`services/geo/hotspots.ts`, `/api/map/hotspots`): fixed rules on grid values, with
  neighbouring flagged points (≤ 1.25 grid steps) merged into one area.
  - Heat: daily maximum ≥ 40 °C ([IMD heat wave definition](https://mausam.imd.gov.in/pdfs/heatcolduser/Definition.pdf)).
  - Heavy rain: ≥ 64.5 mm/day ([IMD glossary](https://imdpune.gov.in:443/Reports/glossary.pdf)).
  - PM2.5: 24 h mean ≥ 37.5 µg/m³, WHO 2021 interim target 3, with the level named
    ([WHO AQG 2021](https://www.who.int/publications/i/item/9789240034228)).
  - Fires, deforestation, temperature anomaly and water change are listed as not available, with the reason.
  A flag is a screening signal, not a warning. Each hotspot lists location, points, measurement, period,
  source, kind, resolution, freshness, limitations and the rule.

## Limitations

- A 15° sample grid is an overview. It cannot resolve small countries, coasts or mountains.
- Natural Earth 1:110m boundaries are simplified; small islands are missing and some borders are disputed.
  Boundaries are shown for orientation and imply no position on any dispute.
- Satellite layers have gaps (clouds, orbit swaths, night). A gap is missing data, not a zero.
- JRC occurrence shows oceans and large lakes as always water; read it over land.
- Hansen loss includes all stand-replacement disturbance (fire, harvest, storms), not only deforestation.

## Not yet built

FIRMS fires, GFW alerts and Sentinel imagery need keys or accounts. Station layers (OpenAQ, NOAA) need keys.
A finer grid needs a batch job and a cache, not page requests.
