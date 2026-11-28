"""Compare the baseline rules for each example household on the same simulated futures.

Run:  python run_demo.py
"""
from lifecycle_sim import BASELINES, EXAMPLE_HOUSEHOLDS, PAY_FLAT, PAY_GROWS, Market, draw_futures, simulate, summarize

SEED = 2026
N_PATHS = 1000


def money(v: float) -> str:
    return f"{v / 1000:,.1f}M TL" if abs(v) >= 1000 else f"{v:,.0f}k TL"


def main() -> None:
    m = Market()
    futures = draw_futures(SEED, N_PATHS, n_years=80, market=m)   # one set of futures for every rule
    for name, _, household in EXAMPLE_HOUSEHOLDS.values():
        for pay in (PAY_GROWS, PAY_FLAT):
            print(f"\n{name}, {pay.name.lower()}  ({N_PATHS} futures, seed {SEED})")
            print(f"{'Rule':<14}{'Median at ret.':>16}{'Bad case (5%)':>16}{'Avg spending':>14}"
                  f"{'Years short':>13}{'Paths short (95% CI)':>26}")
            for rule in BASELINES.values():
                s = summarize(household, simulate(household, rule, m, pay, futures))
                lo, hi = s["share_paths_short_ci"]
                print(f"{rule.name:<14}{money(s['median_wealth_at_retirement']):>16}"
                      f"{money(s['p5_wealth_at_retirement']):>16}{money(s['mean_consumption']):>14}"
                      f"{s['mean_shortfall_years']:>13.1f}"
                      f"{s['share_paths_short']:>11.0%} ({lo:.0%} to {hi:.0%})")


if __name__ == "__main__":
    main()
