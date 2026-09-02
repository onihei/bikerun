/** 路面の幅（メートル） */
export const ROAD_WIDTH = 4.4
/** 自転車のワールド z 位置（ワールドが自転車へ向かって流れる） */
export const PLAYER_Z = 0
/** 衝突判定に使う自転車の前後半長。見た目のホイールベースより短くして寛容にする */
export const BIKE_HALF_LEN = 0.45
/** 接地点から胴体中心までの高さ。コイン取得判定に使う */
export const BIKE_BODY_Y = 0.55

export const GRAVITY = 24
/** タップ時の初速（バニーホップ） */
export const HOP_VY = 7.2
/**
 * 空中での2回目のタップでダブルジャンプ（1ジャンプにつき1回、いつでも可）。
 * 鉛直速度を max(DOUBLE_VY - g*tau, DOUBLE_MIN_VY) に引き上げる。
 * 早いほど高く飛び（壁向き）、遅いと低めの追加ホップになって距離が伸びる
 */
export const DOUBLE_VY = 10.2
export const DOUBLE_MIN_VY = 4.5
/** 帯の位置やコース設計に使う、2回目タップの基準タイミング */
export const DOUBLE_TAU_REF = 0.1
/** コース設計の下限: 2回目がこのくらい遅れても壁を越えられるようにする */
export const DOUBLE_TAU_LATE = 0.18
/** 天井の高さ。1回ジャンプの頭（BIKE_TOP）は当たらず、ダブルは当たる */
export const ROOF_HEIGHT = 2.85
/** 接地点からライダーの頭までの高さ（天井との衝突判定用。見た目より少し低く寛容に） */
export const BIKE_TOP = 1.55
export const RAMP_LENGTH = 4
export const RAMP_HEIGHT = 1.0
/** ジャンプ台のリップを抜けたときの自動打ち上げ初速 = BASE + speed * PER_SPEED */
export const RAMP_VY_BASE = 8.5
export const RAMP_VY_PER_SPEED = 0.1
/** リップ直前でタップしたときの追加初速 */
export const LIP_BONUS_VY = 2.6
/** リップ手前この秒数ぶんの区間でタップすると BIG AIR */
export const LIP_WINDOW_SEC = 0.14
/** バックフリップ1回転にかかる秒数 */
export const FLIP_DURATION = 0.5
/** 着地時に許容される回転のズレ（ラジアン） */
export const FLIP_TOLERANCE = 1.0

export const BASE_SPEED = 12
export const MAX_SPEED = 32
/** speed = BASE + (MAX-BASE) * (1 - exp(-traveled / SPEED_RAMP)) */
export const SPEED_RAMP = 1300
/** difficulty = min(1, traveled / DIFFICULTY_LENGTH) */
export const DIFFICULTY_LENGTH = 2400
/** PERFECT 直後の加速倍率と持続秒数 */
export const BOOST_MULT = 0.18
export const BOOST_DURATION = 1.4

export const SPAWN_START = 40
export const SPAWN_HORIZON = 160
export const DESPAWN_BEHIND = 25
export const ZONE_LENGTH = 500

/** PERFECT 判定の許容幅 = MIN + speed * SEC（メートル） */
export const PERFECT_TOL_SEC = 0.08
export const PERFECT_TOL_MIN = 0.3
/** 穴の縁はこの幅だけ「地面」扱い（寛容さ） */
export const PIT_MARGIN = 0.3
/** ハードル天面とのクリアランスがこれ未満なら CLOSE ボーナス */
export const CLOSE_CLEARANCE = 0.22
/** 着地直前この秒数以内のタップは着地後に自動ジャンプ */
export const JUMP_BUFFER_SEC = 0.09
/** 路面より下に落ちてこの高さでクラッシュ */
export const FALL_CRASH_Y = -0.6
/** 穴の向こう岸に着くとき、縁からこの深さまでなら路面に引き上げて着地扱い */
export const EDGE_SNAP = 0.12

export const PERFECT_SCORE = 50
export const PERFECT_COMBO_BONUS = 25
export const PERFECT_COMBO_CAP = 10
export const GOOD_SCORE = 10
export const CLOSE_SCORE = 30
export const COIN_SCORE = 10
export const FLIP_SCORE = 100
export const BIG_AIR_SCORE = 30
export const COIN_RANGE_X = 0.8
export const COIN_RANGE_Y = 0.8

/** 固定ステップ物理（可変フレームでも判定が安定する） */
export const PHYSICS_STEP = 1 / 120
