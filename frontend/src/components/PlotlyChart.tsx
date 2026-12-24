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
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const width = Math.floor(el.getBoundingClientRect().width);
    const sizedLayout: PlotlyLayout = {
      autosize: true,
      ...layout,
      ...(width > 0 ? { width } : {}),
    };
    void Plotly.react(el, data, sizedLayout, DEFAULT_CONFIG);
  }, [data, layout]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      const target = containerRef.current;
      if (!target) return;
      const nextWidth = Math.floor(entries[0]?.contentRect.width ?? target.clientWidth);
      if (nextWidth > 0) {
        void Plotly.relayout(target, { width: nextWidth });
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
