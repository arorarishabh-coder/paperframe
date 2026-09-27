import type { WeatherIcon } from "./types";

/** WMO weather interpretation codes, as returned by Open-Meteo. */
export function describeWeather(code: number, isDay = true): { label: string; icon: WeatherIcon } {
  if (code === 0) return { label: isDay ? "Clear" : "Clear night", icon: isDay ? "clear" : "clear-night" };
  if (code === 1) return { label: "Mostly clear", icon: isDay ? "clear" : "clear-night" };
  if (code === 2) return { label: "Partly cloudy", icon: "partly" };
  if (code === 3) return { label: "Overcast", icon: "cloudy" };
  if (code === 45 || code === 48) return { label: "Fog", icon: "fog" };
  if (code >= 51 && code <= 57) return { label: "Drizzle", icon: "drizzle" };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: code === 65 || code === 82 ? "Heavy rain" : "Rain", icon: "rain" };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return { label: "Snow", icon: "snow" };
  if (code >= 95) return { label: "Thunderstorms", icon: "storm" };
  return { label: "Cloudy", icon: "cloudy" };
}

/** Short AQI category that fits the frame's details row (QA-65: never a worse or truncated category). */
export function aqiShort(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Sensitive";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "V. unhealthy";
  return "Hazardous";
}

/** UV index with its WHO category, e.g. "6 High". */
export function uvLabel(uv: number): string {
  const v = Math.round(uv);
  const cat = v <= 2 ? "Low" : v <= 5 ? "Moderate" : v <= 7 ? "High" : v <= 10 ? "Very high" : "Extreme";
  return `${v} ${cat}`;
}

/** US AQI category names (EPA). */
export function aqiLabel(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for some";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very unhealthy";
  return "Hazardous";
}
