declare module "plotly.js-basic-dist-min" {
  export interface PlotlyTrace {
    type?: "scatter" | "bar";
    mode?: string;
    name?: string;
    x?: (number | string)[];
    y?: number[];
    fill?: "none" | "tozeroy" | "tonexty";
    fillcolor?: string;
    line?: {
      color?: string;
      width?: number;
      dash?: "solid" | "dash" | "dot" | "dashdot";
    };
    marker?: {
      color?: string;
      opacity?: number;
    };
    hovertemplate?: string;
    hoverinfo?: string;
    showlegend?: boolean;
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
    ): Promise<HTMLElement>;
    relayout(root: HTMLElement, update: Partial<PlotlyLayout>): Promise<HTMLElement>;
    purge(root: HTMLElement): void;
    Plots: {
      resize(root: HTMLElement): void;
    };
  };

  export default Plotly;
}
