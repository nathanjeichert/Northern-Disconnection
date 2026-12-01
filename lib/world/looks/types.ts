/*
  What a look contributes to the world's shaders. The passes themselves —
  geometry, the terrain function, the redwood silhouette, the camera — are
  shared (../shaders.ts); a look only says how things are inked.

  Each string is GLSL dropped into a fixed place:

    common   helper functions every pass can call. Must define
               vec3 atmosphere(vec3 col, vec3 wp, vec3 toEye, float dist)
               vec3 finish(vec3 col)
    terrain  body of the ground shader. In scope: q, g (smooth height),
             h (detailed height), wet, grad / gradG / gradL (slopes of the
             detailed, smooth and broad shapes), toEye, dist, V, grove.
             Must leave the result in `vec3 col`.
    sky      body of the sky shader. In scope: dir, el, az, hc (horizon
             colour that way), and the sun's frame: r (angular distance in
             disc radii), a (angle round it), sp2 (position on the disc),
             aa (one pixel, in r). Must leave the result in `vec3 col`.
    tree     body of the redwood shader. In scope: inside, along, over,
             crownT, isBough, toEye, dist, sunSide, facing, litAmt.
             Must leave the result in `vec3 col`.
*/
export interface LookShading {
  common: string
  terrain: string
  sky: string
  tree: string
}
