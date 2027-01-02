import { useEffect, useRef } from "react";
import Plotly, {
  PlotlyClickEvent,
  PlotlyClickPoint,
  PlotlyConfig,
  PlotlyHTMLElement,
  PlotlyLayout,
  PlotlyTrace,
} from "plotly.js-basic-dist-min";

interface PlotlyChartProps {
  data: PlotlyTrace[];
  layout: PlotlyLayout;
  ariaLabel: string;
  className?: string;
  onPointClick?: (point: PlotlyClickPoint) => void;
}

const DEFAULT_CONFIG: PlotlyConfig = {
  responsive: true,
  displaylogo: false,
  displayModeBar: "hover",
  modeBarButtonsToRemove: ["select2d", "lasso2d", "autoScale2d", "resetScale2d"],
};

export function PlotlyChart({
  data,
  layout,
  ariaLabel,
  className,
  onPointClick,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const clickCbRef = useRef(onPointClick);
  clickCbRef.current = onPointClick;

  useEffect(() => {
    const el = containerRef.current as PlotlyHTMLElement | null;
    if (!el) return;
    let cancelled = false;
    const width = Math.floor(el.getBoundingClientRect().width);
    const sizedLayout: PlotlyLayout = {
      autosize: true,
      ...layout,
      ...(width > 0 ? { width } : {}),
    };
    void Plotly.react(el, data, sizedLayout, DEFAULT_CONFIG).then((plotEl) => {
      if (cancelled || !plotEl) return;
      plotEl.removeAllListeners?.("plotly_click");
      if (clickCbRef.current) {
        plotEl.on?.("plotly_click", (ev: PlotlyClickEvent) => {
          const pt = ev?.points?.[0];
          if (pt && clickCbRef.current) clickCbRef.current(pt);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [data, layout, Boolean(onPointClick)]);

  useEffect(() => {
    const el = containerRef.current as PlotlyHTMLElement | null;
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
      el.removeAllListeners?.("plotly_click");
      Plotly.purge(el);
    };
  }, []);

  const cls = [
    "plotly-host",
    onPointClick ? "is-clickable" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={containerRef} className={cls} role="img" aria-label={ariaLabel} />
  );
}
