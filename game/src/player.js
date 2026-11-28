// The drifter: a first-person body that walks, falls, jumps and climbs one block, and the camera that rides
// on it. Collision is a swept box against the voxel grid, resolved one axis at a time.

export const WIDTH = 0.62;
export const HEIGHT = 1.78;
export const EYE = 1.62;
const HALF = WIDTH / 2;
const GRAVITY = 26;
const JUMP_SPEED = 8.7;
const WALK = 5.4;
const SPRINT = 8.4;
const FALL_LIMIT = -8;

export class Player {
  constructor(world) {
    this.world = world;
    this.x = 0;
    this.y = 0;
    this.z = 0;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.inVoid = false;
    this.bob = 0;
  }

  /** Drops the drifter at a point, looking in a direction (yaw in radians, 0 looks toward -z). */
  placeAt(x, y, z, yaw = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = yaw;
    this.pitch = -0.12;
    this.onGround = false;
    this.inVoid = false;
  }

  /** The eye, with a small walk bob so the camera is not dead. */
  eye() {
    return {
      x: this.x,
      y: this.y + EYE + Math.sin(this.bob) * 0.045,
      z: this.z,
    };
  }

  /** Whether the body's box overlaps a voxel. */
  collides(x, y, z) {
    const e = 1e-4;
    const x0 = Math.floor(x - HALF + e);
    const x1 = Math.floor(x + HALF - e);
    const y0 = Math.floor(y + e);
    const y1 = Math.floor(y + HEIGHT - e);
    const z0 = Math.floor(z - HALF + e);
    const z1 = Math.floor(z + HALF - e);
    for (let yy = y0; yy <= y1; yy++) {
      for (let zz = z0; zz <= z1; zz++) {
        for (let xx = x0; xx <= x1; xx++) {
          if (this.world.solid(xx, yy, zz)) return true;
        }
      }
    }
    return false;
  }

  /** Whether a voxel would intersect the body if it were placed. */
  blocksCell(bx, by, bz) {
    const e = 1e-4;
    return (
      bx + 1 > this.x - HALF + e &&
      bx < this.x + HALF - e &&
      by + 1 > this.y + e &&
      by < this.y + HEIGHT - e &&
      bz + 1 > this.z - HALF + e &&
      bz < this.z + HALF - e
    );
  }

  /** Tries to move along one axis, stepping up onto a single block when the way is blocked. */
  moveAxis(axis, amount) {
    if (amount === 0) return;
    if (axis === 'y') {
      this.y += amount;
      if (this.collides(this.x, this.y, this.z)) {
        this.y -= amount;
        if (amount < 0) this.onGround = true;
        this.vy = 0;
      }
      return;
    }
    this[axis] += amount;
    if (!this.collides(this.x, this.y, this.z)) return;
    this[axis] -= amount;
    if (!this.onGround) return;
    const y0 = this.y;
    // A single block is walkable: lift the body a little at a time until the step clears.
    for (let lift = 0.15; lift <= 1.06; lift += 0.15) {
      this.y = y0 + lift;
      this[axis] += amount;
      if (!this.collides(this.x, this.y, this.z)) {
        this.vy = 0;
        return;
      }
      this[axis] -= amount;
    }
    this.y = y0;
  }

  /** One step of physics and movement. `wish` is the input: forward, strafe, jump, sprint. */
  update(dt, wish) {
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    // yaw 0 looks toward -z, so forward is (sin, -cos) and right is (cos, sin).
    let fx = 0;
    let fz = 0;
    if (wish.forward) {
      fx += sinY * wish.forward;
      fz += -cosY * wish.forward;
    }
    if (wish.strafe) {
      fx += cosY * wish.strafe;
      fz += sinY * wish.strafe;
    }
    const mag = Math.hypot(fx, fz);
    const speed = wish.sprint ? SPRINT : WALK;
    if (mag > 0.0001) {
      this.vx = (fx / mag) * speed;
      this.vz = (fz / mag) * speed;
    } else {
      this.vx = 0;
      this.vz = 0;
    }

    this.vy -= GRAVITY * dt;
    if (this.vy < -42) this.vy = -42;
    if (wish.jump && this.onGround) {
      this.vy = JUMP_SPEED;
      this.onGround = false;
    }

    this.onGround = false;
    this.moveAxis('y', this.vy * dt);
    this.moveAxis('x', this.vx * dt);
    this.moveAxis('z', this.vz * dt);

    const moving = mag > 0.0001 && this.onGround;
    this.bob = moving ? this.bob + dt * (wish.sprint ? 13 : 9) : this.bob * 0.9;

    this.inVoid = this.y < FALL_LIMIT;
  }

  /** Turns the view by a mouse delta in pixels. */
  look(dx, dy, sensitivity = 0.0022) {
    this.yaw += dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
  }
}
