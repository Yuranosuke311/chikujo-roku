/**
 * Three.js（ES モジュール版）を読み込み、既存のスクリプトから使えるよう window に置く。
 * モジュールは DOMContentLoaded より前に実行されるので、app.js の初期化に間に合う。
 */
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { GroundedSkybox } from "three/addons/objects/GroundedSkybox.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

window.THREE = THREE;
window.THREE_ADDONS = { HDRLoader, GroundedSkybox, EffectComposer, RenderPass, GTAOPass, OutputPass };
