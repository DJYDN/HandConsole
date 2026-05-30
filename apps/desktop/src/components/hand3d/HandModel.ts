/**
 * Loads a real glTF hand model and drives its bones from sensor data.
 *
 * After construction, call `load()` to start loading the GLB.
 * Once loaded, `updatePose()` drives the bones.
 */

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  FINGER_SETS,
  WRIST_BONE,
  type FingerName,
} from "./BoneHierarchy";
import type { HandPose } from "./JointMapper";

const FINGER_NAMES: FingerName[] = ["thumb", "index", "middle", "ring", "pinky"];

export class HandModel {
  readonly scene = new THREE.Group();
  private boneMap = new Map<string, THREE.Bone>();
  /** Resolves once the GLB is loaded and bones are wired */
  loaded: Promise<void>;
  private resolveLoaded!: () => void;

  constructor() {
    this.scene.name = "hand";
    this.loaded = new Promise((resolve) => {
      this.resolveLoaded = resolve;
    });
  }

  /**
   * Start loading the GLB model from the given URL.
   * Typically called once by HandView.
   */
  load(url: string): void {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        this.scene.add(model);

        // Index all bones by name
        model.traverse((child) => {
          if (child instanceof THREE.Bone) {
            this.boneMap.set(child.name, child);
          }
        });

        // Orient model
        this.scene.rotation.x = -Math.PI / 2;
        // Scale up
        this.scene.scale.set(3, 3, 3);

        // Recolor mesh material to skin tone
        model.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material;
            if (Array.isArray(mat)) {
              mat.forEach((m) => { if (m instanceof THREE.MeshStandardMaterial) m.color.setHex(0xf0c8a0); });
            } else if (mat instanceof THREE.MeshStandardMaterial) {
              mat.color.setHex(0xf0c8a0);
            }
          }
        });

        // Verify all required bones exist
        const missing: string[] = [];
        for (const name of [WRIST_BONE, ...this.allBoneNames()]) {
          if (!this.boneMap.has(name)) {
            missing.push(name);
          }
        }
        if (missing.length > 0) {
          console.warn("HandModel: missing bones:", missing);
        }

        this.resolveLoaded();
      },
      undefined,
      (err) => {
        console.error("HandModel: failed to load GLB:", err);
        this.resolveLoaded();
      },
    );
  }

  /** Return every bone name we need */
  private allBoneNames(): string[] {
    const names: string[] = [];
    for (const finger of Object.values(FINGER_SETS)) {
      names.push(finger.mcp, finger.pip, finger.dip);
    }
    return names;
  }

  /** Expose a bone by name (for label positioning, etc.). */
  getBone(name: string): THREE.Bone | undefined {
    return this.boneMap.get(name);
  }

  /** Find the skinned mesh and return its skeleton for bind-pose data. */
  getSkeleton(): THREE.Skeleton | null {
    let result: THREE.Skeleton | null = null;
    this.scene.traverse((child) => {
      if (child instanceof THREE.SkinnedMesh && !result) {
        result = child.skeleton;
      }
    });
    return result;
  }

  /**
   * Apply a hand pose to the model's bones.
   * Safe to call before the model is loaded — it's a no-op.
   */
  updatePose(pose: HandPose): void {
    // Wrist rotation from IMU
    const wrist = this.boneMap.get(WRIST_BONE);
    if (wrist) {
      const [roll, pitch, yaw] = pose.wrist;
      wrist.rotation.set(pitch, yaw, roll);
    }

    // Finger joint angles
    for (let f = 0; f < 5; f++) {
      const finger = FINGER_SETS[FINGER_NAMES[f]];
      const angles = [pose.finger[f].mcp, pose.finger[f].pip, pose.finger[f].dip];

      // MCP — metacarpal bone
      const mcpBone = this.boneMap.get(finger.mcp);
      if (mcpBone) {
        // Preserve existing spread (Y rotation) but set flexion (X rotation)
        mcpBone.rotation.x = -angles[0];
      }

      // PIP — proximal bone
      const pipBone = this.boneMap.get(finger.pip);
      if (pipBone) {
        pipBone.rotation.x = -angles[1];
      }

      // DIP — intermediate bone
      const dipBone = this.boneMap.get(finger.dip);
      if (dipBone) {
        dipBone.rotation.x = -angles[2];
      }
    }
  }
}
