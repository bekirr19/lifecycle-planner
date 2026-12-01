"""Saving and investment rules (policies).

A rule uses only what is known in the current year (age, income, wealth)
to choose spending and the stock share.
"""
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class Rule:
    name: str
    saving_rate: float               # share of pay saved while working
    equity_share: Optional[float]    # fixed stock share; None means a "glide_start - age" glide path
    withdrawal_rate: float           # share of savings withdrawn each year after retiring
    protect_need: bool = True        # while working, never save so much that spending falls
                                     # below this year's need (if pay allows it)
    glide_start: int = 100           # glide path only: stock share is (glide_start - age)%,
                                     # so it falls by one point a year (100 = Bogle rule)

    def equity_weight(self, age: int) -> float:
        """Stock share for this age, always between 0 and 1 (no borrowing, no short selling)."""
        if self.equity_share is None:
            return min(1.0, max(0.0, (self.glide_start - age) / 100))
        return min(1.0, max(0.0, self.equity_share))


# All baselines save the same share of pay, so the comparison shows the effect of the
# stock share alone (same saving rate, same random futures).
BASELINES = {
    "steady": Rule("Steady saver", saving_rate=0.10, equity_share=0.60, withdrawal_rate=0.04),
    "age": Rule("Age-based", saving_rate=0.10, equity_share=None, withdrawal_rate=0.04),
    "cautious": Rule("Cautious", saving_rate=0.10, equity_share=0.20, withdrawal_rate=0.04),
}
