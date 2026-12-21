export interface DailyVisitRow {
  visit_date: string;
  total_visits: number;
  unique_visitors: number;
}

export interface VisitorStatsResponse {
  timezone: string;
  todayDate: string;
  yesterdayDate: string;
  summary: {
    totalUniqueVisitors: number;
    totalSessionVisits: number;
    todayUniqueVisitors: number;
    todaySessionVisits: number;
    yesterdayUniqueVisitors: number;
    yesterdaySessionVisits: number;
    monthUniqueVisitors: number;
    monthSessionVisits: number;
  };
  trend: DailyVisitRow[];
}

function getUtcDateString(offsetDays = 0): string {
  const now = new Date();
  now.setUTCDate(now.getUTCDate() + offsetDays);
  return now.toISOString().slice(0, 10);
}

/**
 * Aggregates raw `public.website_visit_stats` rows into UTC summary metrics
 * and a chronological 14-day trend series.
 */
export function buildVisitorStatsResponse(
  rows: DailyVisitRow[]
): VisitorStatsResponse {
  const todayUtc = getUtcDateString(0);
  const yesterdayUtc = getUtcDateString(-1);
  const currentMonthPrefix = todayUtc.slice(0, 7);

  const byDate = new Map<string, DailyVisitRow>();
  let allTimeUnique = 0;
  let allTimeSessionVisits = 0;
  let monthUnique = 0;
  let monthSessionVisits = 0;

  for (const row of rows) {
    const unique = Number(row.unique_visitors) || 0;
    const visits = Number(row.total_visits) || 0;
    allTimeUnique += unique;
    allTimeSessionVisits += visits;

    if (row.visit_date.startsWith(currentMonthPrefix)) {
      monthUnique += unique;
      monthSessionVisits += visits;
    }

    byDate.set(row.visit_date, {
      visit_date: row.visit_date,
      unique_visitors: unique,
      total_visits: visits,
    });
  }

  const todayRow = byDate.get(todayUtc);
  const yesterdayRow = byDate.get(yesterdayUtc);

  const trend: DailyVisitRow[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const dateStr = getUtcDateString(-i);
    const entry = byDate.get(dateStr);
    trend.push({
      visit_date: dateStr,
      unique_visitors: entry?.unique_visitors || 0,
      total_visits: entry?.total_visits || 0,
    });
  }

  return {
    timezone: "UTC",
    todayDate: todayUtc,
    yesterdayDate: yesterdayUtc,
    summary: {
      totalUniqueVisitors: allTimeUnique,
      totalSessionVisits: allTimeSessionVisits,
      todayUniqueVisitors: todayRow?.unique_visitors || 0,
      todaySessionVisits: todayRow?.total_visits || 0,
      yesterdayUniqueVisitors: yesterdayRow?.unique_visitors || 0,
      yesterdaySessionVisits: yesterdayRow?.total_visits || 0,
      monthUniqueVisitors: monthUnique,
      monthSessionVisits: monthSessionVisits,
    },
    trend,
  };
}
