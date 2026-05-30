import { useSettingsStore } from "../stores/settingsStore";
import { translations } from "./translations";

export function useT(): (key: string) => string {
  const language = useSettingsStore((s) => s.language);
  const dict = translations[language] ?? translations.en;
  return (key: string) => dict[key] ?? key;
}

export function tStatic(key: string, language: "en" | "zh"): string {
  const dict = translations[language] ?? translations.en;
  return dict[key] ?? key;
}
