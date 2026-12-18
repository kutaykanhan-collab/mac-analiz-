// Backend şemalarının (apps/api/app/schemas/api.py ve analysis/domain.py) karşılıkları.
// `npm run gen:types` ile lib/openapi.d.ts otomatik üretilebilir; bu dosya okunabilir takma adlar sağlar.

export type Sport = "football" | "basketball";
export type Quality = "rich" | "thin" | "cold" | "odds_only" | "none";
export type Risk = "low" | "medium" | "high";
export type LegOutcome = "pending" | "won" | "lost" | "void";

export interface TeamOut {
  id: number | string;
  name: string;
}

export interface MatchSummary {
  id: number | string; // API modunda sayı, statik modda bülten kimliği (ör. "mk:4578091")
  external_id: string;
  sport: Sport;
  competition: string;
  competition_key: string;
  country: string | null;
  kickoff: string;
  status: string;
  home: TeamOut;
  away: TeamOut;
  home_score: number | null;
  away_score: number | null;
  data_quality: Quality | null;
  exp_home: number | null;
  exp_away: number | null;
  p_home: number | null;
  p_draw: number | null;
  p_away: number | null;
  p_over25: number | null;
  p_btts: number | null;
  best_edge: number | null;
  is_derby: boolean;
  best_pick?: { label: string; odds: number; odds_estimated: boolean; strength: number; family: string; market: string } | null;
}

export interface MarketPrediction {
  market: string;
  selection: string;
  line: number | null;
  p_model: number;
  p_market: number | null;
  p_final: number;
  odds: number | null;
  fair_odds: number;
  edge: number | null;
  has_odds: boolean;
}

export interface Distribution {
  stat: "corners" | "cards" | "shots" | "sot";
  exp_home: number;
  exp_away: number;
  exp_total: number;
  interval_60: [number, number];
  dispersion: number;
  pmf_total: number[];
}

export interface Factor {
  name: string;
  target: string;
  multiplier: number;
  reason: string;
}

export interface FormSummary {
  n: number;
  W: number;
  D: number;
  L: number;
  streak: string;
  scored: number;
  conceded: number;
  points_avg?: number;
  btts_pct?: number;
  over25_pct?: number;
  clean_sheet_pct?: number;
  corners?: number;
  shots?: number;
  sot?: number;
  last: { date: string; venue: "E" | "D"; opp: string; score: string; competition: string }[];
}

export interface TeamForm {
  overall: FormSummary | null;
  home: FormSummary | null;
  away: FormSummary | null;
}

export interface Analysis {
  model_version: string;
  data_quality: Quality;
  exp_home: number | null;
  exp_away: number | null;
  score_matrix: number[][] | null;
  top_scores: [string, number][];
  markets: MarketPrediction[];
  distributions: Distribution[];
  factors: Factor[];
  form: { home: TeamForm | null; away: TeamForm | null } | null;
  h2h: { date: string; home: string; away: string; score: string; competition: string }[];
  profiles?: Record<string, unknown> | null;
  recommendations?: Recommendation[];
  insights?: string[];
  notes: string[];
  fixture: { home: string; away: string; sport: Sport; competition_name: string | null };
}

export interface OddsPoint {
  market: string;
  selection: string;
  line: number | null;
  price: number;
  bookmaker: string;
  captured_at: string;
}

export interface MatchDetail {
  match: MatchSummary;
  analysis: Analysis | null;
  odds_history: OddsPoint[];
}

export interface LegOut {
  id: number;
  match_id: number | string;
  home: string;
  away: string;
  sport: Sport;
  competition: string;
  kickoff: string;
  market: string;
  selection: string;
  line: number | null;
  label: string;
  odds: number;
  odds_estimated: boolean;
  p: number;
  outcome: LegOutcome;
  strength?: number | null;
  family?: string | null;
  reasons?: string[];
}

export interface CouponOut {
  id: number;
  day: string;
  strategy: string;
  name: string;
  risk: Risk;
  total_odds: number;
  p_hit: number;
  expected_value: number;
  stake_pct: number;
  odds_estimated: boolean;
  rationale: string[];
  status: LegOutcome;
  settled_odds: number | null;
  source: "auto" | "manual";
  legs: LegOut[];
  kind?: "normal" | "mac_kombi" | "tekli";
  strength?: number | null;
  same_match?: boolean;
}

export interface StrategyPerf {
  strategy: string;
  name: string;
  coupons: number;
  settled: number;
  won: number;
  hit_rate: number | null;
  expected_hit_rate: number | null;
  roi_flat: number | null;
  avg_odds: number | null;
}

export interface CalibrationBucket {
  bucket: string;
  n: number;
  predicted: number;
  observed: number;
}

export interface Performance {
  legs?: { by_family: AccRow[]; by_strength: AccRow[] };
  clv?: { n: number; avg: number | null; beat: number | null; same: number | null };
  since: string;
  strategies: StrategyPerf[];
  systems?: SystemPerf[];
  calibration: CalibrationBucket[];
  brier: number | null;
  total_predictions: number;
}

export interface CompetitionOut {
  key: string;
  name: string;
  sport: Sport;
  country: string | null;
}

export interface ParamsVersion {
  version: string;
  active: boolean;
  note: string | null;
  params: Record<string, unknown>;
  created_at: string | null;
}

export interface ApiKeyOut {
  provider: string;
  masked: string;
  enabled: boolean;
  updated_at: string | null;
}

export interface JobRun {
  id: number;
  job: string;
  started_at: string;
  finished_at: string | null;
  ok: boolean | null;
  stats: Record<string, unknown>;
  error: string | null;
}

export interface Meta {
  generated_at: string;
  today: string;
  days: string[];
  model_version: string;
  stats: Record<string, unknown>;
}

export interface SystemRow {
  correct: number;
  probability: number;
  return_min: number;
  return_max: number;
  winning_columns: number;
}

export interface SystemCouponOut {
  id: number;
  day: string;
  key: string;
  name: string;
  target_odds: number;
  sizes: number[];
  legs: LegOut[];
  total_odds: number;
  columns: number;
  expected_return: number;
  p_any_return: number;
  p_profit: number;
  p_all: number;
  max_return: number;
  table: SystemRow[];
  rationale: string[];
  status: "pending" | "won" | "lost" | "partial";
  settled_return: number | null;
}

export interface SystemPerf {
  key: string;
  name: string;
  count: number;
  settled: number;
  any_return: number;
  profit: number;
  roi: number | null;
  expected_roi: number | null;
}

export interface DayData {
  day: string;
  matches: MatchSummary[];
  coupons: CouponOut[];
  systems?: SystemCouponOut[];
  moves?: OddsMove[];
  upsets?: UpsetAlert[];
}

export interface UpsetAlert {
  match_id: string;
  home: string;
  away: string;
  competition: string;
  kickoff: string;
  favorite: string;
  underdog: string;
  fav_odds: number;
  p_market: number;
  p_model: number;
  gap: number;
  signs: string[];
  level: "guclu" | "dikkat";
  hedge: { label: string; odds: number | null; fair: number; p: number } | null;
}

export interface OddsMove {
  match_id: string;
  home: string;
  away: string;
  competition: string;
  kickoff: string;
  key: string;
  label: string;
  open: number;
  now: number;
  change_pts: number;
  model_p: number | null;
  model_agrees: boolean | null;
  snapshots: number;
}

export interface Recommendation {
  label: string;
  market: string;
  selection: string;
  line: number | null;
  family: string;
  odds: number;
  odds_estimated: boolean;
  p: number;
  fair_odds: number;
  strength: number;
  reasons: string[];
  against: string[];
}

// ---- Kasa planları (rolling / piramit)
export interface RollingStep {
  day: string;
  match_id: string;
  home: string;
  away: string;
  competition?: string | null;
  kickoff: string;
  market: string;
  selection: string;
  line: number | null;
  label: string;
  odds: number;
  p: number;
  strength?: number | null;
  reasons: string[];
  outcome: "pending" | "won" | "lost" | "void";
}

export interface RollingRun {
  id: string;
  start: string;
  stake: number;
  status: "active" | "completed" | "busted";
  balance: number;
  banked: number;
  final: number | null;
  steps: RollingStep[];
}

export interface RollingChain {
  key: string;
  name: string;
  bank_frac: number;
  target_steps: number;
  stake: number;
  active: RollingRun | null;
  history: RollingRun[];
  stats: { runs: number; completed: number; staked: number; returned: number; steps_won: number; steps_settled: number };
  projection: { odds: number; p: number; p_complete: number; expected_return: number; p_profit: number; max_return: number };
}

export interface RollingData {
  chains: RollingChain[];
}

// ---- Gün içi planlar (rolling / piramit / paroli)
export interface PlanLeg {
  match_id: string;
  home: string;
  away: string;
  kickoff: string;
  market: string;
  selection: string;
  line: number | null;
  label: string;
  odds: number;
  odds_estimated: boolean;
  p: number;
  strength: number;
  family: string;
  reasons: string[];
  against: string[];
  outcome: "pending" | "won" | "lost" | "void";
}

export interface PlanStep {
  step: number;
  match_id: string;
  home: string;
  away: string;
  competition: string;
  kickoff: string;
  odds: number;
  p: number;
  strength: number;
  estimated: boolean;
  exp: [number, number] | null;
  legs: PlanLeg[];
  outcome: "pending" | "won" | "lost" | "void";
}

export interface DayPlan {
  id: string;
  day: string;
  key: "rolling" | "piramit" | "paroli" | string;
  name: string;
  short: string;
  description: string;
  rules: string[];
  bank_frac: number;
  stake_pct: number;
  confidence: "yuksek" | "orta" | "dusuk";
  confidence_label: string;
  total_odds: number;
  p_complete: number;
  expected_return: number;
  p_profit: number;
  max_return: number;
  ladder: { step: number; on_table: number; banked: number; reach: number }[];
  status: "pending" | "won" | "lost";
  steps_won?: number;
  settled_return?: number;
  steps: PlanStep[];
}

export interface PlanPerformance {
  key: string;
  name: string;
  plans: number;
  settled: number;
  completed: number;
  expected_complete: number | null;
  avg_steps_won: number | null;
  roi: number | null;
}

export interface PlansData {
  day: string;
  today: DayPlan[];
  history: DayPlan[];
  performance: PlanPerformance[];
}

export interface AccRow {
  key: string;
  n: number;
  hit: number;
  expected: number;
}

// ---- Takım ve lig sayfaları
export interface TeamLast {
  date: string;
  venue: "E" | "D";
  opp: string;
  gf: number;
  ga: number;
  ht: string | null;
  res: "G" | "B" | "M";
  competition: string;
}

export interface FormSummary {
  n: number;
  W: number;
  D: number;
  L: number;
  scored: number;
  conceded: number;
  points_avg?: number;
  btts_pct?: number;
  over25_pct?: number;
  clean_sheet_pct?: number;
  corners?: number;
  shots?: number;
}

export interface TeamPage {
  id: string;
  name: string;
  competition_key: string;
  upcoming: { match_id: string; home: string; away: string; kickoff: string; competition: string | null } | null;
  last: TeamLast[];
  trends: {
    over15: number | null;
    over25: number | null;
    over35: number | null;
    btts: number | null;
    clean_sheet: number | null;
    failed_to_score: number | null;
    ht_goals_avg: number | null;
    n: number;
  };
  profile: {
    overall: Record<string, number | null>;
    venue: Record<string, number | null>;
  } | null;
  overall: FormSummary | null;
  home: FormSummary | null;
  away: FormSummary | null;
}

export interface LeagueRow {
  id: string;
  name: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  pts: number;
}

export interface LeagueTrend {
  key: string;
  name: string;
  n: number;
  since: string;
  today: number;
  avg_goals: number;
  over15: number | null;
  over25: number | null;
  over35: number | null;
  btts: number | null;
  home_win: number | null;
  draw: number | null;
  away_win: number | null;
  ht_goals_avg: number | null;
  table: LeagueRow[];
}

export interface Brief {
  day: string;
  lines: string[];
  yesterday: {
    day: string;
    coupons: number;
    settled: number;
    won: number;
    pending: number;
    best: { name: string; odds: number } | null;
    legs_hit: number;
    legs_total: number;
    top_hits: { label: string; home: string; away: string; odds: number }[];
    plans: { short: string; status: string; steps_won: number; steps: number; total_odds: number }[];
  } | null;
}
