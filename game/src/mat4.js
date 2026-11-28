// Column-major 4x4 matrix helpers (the layout WebGL's uniformMatrix4fv wants), written by hand so the
// game needs nothing vendored. Only what the renderer and the camera use.

/** out = a projective matrix: fovy in radians, aspect width/height. */
export function perspective(out, fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const nf = 1 / (near - far);
  out[0] = f / aspect;
  out[1] = 0;
  out[2] = 0;
  out[3] = 0;
  out[4] = 0;
  out[5] = f;
  out[6] = 0;
  out[7] = 0;
  out[8] = 0;
  out[9] = 0;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[12] = 0;
  out[13] = 0;
  out[14] = 2 * far * near * nf;
  out[15] = 0;
  return out;
}

/** out = a view matrix for an eye at (x,y,z) turned by yaw (about Y) and pitch (about X). */
export function viewFromEye(out, x, y, z, yaw, pitch) {
  const cp = Math.cos(pitch);
  const fx = Math.sin(yaw) * cp;
  const fy = Math.sin(pitch);
  const fz = -Math.cos(yaw) * cp;
  // right = normalize(cross(forward, worldUp)) with worldUp = (0,1,0)
  const rx = Math.cos(yaw);
  const ry = 0;
  const rz = Math.sin(yaw);
  // up = cross(right, forward)
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;
  out[0] = rx;
  out[1] = ux;
  out[2] = -fx;
  out[3] = 0;
  out[4] = ry;
  out[5] = uy;
  out[6] = -fy;
  out[7] = 0;
  out[8] = rz;
  out[9] = uz;
  out[10] = -fz;
  out[11] = 0;
  out[12] = -(rx * x + ry * y + rz * z);
  out[13] = -(ux * x + uy * y + uz * z);
  out[14] = fx * x + fy * y + fz * z;
  out[15] = 1;
  return out;
}

/** The eye-space forward/right/up unit vectors a camera with this yaw and pitch looks along. */
export function cameraBasis(yaw, pitch) {
  const cp = Math.cos(pitch);
  return {
    forward: [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp],
    right: [Math.cos(yaw), 0, Math.sin(yaw)],
    up: [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)],
  };
}
