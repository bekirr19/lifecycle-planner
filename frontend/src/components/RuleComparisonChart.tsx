import { useMemo, useState } from "react";
import { PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";
import { BASE_RULE_META, RULE_ORDER, RuleId, RuleResult } from "../types";
import { PlotlyChart } from "./PlotlyChart";

type CompareMetric = "wealth" | "spending" | "shortfall" | "allocation";

interface RuleComparisonChartProps {
  rules: Record<RuleId, RuleResult>;
  selectedRule: RuleId;
  retireAge: number;
  dark: boolean;
}

const TABS: { id: CompareMetric; label: string }[] = [
  { id: "wealth", label: "Median savings" },
  { id: "spending", label: "Median spending vs. need" },
  { id: "shortfall", label: "Shortfall share by age" },
  { id: "allocation", label: "Stock allocation" },
];

export function RuleComparisonChart({
  rules,
  selectedRule,
  retireAge,
  dark,
}: RuleComparisonChartProps) {
  const [metric, setMetric] = useState<CompareMetric>("wealth");

  const { traces, layout, description } = useMemo(() => {
    const ink = dark ? "#E5EAF1" : "#142033";
    const muted = dark ? "#98A3B5" : "#5A6578";
    const grid = dark ? "#2B3646" : "#DCE2EB";
    const phaseFill = dark ? "rgba(148,163,184,0.08)" : "rgba(20,32,51,0.05)";
    const hoverBg = dark ? "#151D28" : "#FFFFFF";

    const first = rules[RULE_ORDER[0]];
    const fullAges = first.ages;
    const stepAges = fullAges.slice(0, first.need.length);
    const maxAge = metric === "wealth" ? fullAges[fullAges.length - 1] : stepAges[stepAges.length - 1];
    const minAge = fullAges[0];

    const items: PlotlyTrace[] = [];

    if (metric === "spending") {
      items.push({
        type: "scatter",
        mode: "lines",
        name: "Spending need",
        x: stepAges,
        y: first.need,
        line: { color: ink, width: 1.8, dash: "dash" },
        hovertemplate: "Spending need: %{y:,.0f}k TL<extra></extra>",
      });
    }

    for (const id of RULE_ORDER) {
      const r = rules[id];
      const meta = BASE_RULE_META[id];
      const isSelected = id === selectedRule;
      const width = isSelected ? 3 : 1.8;

      if (metric === "wealth") {
        items.push({
          type: "scatter",
          mode: "lines",
          name: r.name,
          x: r.ages,
          y: r.wealth_p50.map((v) => v / 1000),
          line: { color: meta.color, width },
          hovertemplate: `${r.name}: %{y:,.2f}M TL<extra></extra>`,
        });
      } else if (metric === "spending") {
        items.push({
          type: "scatter",
          mode: "lines",
          name: r.name,
          x: stepAges,
          y: r.consumption_median,
          line: { color: meta.color, width },
          hovertemplate: `${r.name}: %{y:,.0f}k TL<extra></extra>`,
        });
      } else if (metric === "shortfall") {
        items.push({
          type: "scatter",
          mode: "lines",
          name: r.name,
          x: stepAges,
          y: r.share_short_by_age.map((v) => v * 100),
          line: { color: meta.color, width },
          hovertemplate: `${r.name}: %{y:.1f}%<extra></extra>`,
        });
      } else {
        const weights =
          r.equity_weight ??
          stepAges.map((age) =>
            id === "age"
              ? Math.max(0, Math.min(1, (100 - age) / 100))
              : id === "steady"
                ? 0.6
                : id === "cautious"
                  ? 0.2
                  : 0.7
          );
        items.push({
          type: "scatter",
          mode: "lines",
          name: r.name,
          x: stepAges,
          y: weights.map((w) => w * 100),
          line: { color: meta.color, width },
          hovertemplate: `${r.name}: %{y:.0f}% stocks<extra></extra>`,
        });
      }
    }

    const shapes: Record<string, unknown>[] = [];
    const annotations: Record<string, unknown>[] = [];
    if (retireAge >= minAge && retireAge < maxAge) {
      shapes.push({
        type: "rect",
        xref: "x",
        yref: "paper",
        x0: retireAge,
        x1: maxAge,
        y0: 0,
        y1: 1,
        fillcolor: phaseFill,
        line: { width: 0 },
        layer: "below",
      });
      annotations.push({
        x: retireAge + 0.6,
        y: 0.98,
        xref: "x",
        yref: "paper",
        text: `Retired (${retireAge})`,
        showarrow: false,
        xanchor: "left",
        yanchor: "top",
        font: { size: 11, color: muted },
      });
    }

    const yAxisByMetric: Record<CompareMetric, Record<string, unknown>> = {
      wealth: {
        ticksuffix: "M TL",
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
      },
      spending: {
        ticksuffix: "k TL",
        rangemode: "tozero",
        gridcolor: grid,
        zerolinecolor: grid,
      },
      shortfall: {
        ticksuffix: "%",
        range: [0, 105],
        gridcolor: grid,
        zerolinecolor: grid,
      },
      allocation: {
        ticksuffix: "%",
        range: [0, 105],
        gridcolor: grid,
        zerolinecolor: grid,
      },
    };

    const descByMetric: Record<CompareMetric, string> = {
      wealth:
        "Overlay of median savings trajectories across all four rules on the exact same simulated futures (selected rule shown bolder).",
      spending:
        "Overlay of median yearly spending against the dashed household spending need curve across all four rules.",
      shortfall:
        "Percentage of simulated futures in which each rule spends less than the household target at every age.",
      allocation:
        "Share of invested wealth held in the equity fund (BIST 100) by age. The remainder is held in the low-risk asset (government bonds).",
    };

    const plotLayout: PlotlyLayout = {
      height: 325,
      margin: { l: 74, r: 16, t: 38, b: 44 },
      paper_bgcolor: "rgba(0,0,0,0)",
      plot_bgcolor: "rgba(0,0,0,0)",
      font: { family: "Schibsted Grotesk, Helvetica Neue, Arial, sans-serif", color: ink, size: 12 },
      hovermode: "x unified",
      hoverlabel: {
        bgcolor: hoverBg,
        bordercolor: grid,
        font: { color: ink, size: 12 },
      },
      showlegend: true,
      legend: {
        orientation: "h",
        x: 0,
        y: 1.14,
        xanchor: "left",
        yanchor: "bottom",
        font: { size: 12 },
      },
      xaxis: {
        title: { text: "Age", font: { size: 12, color: muted } },
        gridcolor: "rgba(0,0,0,0)",
        tickfont: { color: muted },
        range: [minAge, maxAge],
      },
      yaxis: {
        ...yAxisByMetric[metric],
        tickfont: { color: muted },
      },
      shapes,
      annotations,
    };

    return { traces: items, layout: plotLayout, description: descByMetric[metric] };
  }, [rules, selectedRule, retireAge, dark, metric]);

  return (
    <div className="chart-block compare-chart-card">
      <div className="chart-head">
        <h3>Compare all rules side-by-side</h3>
        <div className="tab-group" role="tablist" aria-label="Comparison chart metric">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={metric === tab.id}
              className={metric === tab.id ? "tab-btn active" : "tab-btn"}
              onClick={() => setMetric(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>
      <p className="takeaway">{description}</p>
      <PlotlyChart
        data={traces}
        layout={layout}
        ariaLabel={`All-rule comparison chart: ${metric}`}
      />
    </div>
  );
}
