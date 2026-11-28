import { useEffect, useRef } from "react";
import Plotly, { PlotlyConfig, PlotlyLayout, PlotlyTrace } from "plotly.js-basic-dist-min";

interface PlotlyChartProps {
  data: PlotlyTrace[];
  layout: PlotlyLayout;
  ariaLabel: string;
  className?: string;
}

const DEFAULT_CONFIG: PlotlyConfig = {
  responsive: true,
  displaylogo: false,
  displayModeBar: "hover",
  modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d", "resetScale2d"],
};

export function PlotlyChart({ data, layout, ariaLabel, className }: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    void Plotly.react(el, data, layout, DEFAULT_CONFIG);
  }, [data, layout]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver(() => {
      if (containerRef.current) {
        Plotly.Plots.resize(containerRef.current);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      Plotly.purge(el);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className={className ? `plotly-host ${className}` : "plotly-host"}
      role="img"
      aria-label={ariaLabel}
    />
  );
}
