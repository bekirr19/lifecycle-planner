declare module "plotly.js-basic-dist-min" {
  export interface PlotlyTrace {
    type?: "scatter" | "bar";
    mode?: string;
    name?: string;
    meta?: unknown;
    customdata?: unknown[];
    x?: (number | string)[];
    y?: number[];
    width?: number | number[];
    fill?: "none" | "tozeroy" | "tonexty";
    fillcolor?: string;
    stackgroup?: string;
    groupnorm?: "" | "fraction" | "percent";
    opacity?: number;
    line?: {
      color?: string;
      width?: number;
      dash?: "solid" | "dash" | "dot" | "dashdot";
      shape?: "linear" | "spline" | "hv" | "vh";
    };
    marker?: {
      color?: string | string[];
      opacity?: number;
      size?: number;
      line?: { color?: string; width?: number };
    };
    hovertemplate?: string;
    hoverinfo?: string;
    showlegend?: boolean;
  }

  export interface PlotlyClickPoint {
    x?: number | string;
    y?: number | string;
    curveNumber?: number;
    pointIndex?: number;
    pointNumber?: number;
    data?: PlotlyTrace;
  }

  export interface PlotlyClickEvent {
    points: PlotlyClickPoint[];
  }

  export interface PlotlyHTMLElement extends HTMLElement {
    on?: (event: string, handler: (data: PlotlyClickEvent) => void) => void;
    removeAllListeners?: (event: string) => void;
  }

  export interface PlotlyLayout {
    autosize?: boolean;
    width?: number;
    margin?: { l?: number; r?: number; t?: number; b?: number };
    height?: number;
    paper_bgcolor?: string;
    plot_bgcolor?: string;
    font?: { family?: string; color?: string; size?: number };
    hovermode?: "x unified" | "closest" | "x" | false;
    hoverdistance?: number;
    hoverlabel?: {
      bgcolor?: string;
      bordercolor?: string;
      font?: { color?: string; size?: number; family?: string };
    };
    showlegend?: boolean;
    legend?: {
      orientation?: "h" | "v";
      x?: number;
      y?: number;
      xanchor?: string;
      yanchor?: string;
      font?: { size?: number };
    };
    xaxis?: Record<string, unknown>;
    yaxis?: Record<string, unknown>;
    shapes?: Record<string, unknown>[];
    annotations?: Record<string, unknown>[];
    barmode?: "group" | "stack" | "overlay";
    bargap?: number;
  }

  export interface PlotlyConfig {
    responsive?: boolean;
    displaylogo?: boolean;
    displayModeBar?: boolean | "hover";
    modeBarButtonsToRemove?: string[];
  }

  const Plotly: {
    react(
      root: HTMLElement,
      data: PlotlyTrace[],
      layout?: PlotlyLayout,
      config?: PlotlyConfig
    ): Promise<PlotlyHTMLElement>;
    relayout(root: HTMLElement, update: Partial<PlotlyLayout>): Promise<PlotlyHTMLElement>;
    purge(root: HTMLElement): void;
    Plots: {
      resize(root: HTMLElement): void;
    };
  };

  export default Plotly;
}
