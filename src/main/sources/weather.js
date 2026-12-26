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

// Times come back in the place's own clock, so the date and hour are read from the text.
function shape(data) {
  const { hourly, daily } = data;
  const all = hourly.time.map((t, i) => ({
    date: t.slice(0, 10),
    hour: Number(t.slice(11, 13)),
    temp: Math.round(hourly.temperature_2m[i]),
    rain: hourly.precipitation_probability[i] ?? 0,
    code: hourly.weather_code[i],
  }));
  // The chance of rain for each hour of a day.
  const chance = (date) => all.reduce((out, x) => { if (x.date === date) out[x.hour] = x.rain; return out; }, Array(24).fill(0));
  return {
    now: Math.round(data.current.temperature_2m),
    code: data.current.weather_code,
    high: Math.round(data.daily.temperature_2m_max[0]),
    low: Math.round(data.daily.temperature_2m_min[0]),
    sunrise: minutes(data.daily.sunrise[0]),
    sunset: minutes(data.daily.sunset[0]),
    hours: all.filter((x) => x.date === all[0].date).map(({ date, ...x }) => x),
    // Day by day, today first.
    week: (daily.time || []).map((date, i) => ({
      date, high: Math.round(daily.temperature_2m_max[i]), low: Math.round(daily.temperature_2m_min[i]), code: daily.weather_code?.[i] ?? 0, chance: chance(date),
    })).filter((_, i) => daily.temperature_2m_max[i] != null),
  };
}

async function getWeather({ place, units }) {
  if (!place) return null;
  const q = new URLSearchParams({
    latitude: place.lat,
    longitude: place.lon,
    current: 'temperature_2m,weather_code',
    hourly: 'temperature_2m,precipitation_probability,weather_code',
    daily: 'temperature_2m_max,temperature_2m_min,sunrise,sunset,weather_code',
    temperature_unit: units,
    timezone: 'auto',
    forecast_days: '7',
  });
  return shape(await getJson(`https://api.open-meteo.com/v1/forecast?${q}`));
}

module.exports = { getWeather, findPlace, shape };
