import { createFileRoute } from "@tanstack/react-router";
import { WeatherDashboard } from "@/components/weather-dashboard";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <WeatherDashboard />;
}
