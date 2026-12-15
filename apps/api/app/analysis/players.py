"""Oyuncu bazlı şut ve gol olasılıkları.

Ücretsiz kaynaklarda oyuncu verisi yoktur; bu modül oyuncu istatistiği sağlayan
bir provider (ör. API-Football anahtarı girilirse) veri verdiğinde devreye girer.

Oyuncunun beklenen şutu  = takımın beklenen şutu × oyuncunun şut payı × (beklenen dakika / 90)
Oyuncunun beklenen golü  = takımın gol beklentisi × gol payı × (dakika / 90)
P(en az k şut) Poisson ile, P(gol atar) = 1 − e^(−λ).
"""
from __future__ import annotations

import math

from pydantic import BaseModel
from scipy.stats import poisson


class PlayerSeason(BaseModel):
    player: str
    team: str
    minutes: float
    shots: float
    shots_on_target: float
    goals: float
    team_matches: int
    team_shots: float
    team_goals: float
    expected_minutes: float = 80.0


class PlayerProps(BaseModel):
    player: str
    team: str
    exp_shots: float
    exp_sot: float
    exp_goals: float
    p_shots_1: float
    p_shots_2: float
    p_sot_1: float
    p_goal: float


def on_pitch_share(stat: float, minutes: float, team_total: float, team_matches: int,
                   prior: float, k: float = 450.0) -> float:
    """Oyuncu sahadayken takımın o istatistiğinin ne kadarını üretiyor.
    Az dakikalı oyuncunun payı önsel paya çekilir (k dakika ağırlık)."""
    if minutes <= 0 or team_total <= 0 or team_matches <= 0:
        return prior
    per90 = stat / minutes * 90.0
    team_per_match = team_total / team_matches
    raw = min(per90 / team_per_match, 0.8)
    w = minutes / (minutes + k)
    return w * raw + (1 - w) * prior


def player_props(p: PlayerSeason, team_exp_shots: float, team_exp_goals: float,
                 prior_shot_share: float = 0.08, prior_goal_share: float = 0.08) -> PlayerProps:
    if p.minutes <= 0:
        raise ValueError("Oyuncunun dakikası yok")
    mfrac = min(p.expected_minutes, 95.0) / 90.0
    shot_share = on_pitch_share(p.shots, p.minutes, p.team_shots, p.team_matches, prior_shot_share)
    goal_share = on_pitch_share(p.goals, p.minutes, p.team_goals, p.team_matches, prior_goal_share)
    sot_ratio = (p.shots_on_target + 1.0) / (p.shots + 3.0)
    lam_shots = team_exp_shots * shot_share * mfrac
    lam_sot = lam_shots * sot_ratio
    lam_goal = team_exp_goals * goal_share * mfrac
    return PlayerProps(
        player=p.player, team=p.team,
        exp_shots=round(lam_shots, 3), exp_sot=round(lam_sot, 3), exp_goals=round(lam_goal, 3),
        p_shots_1=round(1 - float(poisson.cdf(0, lam_shots)), 4),
        p_shots_2=round(1 - float(poisson.cdf(1, lam_shots)), 4),
        p_sot_1=round(1 - float(poisson.cdf(0, lam_sot)), 4),
        p_goal=round(1 - math.exp(-lam_goal), 4),
    )
