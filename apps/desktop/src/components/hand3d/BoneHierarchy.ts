/**
 * Bone name mappings for the Unity XR Hands GLB model.
 *
 * Bone hierarchy (RightHand):
 *   R_Wrist
 *   ├── R_ThumbMetacarpal → R_ThumbProximal → R_ThumbDistal → R_ThumbTip
 *   ├── R_IndexMetacarpal → R_IndexProximal → R_IndexIntermediate → R_IndexDistal → R_IndexTip
 *   ├── R_MiddleMetacarpal → R_MiddleProximal → R_MiddleIntermediate → R_MiddleDistal → R_MiddleTip
 *   ├── R_RingMetacarpal → R_RingProximal → R_RingIntermediate → R_RingDistal → R_RingTip
 *   └── R_LittleMetacarpal → R_LittleProximal → R_LittleIntermediate → R_LittleDistal → R_LittleTip
 *
 * Joint assignment (per finger):
 *   Metacarpal  = MCP (base joint, main sensor angle)
 *   Proximal    = PIP (middle joint, MCP × ratio)
 *   Intermediate= DIP (distal joint, PIP × ratio)
 *   Distal / Tip = follow (no additional rotation)
 */

export type FingerName = "thumb" | "index" | "middle" | "ring" | "pinky";

export interface FingerBoneSet {
  /** Metacarpal / MCP joint — receives the main sensor angle */
  mcp: string;
  /** Proximal / PIP joint — receives MCP × pip_ratio */
  pip: string;
  /** Intermediate / DIP joint — receives PIP × dip_ratio */
  dip: string;
}

export const FINGER_SETS: Record<FingerName, FingerBoneSet> = {
  thumb: {
    mcp: "R_ThumbMetacarpal",
    pip: "R_ThumbProximal",
    dip: "R_ThumbDistal",
  },
  index: {
    mcp: "R_IndexMetacarpal",
    pip: "R_IndexProximal",
    dip: "R_IndexIntermediate",
  },
  middle: {
    mcp: "R_MiddleMetacarpal",
    pip: "R_MiddleProximal",
    dip: "R_MiddleIntermediate",
  },
  ring: {
    mcp: "R_RingMetacarpal",
    pip: "R_RingProximal",
    dip: "R_RingIntermediate",
  },
  pinky: {
    mcp: "R_LittleMetacarpal",
    pip: "R_LittleProximal",
    dip: "R_LittleIntermediate",
  },
};

export const WRIST_BONE = "R_Wrist";

export const FINGER_NAMES: FingerName[] = ["thumb", "index", "middle", "ring", "pinky"];

export const FINGER_COLORS: Record<FingerName, number> = {
  thumb: 0xff6b35,
  index: 0x3ba4ff,
  middle: 0x42c97a,
  ring: 0xffb020,
  pinky: 0xc084fc,
};
