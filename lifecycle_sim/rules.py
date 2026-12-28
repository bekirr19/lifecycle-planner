"""Saving and investment rules (policies).

A rule uses only what is known in the current year (age, income, need, wealth)
to choose spending and the stock share.

Saving while working comes in three families (saving_kind), with pay Y and need N in year t:
    flat      the same share of pay every year:              S = s x Y
    ramp      a share that rises in a straight line over the career, with k = 0 in the first
              working year and 1 in the last:                S = (s0 + k x (s1 - s0)) x Y
              It depends on age, so a family that asks again next year stays on the same line.
    surplus   a share of what is left after this year's need: S = a x max(0, Y - N)
"""
from dataclasses import dataclass
from typing import Literal, Optional

import numpy as np


@dataclass(frozen=True)
class Rule:
    name: str
    saving_rate: float               # share of pay saved while working (ramp: the share in the
                                     # first year of the career; surplus: not used)
    equity_share: Optional[float]    # fixed stock share; None means a "glide_start - age" glide path
    withdrawal_rate: float           # share of savings withdrawn each year after retiring
    protect_need: bool = True        # while working, never save so much that spending falls
                                     # below this year's need (if pay allows it)
    glide_start: int = 100           # glide path only: stock share is (glide_start - age)%,
                                     # so it falls by one point a year (100 = Bogle rule)
    saving_kind: Literal["flat", "ramp", "surplus"] = "flat"
    saving_rate_end: Optional[float] = None   # ramp only: share of pay saved in the last working year
    surplus_share: Optional[float] = None     # surplus only: share of (pay - need) that is saved

    def __post_init__(self) -> None:
        if self.saving_kind == "ramp" and self.saving_rate_end is None:
            raise ValueError("a ramp rule needs saving_rate_end")
        if self.saving_kind == "surplus" and self.surplus_share is None:
            raise ValueError("a surplus rule needs surplus_share")

    @property
    def id(self) -> str:
        """Short key that tells candidates apart, e.g. flat_0.10_g80, ramp_0.05_0.25_g80, surplus_0.50_g90."""
        saving = {"flat": f"{self.saving_rate:.2f}",
                  "ramp": f"{self.saving_rate:.2f}_{self.saving_rate_end or 0:.2f}",
                  "surplus": f"{self.surplus_share or 0:.2f}"}[self.saving_kind]
        stocks = f"g{self.glide_start}" if self.equity_share is None else f"e{self.equity_share:.2f}"
        return f"{self.saving_kind}_{saving}_{stocks}"

    @property
    def saving_params(self) -> dict[str, Optional[float]]:
        """The numbers that define the saving side; those of the other families are None."""
        flat, ramp = self.saving_kind == "flat", self.saving_kind == "ramp"
        return {"rate": self.saving_rate if flat else None,
                "start": self.saving_rate if ramp else None,
                "end": self.saving_rate_end if ramp else None,
                "surplus_share": self.surplus_share if self.saving_kind == "surplus" else None}

    @property
    def saving_label(self) -> str:
        if self.saving_kind == "ramp":
            return f"save {self.saving_rate:.0%}→{self.saving_rate_end:.0%}"
        if self.saving_kind == "surplus":
            return f"save {self.surplus_share:.0%} of surplus"
        return f"save {self.saving_rate:.0%}"

    def planned_rate(self, career: float) -> float:
        """Flat and ramp: share of pay to save at this point of the career (see career_share)."""
        if self.saving_kind != "ramp":
            return self.saving_rate
        return self.saving_rate + career * (self.saving_rate_end - self.saving_rate)

    def working_spending(self, income, need: float, career: float):
        """Spending in a working year, for one income or an array of incomes. Saving is the rest.
        The simulator and this year's plan both use this, so they cannot disagree."""
        if self.saving_kind == "surplus":
            spend = income - self.surplus_share * np.maximum(0.0, income - need)
        else:
            spend = (1 - self.planned_rate(career)) * income
        if self.protect_need:   # save less in years when saving would cut spending below need
            spend = np.maximum(spend, np.minimum(need, income))
        return spend

    def equity_weight(self, age: int) -> float:
        """Stock share for this age, always between 0 and 1 (no borrowing, no short selling)."""
        if self.equity_share is None:
            return min(1.0, max(0.0, (self.glide_start - age) / 100))
        return min(1.0, max(0.0, self.equity_share))


def career_share(age: int, service_start_age: int, retire_age: int) -> float:
    """How far along the career this age is: 0 in the first working year, 1 in the last one."""
    years = retire_age - 1 - service_start_age
    if years <= 0:
        return 0.0
    return min(1.0, max(0.0, (age - service_start_age) / years))


# All baselines save the same share of pay, so the comparison shows the effect of the
# stock share alone (same saving rate, same random futures).
BASELINES = {
    "steady": Rule("Steady saver", saving_rate=0.10, equity_share=0.60, withdrawal_rate=0.04),
    "age": Rule("Age-based", saving_rate=0.10, equity_share=None, withdrawal_rate=0.04),
    "cautious": Rule("Cautious", saving_rate=0.10, equity_share=0.20, withdrawal_rate=0.04),
}
