/** Matching pairs of clay posts along a straight path. */
import { Mesh3D } from '@pixi/3d';
import type { Container3D } from '@pixi/3d';

import { clayMaterial } from '../shared/theme/clay';
import { clayGeometry, roundedBox } from '../shared/theme/shapes';

export function createAvenue(parent: Container3D): void {
  const post = roundedBox(0.85, 1.6, 0.85, 0.12);
  const cap = clayGeometry('sphere');
  const step = roundedBox(4, 0.12, 2.6, 0.06);

  for (let z = 9; z >= -30; z -= 3) {
    new Mesh3D({ parent, geometry: step, material: clayMaterial('paleSky'), position: { x: 0, y: 0.06, z } });
    for (const x of [-3, 3]) {
      new Mesh3D({ parent, geometry: post, material: clayMaterial('white'), position: { x, y: 0.8, z } });
      const material = clayMaterial(x < 0 ? 'pink' : 'purple');

      new Mesh3D({ parent, geometry: cap, material, position: { x, y: 2, z } });
    }
  }
}
