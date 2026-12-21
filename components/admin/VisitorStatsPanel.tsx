"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminFetch,
  extractDetailedError,
  safeParseApiResponse,
} from "@/lib/admin-client-api";
import type { VisitorStatsResponse } from "@/lib/visitor-stats";

export default function VisitorStatsPanel() {
  const [stats, setStats] = useState<VisitorStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const res = await adminFetch("/api/admin/visitor-stats");
      const parsed = await safeParseApiResponse<VisitorStatsResponse>(
        res,
        "Failed to load visitor statistics."
      );

      if (!parsed.ok || !parsed.data) {
        setError(parsed.errorMessage || "Failed to load visitor statistics.");
        return;
      }

      setStats(parsed.data);
    } catch (err: unknown) {
      setError(
        extractDetailedError(err, "Network error loading visitor statistics.")
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const maxTrendValue =
    stats?.trend.reduce(
      (max, row) => Math.max(max, row.total_visits, row.unique_visitors),
      1
    ) || 1;

  return (
    <section
      id="admin-visitor-stats"
      className="panel"
      style={{ marginBottom: 24 }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <span
            style={{
              display: "inline-block",
              background: "#eff6ff",
              color: "#1d4ed8",
              border: "1px solid #bfdbfe",
              fontSize: 11,
              fontWeight: 800,
              padding: "2px 8px",
              borderRadius: 4,
              letterSpacing: "0.4px",
              marginBottom: 6,
            }}
          >
            ADMIN-ONLY ANALYTICS
          </span>
          <h2 style={{ margin: 0, fontSize: 22 }}>Website Visitor Statistics</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#64748b" }}>
            Privacy-friendly aggregate visitor metrics (UTC calendar days).
            Protected by Supabase RLS — hidden from public visitors.
          </p>
        </div>

        <button
          type="button"
          className="button secondary"
          style={{ fontSize: 12, padding: "6px 12px" }}
          onClick={() => void loadStats()}
          disabled={loading}
        >
          {loading ? "Refreshing…" : "↻ Refresh Stats"}
        </button>
      </div>

      {error && (
        <div
          style={{
            padding: "12px 14px",
            background: "#fef2f2",
            border: "1px solid #fecaca",
            borderRadius: 8,
            color: "#b91c1c",
            fontSize: 13,
            marginBottom: 14,
          }}
        >
          {error}
        </div>
      )}

      {loading && !stats ? (
        <p className="muted" style={{ fontSize: 13 }}>
          Loading visitor statistics…
        </p>
      ) : stats ? (
        <>
          <div className="admin-stats-grid">
            <div className="admin-stat-card">
              <span className="admin-stat-label">Total Visitors</span>
              <strong className="admin-stat-value">
                {stats.summary.totalUniqueVisitors.toLocaleString("en-IN")}
              </strong>
              <span className="admin-stat-sub">
                {stats.summary.totalSessionVisits.toLocaleString("en-IN")} session
                visits recorded
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">
                Today&apos;s Visitors ({stats.todayDate})
              </span>
              <strong className="admin-stat-value">
                {stats.summary.todayUniqueVisitors.toLocaleString("en-IN")}
              </strong>
              <span className="admin-stat-sub">
                {stats.summary.todaySessionVisits.toLocaleString("en-IN")} session
                visits today
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">
                Yesterday&apos;s Visitors ({stats.yesterdayDate})
              </span>
              <strong className="admin-stat-value">
                {stats.summary.yesterdayUniqueVisitors.toLocaleString("en-IN")}
              </strong>
              <span className="admin-stat-sub">
                {stats.summary.yesterdaySessionVisits.toLocaleString("en-IN")}{" "}
                session visits
              </span>
            </div>

            <div className="admin-stat-card">
              <span className="admin-stat-label">This Month&apos;s Visitors</span>
              <strong className="admin-stat-value">
                {stats.summary.monthUniqueVisitors.toLocaleString("en-IN")}
              </strong>
              <span className="admin-stat-sub">
                {stats.summary.monthSessionVisits.toLocaleString("en-IN")} session
                visits this month
              </span>
            </div>
          </div>

          {/* 14-Day Trend Bar Chart */}
          <div
            style={{
              marginTop: 20,
              padding: "16px",
              borderRadius: 12,
              background: "#f8fafc",
              border: "1px solid #e2e8f0",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 14,
              }}
            >
              <strong style={{ fontSize: 13, color: "#0f172a" }}>
                Last 14 Days Trend (UTC)
              </strong>
              <div
                style={{
                  display: "flex",
                  gap: 14,
                  fontSize: 11,
                  color: "#475569",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: "#2563eb",
                      display: "inline-block",
                    }}
                  />
                  Est. Daily Unique Visitors
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 2,
                      background: "#93c5fd",
                      display: "inline-block",
                    }}
                  />
                  Session Visits
                </span>
              </div>
            </div>

            <div className="admin-trend-chart">
              {stats.trend.map((day) => {
                const uniquePct = Math.round(
                  (day.unique_visitors / maxTrendValue) * 100
                );
                const visitsPct = Math.round(
                  (day.total_visits / maxTrendValue) * 100
                );
                const shortLabel = day.visit_date.slice(5); // MM-DD

                return (
                  <div
                    key={day.visit_date}
                    className="admin-trend-col"
                    title={`${day.visit_date} — Est. Unique: ${day.unique_visitors}, Session Visits: ${day.total_visits}`}
                  >
                    <span className="admin-trend-count">
                      {day.unique_visitors}
                    </span>
                    <div className="admin-trend-bars">
                      <div
                        className="admin-trend-bar admin-trend-bar--visits"
                        style={{
                          height: `${Math.max(day.total_visits > 0 ? 6 : 2, visitsPct)}%`,
                        }}
                      />
                      <div
                        className="admin-trend-bar admin-trend-bar--unique"
                        style={{
                          height: `${Math.max(day.unique_visitors > 0 ? 6 : 2, uniquePct)}%`,
                        }}
                      />
                    </div>
                    <span className="admin-trend-date">{shortLabel}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <p style={{ margin: "12px 0 0", fontSize: 11, color: "#64748b", lineHeight: 1.6 }}>
            <strong>How counting works:</strong> Page refreshes do not inflate
            counts. <em>Estimated Daily Unique Visitors</em> deduplicates
            visits once per anonymous browser token per UTC day, while{" "}
            <em>Session Visits</em> counts distinct active browsing sessions
            (HttpOnly session cookie + sessionStorage). No IP addresses,
            precise locations, or personal identifiers are stored.
          </p>
        </>
      ) : null}
    </section>
  );
}
