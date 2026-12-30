import { ReactNode } from "react";

/** Semantic academic math components — crisp serif math typography with zero extra runtime deps. */

export function Var({ children }: { children: ReactNode }) {
  return <var className="math-var">{children}</var>;
}

export function Sub({ children }: { children: ReactNode }) {
  return <sub className="math-sub">{children}</sub>;
}

export function Sup({ children }: { children: ReactNode }) {
  return <sup className="math-sup">{children}</sup>;
}

export function Frac({ num, den }: { num: ReactNode; den: ReactNode }) {
  return (
    <span className="math-frac" role="math">
      <span className="math-frac-num">{num}</span>
      <span className="math-frac-den">{den}</span>
    </span>
  );
}

export function SumOp({ lower, upper }: { lower: ReactNode; upper: ReactNode }) {
  return (
    <span className="math-sum" aria-hidden="true">
      <span className="math-sum-top">{upper}</span>
      <span className="math-sum-sym">&Sigma;</span>
      <span className="math-sum-bot">{lower}</span>
    </span>
  );
}

export function FormulaBlock({
  label,
  children,
  caption,
}: {
  label?: string;
  children: ReactNode;
  caption?: ReactNode;
}) {
  return (
    <div className="formula-block">
      {label && <div className="formula-label">{label}</div>}
      <div className="formula-eq">{children}</div>
      {caption && <div className="formula-caption">{caption}</div>}
    </div>
  );
}

export type FormulaId =
  | "budget"
  | "income"
  | "returns"
  | "pension"
  | "policy"
  | "crra"
  | "grid";

export function StandardFormula({ id }: { id: FormulaId }) {
  switch (id) {
    case "budget":
      return (
        <FormulaBlock
          label="Equation 1 · Annual Budget & Timing"
          caption={
            <>
              Constraints: 0 &le; C<sub>t</sub> &le; W<sub>t</sub> + Y<sub>t</sub> (no borrowing)
              and 0 &le; w<sub>t</sub> &le; 1 (no short selling, no leverage).
            </>
          }
        >
          <span>
            <Var>W</Var>
            <Sub>t+1</Sub> = (<Var>W</Var>
            <Sub>t</Sub> + <Var>Y</Var>
            <Sub>t</Sub> &minus; <Var>C</Var>
            <Sub>t</Sub>) &middot; [1 + <Var>w</Var>
            <Sub>t</Sub>
            <Var>R</Var>
            <Sub>eq,t+1</Sub> + (1 &minus; <Var>w</Var>
            <Sub>t</Sub>)<Var>R</Var>
            <Sub>safe</Sub>]
          </span>
        </FormulaBlock>
      );

    case "income":
      return (
        <FormulaBlock
          label="Equation 2 · Career Pay Index & Income Shock Process"
          caption={
            <>
              I(t)/I(0) scales starting pay along the Law 657 grade/step + Uzman/Başöğretmen index
              (or Aktuğ public-sector curve). z<sub>Y,t</sub> ~ N(0, 1); subtracting &sigma;
              <sub>Y</sub>
              <sup>2</sup>/2 preserves expected pay.
            </>
          }
        >
          <span>
            <Var>Y</Var>
            <Sub>t</Sub> = <Var>Y</Var>
            <Sub>0</Sub> &middot;{" "}
            <Frac
              num={
                <>
                  <Var>I</Var>(<Var>t</Var>)
                </>
              }
              den={
                <>
                  <Var>I</Var>(0)
                </>
              }
            />
            (1 + <Var>g</Var>
            <Sub>Y</Sub>)
            <Sup>t</Sup> &middot; exp(<Var>&sigma;</Var>
            <Sub>Y</Sub>
            <Var>z</Var>
            <Sub>Y,t</Sub> &minus;{" "}
            <Frac
              num={
                <>
                  <Var>&sigma;</Var>
                  <Sub>Y</Sub>
                  <Sup>2</Sup>
                </>
              }
              den="2"
            />
            )
          </span>
        </FormulaBlock>
      );

    case "returns":
      return (
        <FormulaBlock
          label="Equation 3 · Real Asset Returns (BIST 100 Lognormal & Fixed DİBS)"
          caption={
            <>
              z<sub>eq,t</sub> ~ N(0, 1). The Jensen correction (&minus;&sigma;<sup>2</sup>/2) ensures
              E[1 + R<sub>eq</sub>] = 1 + R&#772;<sub>eq</sub>.
            </>
          }
        >
          <span>
            1 + <Var>R</Var>
            <Sub>eq,t</Sub> = exp(<Var>&mu;</Var> + <Var>&sigma;</Var>
            <Sub>eq</Sub>
            <Var>z</Var>
            <Sub>eq,t</Sub>), &nbsp;&nbsp; <Var>&mu;</Var> = ln(1 +{" "}
            <Var>R&#772;</Var>
            <Sub>eq</Sub>) &minus;{" "}
            <Frac
              num={
                <>
                  <Var>&sigma;</Var>
                  <Sub>eq</Sub>
                  <Sup>2</Sup>
                </>
              }
              den="2"
            />
          </span>
        </FormulaBlock>
      );

    case "pension":
      return (
        <FormulaBlock
          label="Equation 4 · Simplified Law 5510 Retirement Pension"
          caption="Accrual is 2% per service year, capped at 90%, multiplied by the assumed pensionable share of career-average net pay."
        >
          <span>
            <Var>Y</Var>
            <Sub>ret</Sub> = min(0.90, 0.02 &times; <Var>L</Var>
            <Sub>svc</Sub>) &times; <Var>&phi;</Var>
            <Sub>pen</Sub> &times; <Var>Y&#772;</Var>
            <Sub>career</Sub>
          </span>
        </FormulaBlock>
      );

    case "policy":
      return (
        <FormulaBlock
          label="Equation 5 · Parametric Policy Rules (Constant & Time-Varying Saving, Glide Path)"
          caption={
            <>
              Supports constant saving (flat), age-increasing ramp saving, and buffer-stock surplus
              saving above essential need N<sub>t</sub>. In the ramp, k<sub>t</sub> is the point
              reached in the career: 0 in the first working year, 1 in the last. Portfolio weights always sum to 100% (w
              <sub>t</sub> in stocks, 1 &minus; w<sub>t</sub> in government bonds).
            </>
          }
        >
          <div className="formula-stack">
            <div>
              Flat / Ramp saving: &nbsp; <Var>C</Var>
              <Sub>t</Sub> = max((1 &minus; <Var>s</Var>(<Var>t</Var>))<Var>Y</Var>
              <Sub>t</Sub>, &thinsp;min(<Var>N</Var>
              <Sub>t</Sub>, <Var>Y</Var>
              <Sub>t</Sub>)), &nbsp;&nbsp; <Var>s</Var>
              <Sub>ramp</Sub>(<Var>t</Var>) = <Var>s</Var>
              <Sub>0</Sub> + <Var>k</Var>
              <Sub>t</Sub>(<Var>s</Var>
              <Sub>1</Sub> &minus; <Var>s</Var>
              <Sub>0</Sub>), &nbsp;&nbsp; <Var>k</Var>
              <Sub>t</Sub> ={" "}
              <Frac
                num={<><Var>age</Var><Sub>t</Sub> &minus; <Var>age</Var><Sub>start</Sub></>}
                den={<><Var>age</Var><Sub>ret</Sub> &minus; 1 &minus; <Var>age</Var><Sub>start</Sub></>}
              />
            </div>
            <div>
              Surplus (buffer-stock) saving: &nbsp; <Var>S</Var>
              <Sub>t</Sub> = <Var>&alpha;</Var>
              <Sub>sur</Sub> &middot; max(0, <Var>Y</Var>
              <Sub>t</Sub> &minus; <Var>N</Var>
              <Sub>t</Sub>), &nbsp;&nbsp; <Var>C</Var>
              <Sub>t</Sub> = <Var>Y</Var>
              <Sub>t</Sub> &minus; <Var>S</Var>
              <Sub>t</Sub>
            </div>
            <div>
              Retired (<Var>age</Var> &ge; <Var>age</Var>
              <Sub>ret</Sub>): &nbsp; <Var>C</Var>
              <Sub>t</Sub> = min(<Var>Y</Var>
              <Sub>ret</Sub> + <Var>&alpha;</Var>
              <Var>W</Var>
              <Sub>t</Sub>, &thinsp;<Var>W</Var>
              <Sub>t</Sub> + <Var>Y</Var>
              <Sub>ret</Sub>)
            </div>
            <div>
              Allocation: &nbsp; <Var>w</Var>
              <Sub>t</Sub> = clip(
              <Frac
                num={
                  <>
                    <Var>g</Var> &minus; <Var>age</Var>
                    <Sub>t</Sub>
                  </>
                }
                den="100"
              />
              , &thinsp;0, &thinsp;1), &nbsp;&nbsp; <Var>w</Var>
              <Sub>bond,t</Sub> = 1 &minus; <Var>w</Var>
              <Sub>t</Sub>
            </div>
          </div>
        </FormulaBlock>
      );

    case "crra":
      return (
        <FormulaBlock
          label="Equation 6 · Discounted CRRA Lifetime Utility & Certainty-Equivalent Spending"
          caption={
            <>
              c<sub>eff</sub> = max(C<sub>t</sub>, c<sub>floor</sub>) / 1M TL. The floor prevents
              &minus;&infin; utility at zero spending; the 1M TL unit keeps the numbers accurate at
              high &gamma; and does not change which rule wins. For &gamma; = 1, u(c) =
              ln(c<sub>eff</sub>). CE is the constant annual spending yielding the same lifetime
              score.
            </>
          }
        >
          <div className="formula-stack">
            <div>
              <Var>u</Var>(<Var>c</Var>) ={" "}
              <Frac
                num={
                  <>
                    <Var>c</Var>
                    <Sub>eff</Sub>
                    <Sup>1&minus;&gamma;</Sup> &minus; 1
                  </>
                }
                den={<>1 &minus; &gamma;</>}
              />
              , &nbsp;&nbsp; <Var>U</Var> ={" "}
              <Frac num="1" den={<Var>M</Var>} />
              <SumOp lower="m=1" upper="M" />
              <span className="math-bracket">[</span>
              <SumOp lower="t=0" upper="T" />
              <Var>&beta;</Var>
              <Sup>t</Sup>
              <Var>u</Var>(<Var>C</Var>
              <Sub>m,t</Sub>) + <Var>&lambda;</Var>
              <Var>&beta;</Var>
              <Sup>T+1</Sup>
              <Var>u</Var>(<Var>W</Var>
              <Sub>m,T+1</Sub>)
              <span className="math-bracket">]</span>
            </div>
            <div>
              CE = <Var>u</Var>
              <Sup>&minus;1</Sup>
              <span className="math-bracket">(</span>
              <Frac
                num={<Var>U</Var>}
                den={
                  <>
                    &Sigma;<Sub>t=0..T</Sub> <Var>&beta;</Var>
                    <Sup>t</Sup> + <Var>&lambda;</Var>
                    <Var>&beta;</Var>
                    <Sup>T+1</Sup>
                  </>
                }
              />
              <span className="math-bracket">)</span>
            </div>
          </div>
        </FormulaBlock>
      );

    case "grid":
      return (
        <FormulaBlock
          label="Equation 7 · Constrained Bounded Policy Search & Out-of-Sample Check"
          caption="Search runs on common random numbers (search seed); winner is re-evaluated on unseen futures (fresh seed = search seed + 1,000,003)."
        >
          <span>
            (<Var>s</Var>*, <Var>g</Var>*) = argmax<Sub>(s,g)&isin;&Gamma;</Sub>{" "}
            <Var>U</Var>(<Var>s</Var>, <Var>g</Var>) &nbsp; s.t. &nbsp; P(any{" "}
            <Var>C</Var>
            <Sub>t</Sub> &lt; <Var>N</Var>
            <Sub>t</Sub>) &le; <Var>p</Var>
            <Sub>max</Sub>
          </span>
        </FormulaBlock>
      );
  }
}
