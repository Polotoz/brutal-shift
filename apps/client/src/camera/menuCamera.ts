import type { MapDefinition } from '@brutal-shift/shared'
import { CatmullRomCurve3, Vector3, type PerspectiveCamera } from 'three'

const LOOP_SECONDS = 110

/** Slow flight along the closed path defined by the map. */
export class MenuCamera {
  private readonly path: CatmullRomCurve3
  private readonly targets: CatmullRomCurve3
  private readonly point = new Vector3()

  constructor({ menuCamera }: MapDefinition) {
    const curve = (points: Vector3[]) => new CatmullRomCurve3(points, true, 'centripetal')
    this.path = curve(menuCamera.map((k) => new Vector3(...k.position)))
    this.targets = curve(menuCamera.map((k) => new Vector3(...k.target)))
  }

  update(camera: PerspectiveCamera, seconds: number): void {
    const t = (seconds / LOOP_SECONDS) % 1
    this.path.getPoint(t, camera.position)
    camera.lookAt(this.targets.getPoint(t, this.point))
  }
}
