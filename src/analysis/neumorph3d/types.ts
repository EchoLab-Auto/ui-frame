/** 参考渲染器共用的小类型（放这里，避免各模块互相 import 造成环）。 */

/** 三维向量（世界坐标：x 右、y 下、z 朝观察者） */
export interface Vec3 {
  x: number
  y: number
  z: number
}

/** 二维点/向量 */
export interface Vec2 {
  x: number
  y: number
}

/** 归一化 */
export function normalize(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1
  return { x: v.x / len, y: v.y / len, z: v.z / len }
}

/** 点积 */
export function dot(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

/** 叉积 */
export function cross(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  }
}
