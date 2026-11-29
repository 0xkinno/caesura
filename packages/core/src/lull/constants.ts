/**
 * Every threshold of the turn-taking engine lives here, named, and is covered by tests.
 * Nothing in this file is tuned per recording.
 */
export const SAMPLE_RATE = 16_000
export const WIN_MS = 30
export const WIN_SAMPLES = (SAMPLE_RATE * WIN_MS) / 1000 // 480

/** A window is voiced when its level is this far above the tracked noise floor. */
export const SPEECH_OVER_FLOOR_DB = 9
/** The noise floor follows the quietest recent level: it falls instantly and rises this slowly. */
export const FLOOR_RISE_DB_PER_S = 0.5
export const FLOOR_INITIAL_DB = -60
/** Windows at the start of a stream used only to learn the floor. */
export const WARMUP_WINDOWS = 10
/** Digital silence is clamped here so log10 never sees zero. */
export const MIN_DB = -96
/** Voiced consecutive windows needed to open a speech segment. */
export const OPEN_WINDOWS = 3
/**
 * Consecutive voiced windows that hide a shown card. Two, not one: tapping the glasses makes a click the
 * microphone hears, and a single window of it must not hide the wearer's own screen. Still well inside 250 ms.
 */
export const COLLAPSE_WINDOWS = 2
/** Silence needed to close a speech segment. */
export const HANGOVER_MS = 200
/** Zero-crossing rate range of voiced speech at 16 kHz. */
export const ZCR_MIN = 0.02
export const ZCR_MAX = 0.35
/** A segment longer than this is treated as a stuck noise floor and the floor is re-learned. */
export const STUCK_SEGMENT_MS = 45_000
/** ...and only when its level barely moves. Speech swings by far more than this; a fan does not. */
export const STUCK_RANGE_DB = 3

export const TALKING_MIN_SEGMENTS = 2
export const TALKING_WINDOW_MS = 20_000
export const TALKING_MIN_SPEECH_MS = 3_000
export const TALKING_SPEECH_LOOKBACK_MS = 30_000
export const END_OF_CONVERSATION_MS = 8_000

export const LULL_START_MS = 1_600
export const LULL_MIN_MS = 1_200
export const LULL_MAX_MS = 2_400
export const LULL_GAP_MULTIPLIER = 2.5
export const LULL_PERCENTILE = 0.75
export const MIN_GAPS_FOR_MODEL = 4
export const MAX_GAPS_KEPT = 40
/** A gap longer than this is a pause between topics, not a turn gap, and is not learned. */
export const MAX_TURN_GAP_MS = 4_000
export const UNKNOWN_ROLE_PENALTY_MS = 300

export const CARDS_PER_LULL = 1
export const CARDS_PER_10_MIN = 3
export const BUDGET_WINDOW_MS = 10 * 60_000

/** Universal turn gap, Stivers et al. 2009 (PNAS). Used only for documentation and tests. */
export const UNIVERSAL_TURN_GAP_MS = 200
