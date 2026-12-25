import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { analyticsRangeSchema } from "@company/shared";
import { useFeedback } from "../FeedbackContext";
import { trpc } from "../trpc";
import { isoDate } from "../utils";
import { DashboardCard, EmptyState, SimpleChart, SkeletonGrid } from "../components/ui";

export function AnalyticsPage() {
  const { notify } = useFeedback();
  const [from, setFrom] = useState(isoDate(29));
  const [to, setTo] = useState(isoDate(0));

  const parsed = analyticsRangeSchema.safeParse({ from, to });
  const range = parsed.success ? parsed.data : { from: isoDate(29), to: isoDate(0) };
  const traffic = useQuery(trpc.admin.analytics.trafficByDay.queryOptions(range));
  const conversion = useQuery(trpc.admin.analytics.conversionRate.queryOptions(range));
  const topPages = useQuery(trpc.admin.analytics.topPages.queryOptions(range));
  const submissions = useQuery(trpc.admin.analytics.submissionsTrend.queryOptions(range));

  const topMax = useMemo(
    () => Math.max(1, ...(topPages.data?.items ?? []).map((item) => Number(item.views))),
    [topPages.data],
  );

  const applyRange = () => {
    if (!parsed.success) {
      notify({
        tone: "error",
        title: "Invalid date range",
        message: "Use YYYY-MM-DD dates with an end date on or after the start date.",
        details: parsed.error.issues.map((issue) => issue.message).join("\n"),
      });
    }
  };

  if (traffic.isPending || conversion.isPending || topPages.isPending || submissions.isPending) {
    return (
      <div className="page">
        <SkeletonGrid />
      </div>
    );
  }

  return (
    <div className="page">
      <div className="page-header">
        <div>
          <h1 className="page-title">Analytics</h1>
          <p className="page-subtitle">Traffic, conversion, and submission trends.</p>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div className="card-body compact">
          <div className="row">
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">From</span>
              <input
                className="input"
                type="date"
                value={from}
                onChange={(event) => setFrom(event.target.value)}
              />
            </label>
            <label className="field" style={{ margin: 0 }}>
              <span className="field-label">To</span>
              <input
                className="input"
                type="date"
                value={to}
                onChange={(event) => setTo(event.target.value)}
              />
            </label>
            <div className="field" style={{ margin: 0, flex: "0 0 auto" }}>
              <span className="field-label">&nbsp;</span>
              <button type="button" className="btn btn-primary" style={{ minHeight: 40 }} onClick={applyRange}>
                Apply range
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="grid two">
        <DashboardCard title="Traffic by day" subtitle="Page views and CTA clicks">
          <SimpleChart items={(traffic.data?.items ?? []).map((item) => ({ label: item.date.slice(5), value: Number(item.views) }))} />
        </DashboardCard>
        <DashboardCard title="Submission trend" subtitle="Lead submissions by day">
          <SimpleChart items={(submissions.data?.items ?? []).map((item) => ({ label: item.date.slice(5), value: Number(item.submissions), urgent: true }))} />
        </DashboardCard>
        <DashboardCard title="Conversion rate" subtitle="Submissions divided by views">
          <p className="metric">{Math.round((conversion.data?.rate ?? 0) * 1000) / 10}%</p>
          <p className="metric-note">{conversion.data?.submissions ?? 0} submissions from {conversion.data?.views ?? 0} views</p>
        </DashboardCard>
        <DashboardCard title="Popular pages" subtitle="Top page views in range">
          {(topPages.data?.items ?? []).length === 0 ? (
            <EmptyState title="No page views" message="No analytics events in this range." />
          ) : ((topPages.data?.items ?? []).map((item) => (
            <div className="bar-row" key={item.path}>
              <div className="bar-meta"><span>{item.path}</span><span>{Number(item.views)}</span></div>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${Math.round((Number(item.views) / topMax) * 100)}%` }} /></div>
            </div>
          )))}
        </DashboardCard>
      </div>
    </div>
  );
}
