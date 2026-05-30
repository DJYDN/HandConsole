import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useSettingsStore } from "../stores/settingsStore";
import { useT } from "../i18n/useT";
import "./Settings.css";

export default function Settings() {
  const t = useT();
  const {
    theme, language, fontSize, chartTimeWindow, bufferSize, autoReconnect,
    setTheme, setLanguage, setFontSize,
    setChartTimeWindow, setBufferSize, setAutoReconnect,
  } = useSettingsStore();

  const [message, setMessage] = useState("");
  const [appVersion, setAppVersion] = useState("");

  useEffect(() => {
    // Load version from Tauri backend
    invoke<string>("get_app_settings").then((json) => {
      try {
        const settings = JSON.parse(json);
        setAppVersion(settings.app_version || "");
      } catch { /* ignore */ }
    }).catch(() => { /* backend not available */ });
  }, []);

  const showToast = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(""), 2000);
  };

  const handleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    showToast(next === "dark" ? t("settings.theme_dark") : t("settings.theme_light"));
  };

  const handleLanguage = (val: string) => {
    const lang = val as "en" | "zh";
    setLanguage(lang);
    // Sync to Tauri backend
    invoke("set_app_settings", {
      settingsJson: JSON.stringify({ language: lang === "en" ? "en" : "zh-CN" }),
    }).catch(() => {});
  };

  return (
    <div className="page settings-page">
      <h2>{t("settings.title")}</h2>

      {/* ── Appearance ── */}
      <section className="settings-section">
        <h3>{t("settings.appearance")}</h3>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.theme")}</span>
            <span className="setting-desc">
              {theme === "dark" ? t("settings.dark") : t("settings.light")}
            </span>
          </div>
          <button className="btn" onClick={handleTheme}>
            {theme === "dark" ? t("settings.light") : t("settings.dark")}
          </button>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.language")}</span>
          </div>
          <select
            value={language}
            className="setting-select"
            onChange={(e) => handleLanguage(e.target.value)}
          >
            <option value="zh">中文</option>
            <option value="en">English</option>
          </select>
        </div>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.font_size")}</span>
          </div>
          <select
            value={fontSize}
            className="setting-select"
            onChange={(e) => setFontSize(e.target.value as "sm" | "md" | "lg")}
          >
            <option value="sm">{t("settings.font_small")}</option>
            <option value="md">{t("settings.font_medium")}</option>
            <option value="lg">{t("settings.font_large")}</option>
          </select>
        </div>
      </section>

      {/* ── Charts ── */}
      <section className="settings-section">
        <h3>{t("settings.charts")}</h3>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.time_window")}</span>
            <span className="setting-desc">{t("settings.time_window_desc")}</span>
          </div>
          <select
            value={chartTimeWindow}
            className="setting-select"
            onChange={(e) => setChartTimeWindow(Number(e.target.value))}
          >
            <option value="5">5 {t("settings.seconds")}</option>
            <option value="10">10 {t("settings.seconds")}</option>
            <option value="30">30 {t("settings.seconds")}</option>
            <option value="60">60 {t("settings.seconds")}</option>
          </select>
        </div>
      </section>

      {/* ── Data ── */}
      <section className="settings-section">
        <h3>{t("settings.data")}</h3>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.buffer_size")}</span>
            <span className="setting-desc">{t("settings.buffer_size_desc")}</span>
          </div>
          <select
            value={bufferSize}
            className="setting-select"
            onChange={(e) => setBufferSize(Number(e.target.value))}
          >
            <option value="100">100</option>
            <option value="500">500</option>
            <option value="1000">1,000</option>
            <option value="5000">5,000</option>
          </select>
        </div>
      </section>

      {/* ── Connection ── */}
      <section className="settings-section">
        <h3>{t("settings.connection")}</h3>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.auto_reconnect")}</span>
            <span className="setting-desc">{t("settings.auto_reconnect_desc")}</span>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              checked={autoReconnect}
              onChange={(e) => setAutoReconnect(e.target.checked)}
            />
            <span className="toggle-slider" />
          </label>
        </div>
      </section>

      {/* ── About ── */}
      <section className="settings-section">
        <h3>{t("settings.about")}</h3>

        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">HandConsole</span>
            <span className="setting-desc">
              {appVersion ? `v${appVersion}` : t("settings.loading")}
            </span>
          </div>
        </div>
        <div className="setting-row">
          <div className="setting-info">
            <span className="setting-label">{t("settings.tech_stack")}</span>
            <span className="setting-desc">
              LuckyGirl
            </span>
          </div>
        </div>
      </section>

      {message && <div className="toast">{message}</div>}
    </div>
  );
}
