// Open-Meteo: free, no key, no account.
const { SourceError } = require('../exec');

async function getJson(url) {
  let res;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  } catch {
    throw new SourceError('offline', 'Can’t reach the weather service. Check your connection.');
  }
  if (!res.ok) throw new SourceError('failed', 'The weather service isn’t answering. Commander will try again shortly.');
  return res.json();
}

async function findPlace(name) {
  const q = new URLSearchParams({ name, count: '5', format: 'json' });
  const data = await getJson(`https://geocoding-api.open-meteo.com/v1/search?${q}`);
  return (data.results || []).map((r) => ({
    name: r.name,
    region: [r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

const minutes = (iso) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));

function shape(data) {
  return {
    now: Math.round(data.current.temperature_2m),
    code: data.current.weather_code,
    high: Math.round(data.daily.temperature_2m_max[0]),
    low: Math.round(data.daily.temperature_2m_min[0]),
    sunrise: minutes(data.daily.sunrise[0]),
    sunset: minutes(data.daily.sunset[0]),
    hours: data.hourly.time.map((t, i) => ({
      hour: i,
      temp: Math.round(data.hourly.temperature_2m[i]),
      rain: data.hourly.precipitation_probability[i] ?? 0,
      code: data.hourly.weather_code[i],
    })),
  };
}

async function getWeather({ place, units }) {
  if (!place) return null;
  const q = new URLSearchParams({
    latitude: place.lat,
    longitude: place.lon,
    current: 'temperature_2m,weather_code',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min,sunrise,sunset',
    temperature_unit: units,
    timezone: 'auto',
    forecast_days: '1',
  });
  return shape(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`));
}

module.exports = { getWeather, findPlace, shape };
