"""Random futures (simulation paths).

All rules are compared on the same Futures object, so differences between
rules come from the rules and not from luck ("common random numbers").
A fixed seed makes every run repeatable.
"""
from dataclasses import dataclass

import numpy as np

from .params import Market


@dataclass(frozen=True)
class Futures:
    equity_returns: np.ndarray   # shape (paths, years): realised real stock return in each year
    income_z: np.ndarray         # shape (paths, years): standard normal pay shocks

    @property
    def n_paths(self) -> int:
        return self.equity_returns.shape[0]

    @property
    def n_years(self) -> int:
        return self.equity_returns.shape[1]


def draw_futures(seed: int, n_paths: int, n_years: int, market: Market) -> Futures:
    """Lognormal real stock returns with the given mean and volatility."""
    rng = np.random.default_rng(seed)
    z_equity = rng.standard_normal((n_paths, n_years))
    z_income = rng.standard_normal((n_paths, n_years))
    sigma = market.equity_vol
    mu = np.log(1 + market.equity_mean) - sigma ** 2 / 2   # so that E[1 + R] = 1 + equity_mean
    equity_returns = np.exp(mu + sigma * z_equity) - 1
    return Futures(equity_returns=equity_returns, income_z=z_income)


def fixed_futures(equity_returns, n_paths: int = 1) -> Futures:
    """Deterministic futures for hand-checked examples: given stock returns, no pay shocks."""
    r = np.tile(np.asarray(equity_returns, dtype=float), (n_paths, 1))
    return Futures(equity_returns=r, income_z=np.zeros_like(r))
