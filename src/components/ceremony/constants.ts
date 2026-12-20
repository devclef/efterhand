// Feature: 05-reveal-ceremony
//
// Every value the requirements leave to the design, in one module. Nothing here
// is computed from data; these are all plain literals. Property 14 imports this
// module and checks that rendered timings equal these values.
//
// This module must contain no import statement.

// --- Stage motion (ms) ---
export const STAGE_FADE_MS = 400;
export const CALM_FADE_MS = 120; // R11.2: at most 150

// --- Seal_Break (R6) ---
export const SEAL_HOLD_MS = 1500; // R6.2: press and hold this long to break
export const SEAL_SETTLE_MS = 300; // R6.4: cracks recede on early release
export const SEAL_SHORT_MS = 450; // R6.3: the button's non-gesture version
export const SEAL_SPLIT_MS = 520; // the two seal halves fall apart
export const HOLD_PROGRESS_SEGMENTS = 12; // spec 09 P8.2: the hold ring, one segment per k/12 of SEAL_HOLD_MS
export const FLAP_LIFT_MS = 450;
export const LETTER_SLIDE_MS = 600;
export const FLAKE_COUNT = 14;

// --- Figures (R14.7, R14.8, R18.5) (spec 07 task 6) ---
export const FIG_FADE_MS = 450;
export const FIG_STAGGER_MS = 60; // at most 100 (R14.7)
export const FIG_START_DELAY_MS = 30;
export const MAX_FIGURES = 6; // equals the spec 06 MAX_FIGURES; constants.test.ts checks it
export const FIG_TOTAL_MS = 750; // FIG_FADE_MS + FIG_STAGGER_MS * (MAX_FIGURES - 1)
export const FIG_CLOCK_MS = 780; // FIG_START_DELAY_MS + FIG_TOTAL_MS: the column clock, any count

// --- Figure_Entry values (spec 07 R14.3 item 3, R14.12) ---
// The then and now values share this size and weight, so neither reads as the
// main figure. Set inline by the reveal components (FigureEntry, ReceiptCard).
export const FIG_VALUE_SIZE = "clamp(2.5rem, 6vw, 4.5rem)";

// --- Easing ---
export const EASE_STANDARD = "cubic-bezier(0.2, 0, 0, 1)";
export const EASE_STAMP = "cubic-bezier(0.3, 0, 0.2, 1)";
export const EASE_LINEAR = "linear";

// --- Low-power probe (R13.6) ---
export const LOW_POWER_CORES = 4;
export const LOW_POWER_FRAME_MS = 24;
export const LOW_POWER_PROBE_MS = 1000;

// --- Recall_Scale (R4) ---
export const SCALE_MIN_EXP = -2; // 0.01
export const SCALE_MAX_EXP = 5; // 100,000
export const SCALE_SIG_FIGS = 3;
export const ZOOM_DWELL_MS = 450;
export const ZOOM_DWELL_SLOP_PX = 4;
export const ZOOM_MAX_LEVEL = 2; // 0 whole track, 1 one decade, 2 one tenth of a decade
export const ZOOM_OUT_EDGE_PX = 16;
export const MARKER_HIT_PX = 44;

// --- Number_Line (R12.2) ---
export const LINE_PAD_SPAN_FRACTION = 0.25;
export const LINE_PAD_VALUE_FRACTION = 0.05;
export const LINE_PAD_ZERO = 1; // in the figure's unit, only when then = now = 0

// --- Neutrality (R10.3) ---
export const POSITION_PROPERTIES = ["--pos-mark", "--pos-then", "--pos-now"] as const;

// --- Layout (R5.15 to R5.18, R6.14, R8.1, R14.1) (spec 07) ---
export const SCENE_BREAKPOINT_PX = 900; // the one R14.1 breakpoint
export const TOP_BAR_MAX_PX = 96; // at 360 x 640 (measured 65.2, or 80.0 with a two-line notice)
export const SOIL_TOP_WIDE_VH = 74;
export const SOIL_TOP_NARROW_VH = 69;
export const SOIL_BAND_WIDE_VH = 14; // 112 px at 1280 x 800
export const SOIL_BAND_NARROW_VH = 8; // 51.2 px at 360 x 640
export const SCENE_FRAME_MAX_PX = 1440; // Scene_Frame width is min(100vw, 1440px) (R8.14)
export const GHOST_X_IN_FRAME = 0.72; // Ghost_Box centre and light x, share of the Scene_Frame, every Stage (R5.16, R6.17)
export const GHOST_X_NARROW = 0.5; // share of the window below 900 px
export const GHOST_WIDE = "min(50vh, 560px)"; // Ghost_Box width at or above 900 px (R5.15)
export const GHOST_NARROW = "min(26vh, 170px)";
export const GHOST_HEIGHT_RATIO = 1.2; // Ghost_Box height / width
export const CONTENT_COLUMN_MAX = "min(34rem, 46vw)"; // R5.18
export const GHOST_RISEN_WIDE = -0.07; // translateY, share of ghost height
export const GHOST_RISEN_NARROW = -0.03;
export const GHOST_HANDED = -0.12;
export const NARROW_GHOST_SCALE = 0.8; // R10.15

export const HELD_LEFT = 0.18;
export const HELD_WIDTH = 0.64;
export const HELD_TOP_WIDE = 0.48;
export const HELD_TOP_NARROW = 0.47;
export const ENVELOPE_ASPECT_WIDE = 1.45;
export const ENVELOPE_ASPECT_NARROW = 1.3;
export const ENVELOPE_FRONT_MIN_PX = 12; // R8.12
export const SEAL_WIDTH_WIDE = 0.27; // share of envelope width
export const SEAL_WIDTH_NARROW = 0.32;
export const SEAL_HIT_MIN_PX = 60; // before scale; at least 48 at 0.8 (R10.16)
export const GHOST_LIFT_MS = 400; // R10.7: the Ghost lifts to the handed pose
export const ENVELOPE_TURN_AT_MS = 400; // R10.8: the turn starts once the Ghost lifts
export const ENVELOPE_TURN_MS = 520; // R10.8: the turn ends by 920 ms, inside 1,200 ms
export const PICKUP_MOVE_MS = 600; // R10.15: the narrow scene lift and pit scale
// --- Focus after "See the numbers" (spec 08, R2.2) ---
export const FOCUS_SCROLL_CHECK_MS = 900; // one re-check of the Figures_Heading position
export const COLUMN_GAP_UNDER_SOIL_PX = 4;
export const DUST_CEILING_GAP_PX = 8; // R6.16
// --- Reveal layout (spec 08, R3) ---
export const REVEAL_SIDE_BY_SIDE_PX = 1200; // the R3.1 breakpoint for letter beside figures
export const LETTER_TEXT_MAX_EM = 34; // Letter_Text max-width
export const LETTER_NARROW_PX = 600; // below this, tighter Letter_Block and paper padding
// --- Hero after the First_Step (spec 08, R8) ---
export const HERO_SETTLE_MS = 240; // opacity only, at most 400 (R8.3)
export const HERO_AFTER_WIDE = "clamp(1.75rem, 2.6vw, 2.25rem)"; // at or above 900 px (R8.1)
export const HERO_AFTER_NARROW = "clamp(1.375rem, 5vw, 1.75rem)"; // below 900 px (R8.1)
export const NARROW_HANDED_LIFT_VH = 18; // below 900 px in recall, marks and seal (R8.2)
// --- Soil_Canvas (R6.3, R6.5) (spec 07) ---
export const DUST_MAX_PARTICLES = 36;
export const DUST_MAX_FPS = 30;
export const EDGE_BAND_PX = 14; // R6.3: the soil's top-edge jag stays inside this band
export const LIGHT_MAX_LUMINANCE_CHANGE_PER_S = 0.1;
export const SOIL_SEED = 0x07a11e;
export const DUST_SEED = 0x077149; // SOIL_SEED ^ 0xd057, the dust stream
export const CLOD_SEED = 0x076013; // SOIL_SEED ^ 0xc10d, the clod stream
export const CLOD_COUNT = 16;
export const CLOD_LIFE_MS = 1600;
export const CLOD_GRAVITY_PX_S2 = 620;
export const SOIL_DPR_MAX = 2;
export const SOIL_RESIZE_DEBOUNCE_MS = 150;
export const DUST_SPREAD = 0.2; // share of width either side of the light

// --- Landing light (R7.1, R6.10) (spec 07) ---
export const LANDING_LIGHT_AT_MS = 250;
export const LIGHT_FADE_MS = 900;
export const LIGHT_MOVE_MS = 1100;
// The light is clipped to its top half plus this gap, so it shows nothing below the Soil line (scene.module.css .light).
export const LIGHT_CLIP_GAP_PX = 12;

// --- Light_Shaft and paper creases (spec 09 L7, L8) ---
// The shaft lights the top edge of the paper and the dark around it. Below
// 600 px the lit band above the paper is at most this tall (px).
export const SHAFT_PHONE_BAND_MAX_PX = 80;
// Two horizontal creases across the paper, as shares of its height (1/3, 2/3).
export const CREASE_POSITIONS = [1 / 3, 2 / 3] as const;

// --- Emergence (R9.5, R9.6, R18.2, R18.8) (spec 07) ---
export const SHAKE_AT_MS = 750;
export const SHAKE_MS = 500;
export const SHAKE_PX = 2;
export const RISE_AT_MS = 900;
export const RISE_MS = 1500;
export const EASE_RISE = "cubic-bezier(0.16, 0.84, 0.3, 1)";

// --- Idle_Bob and eyes (R5.5, R5.10, R5.11, R18.10) (spec 07) ---
export const BOB_PX = 3;
export const BOB_PERIOD_MS = 3600;
export const EYE_MAX_OFFSET = 5; // SVG units, length of the offset
export const EYE_MAX_X = 5;
export const EYE_MAX_Y = 4;
export const EYE_FOLLOW_RADIUS_PX = 320;
export const EYE_TRANSITION_MS = 120;

// --- Break and letter (R12.6, R12.7, R18.4) (spec 07 task 5) ---
export const GHOST_LEAVE_MS = 1100;
// The Ghost is removed at animationend (ghostLeave). This timer is only the
// safety net for an exit whose animationend never fires. It is longer than
// GHOST_LEAVE_MS (spec 07 A11, issue #253).
export const GHOST_EXIT_FALLBACK_MS = 1400;
export const GHOST_FADE_MS = 900;
export const EASE_LEAVE = "cubic-bezier(0.4, 0, 0.6, 1)";
export const FLAP_AT_MS = 250;
export const LETTER_SLIDE_AT_MS = 550;
export const UNFOLD_AT_MS = 1150;
export const UNFOLD_MS = 520;
export const REVEAL_DIM_OPACITY = 0.18;
export const REVEAL_DIM_MS = 500;

// --- Number_Line labels (spec 08, R5) (spec 08 task 2) ---
export const LINE_LABEL_GAP_PX = 12; // least gap between two labels in one row (spec 21 R8.2)
export const LINE_LABEL_MAX_PX = 200; // widest label; the answer value wraps inside it
export const LINE_MIN_PX = 240; // the narrowest Number_Line the label domain covers
export const LINE_LABEL_ROW_EM = 2.6; // row pitch, so a two-line answer label fits in one row
export const LINE_LABEL_ROWS = 3; // always reserved, whatever the positions
export const LINE_LABEL_TOP_REM = 1.25; // the first row sits below the lower pin
export const LABEL_CHAR_PX = 8; // estimate per character at 0.8rem, before measuring

// --- R6 ticks (spec 08, the marks card and the tick labels) ---
export const TICK_GAP_PX = 4; // smallest gap between two tick label boxes
export const TICK_LABEL_GAP_PX = 4; // a Number_Line tick ends this far above its own label row (spec 10 X1.1)
export const TRACK_MIN_PX = 260; // track width used before measurement
export const TICK_CHAR_PX = 7.5; // estimated width of one tick label character at 0.75rem

// --- R12 footer (spec 08 task 11) ---
export const FOOTER_MAX_PX = 64; // the footer is at most this tall, so it stays clear of the Soil strip

// --- Marks card scales (spec 09 A9) ---
export const MARKS_SCALE_GAP_PX = 32; // least space between two Recall_Scale rows

// --- Phone layout (spec 09 Group P, P5 and P2) ---
// Every value below applies while the viewport is narrower than PHONE_BELOW_PX.
// scene.module.css repeats the breakpoint (599.98px, the largest width under 600)
// and the bar height; scene-shell.test.tsx checks the two.
export const PHONE_BELOW_PX = 600;
export const COMPACT_TOP_BAR_PX = 56; // P5.1: the Compact_Top_Bar is at most this tall
export const DEAD_SPACE_MAX_PX = 64; // P2.1: no gap between blocks above this before the First_Step
export const TOUCH_TARGET_MIN_PX = 44; // P8.4: the smallest side of a touch target

// --- Step_Indicator and Compact_Ghost (spec 09 C2, P4.2) ---
export const PERSONA_STEPS = 4; // Testify, Break the seal, Read, See the receipts
export const COMPACT_GHOST_MAX_PX = 120; // P4.2: the Compact_Ghost is at most this tall below 600 px
// The Compact_Ghost is the Ghost_Box scaled by this transform below 600 px. The
// narrow Ghost_Box is at most 170 px wide and 1.2 times as tall, so
// 170 * 1.2 * 0.58 = 118.3 px tall at the widest narrow box (under 120 px).
export const COMPACT_GHOST_SCALE = 0.58;
// The seal's hit square before the Compact_Ghost scale. ceil(44 / 0.58) = 76, so
// the square is 44 px on screen (P8.4, the 44x44 seal target).
export const COMPACT_SEAL_HIT_PX = 76;

// --- Break the seal, the Seal_Group at the Ghost (spec 10 C6.3, C6.1, C6.10) ---
// The one Seal_Group (hint, Seal_Button, Skip_Link) sits SEAL_GROUP_GAP_PX
// outside the Ghost_Body_Box edge facing the Content_Column, centred on the
// WaxSeal, at 900 px and wider (C6.3). scene.module.css reads --seal-group-gap;
// constants-css.test.ts checks the two agree.
export const SEAL_GROUP_GAP_PX = 20; // C6.3: at most 24
// The Seal_Group's own width at 900 px and wider. Repeated in scene.module.css.
export const SEAL_GROUP_WIDTH = "14rem"; // C6.3
// The Content_Column cap in `marks` and `seal` at 900 px and wider: narrower
// than the pre-reveal column, so the Seal_Group fits between it and the Ghost.
export const MARKS_COLUMN_MAX = "min(28rem, 40vw)"; // C6.3
// The pressable seal on the turned Envelope's flap (C6.1). The back face's own
// drawn WaxSeal centres at 50 % x 55.3 % of the Envelope box. scene.module.css
// repeats these two numbers.
export const SEAL_ON_FLAP_LEFT_PCT = 50; // C6.1
export const SEAL_ON_FLAP_TOP_PCT = 55.3; // C6.1
// The Break the seal wax width (U8.1, U8.2), used on the held Envelope and in
// the Content_Column. It was 28 % of the Envelope and 6.5rem (C6.1) before;
// scene/tokens.css holds --break-seal-d with this same value.
export const BREAK_SEAL_D = "clamp(120px, 12vw, 160px)"; // U8.1, U8.2
// A displayed answer (Answer_List and Author_Testimony) is clamped to this many
// lines until the reader asks for the full text (spec 11 P4.2).
export const ANSWER_CLAMP_LINES_LETTER = 2; // P4.2

// --- Ghost size and sink (spec 09 P4.2, D1) ---
export const GHOST_SIZE_FULL = "full";
export const GHOST_SIZE_COMPACT = "compact"; // the Compact_Ghost, at both Phone_Sizes after the First_Step
export const GHOST_SINK_MS = 900; // the sink on a stored seal, transform only (D1)
export const EASE_SINK = "cubic-bezier(0.4, 0, 0.6, 1)";
// The settled, sunk pose: the Ghost below the Soil, where the rise starts. Calm and reduced motion show it at once.
export const GHOST_SUNK_TRANSLATE = "translateY(105%)";
