// A first-person body in a block world: a 0.6 x 1.78 box, one block of jump, sprint, and swept
// axis-by-axis collision against the voxel grid. Position is at the feet.

const RADIUS = 0.3;
const HEIGHT = 1.78;
const EYE = 1.62;
const WALK = 5.2;
const SPRINT = 8.0;
const ACCEL = 34;
const GRAVITY = 28;
const JUMP = 8.7;
const EPS = 0.0008;

export class Player {
  constructor(world) {
    this.world = world;
    this.x = 0;
    this.y = 30;
    this.z = 0;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.yaw = Math.PI;
    this.pitch = -0.12;
    this.onGround = false;
    this.walkPhase = 0;
  }

  spawn(point) {
    const p = point ?? this.world.spawnPoint();
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.yaw = Math.PI * 0.78;
    this.pitch = -0.15;
    this.onGround = false;
  }

  eye() {
    return { x: this.x, y: this.y + EYE, z: this.z };
  }

  forward() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch = Math.max(-1.52, Math.min(1.52, this.pitch - dy * 0.0022));
  }

  update(dt, input) {
    const forward = input.key('KeyW') - input.key('KeyS');
    const strafe = input.key('KeyD') - input.key('KeyA');
    const sprint = input.key('ShiftLeft') || input.key('ShiftRight');
    const speed = sprint ? SPRINT : WALK;

    let wishX = 0;
    let wishZ = 0;
    if (forward !== 0 || strafe !== 0) {
      const sin = Math.sin(this.yaw);
      const cos = Math.cos(this.yaw);
      const fx = -sin;
      const fz = -cos;
      const rx = cos;
      const rz = -sin;
      wishX = fx * forward + rx * strafe;
      wishZ = fz * forward + rz * strafe;
      const len = Math.hypot(wishX, wishZ) || 1;
      wishX = (wishX / len) * speed;
      wishZ = (wishZ / len) * speed;
    }

    const blend = Math.min(1, ACCEL * dt * 0.14);
    this.vx += (wishX - this.vx) * blend;
    this.vz += (wishZ - this.vz) * blend;

    if (input.jumpHeld() && this.onGround) {
      this.vy = JUMP;
      this.onGround = false;
    }

    this.vy = Math.max(-42, this.vy - GRAVITY * dt);

    this.onGround = false;
    this.moveAxis('y', this.vy * dt);
    this.moveAxis('x', this.vx * dt);
    this.moveAxis('z', this.vz * dt);

    const horizontal = Math.hypot(this.vx, this.vz);
    this.walkPhase += dt * horizontal * 1.6;
    if (this.onGround && Math.abs(this.vy) < 0.001) this.vy = 0;
  }

  moveAxis(axis, amount) {
    if (amount === 0) return;
    this[axis] += amount;
    const minX = this.x - RADIUS;
    const maxX = this.x + RADIUS;
    const minY = this.y;
    const maxY = this.y + HEIGHT;
    const minZ = this.z - RADIUS;
    const maxZ = this.z + RADIUS;
    const x0 = Math.floor(minX);
    const x1 = Math.floor(maxX);
    const y0 = Math.floor(minY);
    const y1 = Math.floor(maxY);
    const z0 = Math.floor(minZ);
    const z1 = Math.floor(maxZ);
    let resolved = this[axis];
    let hit = false;

    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (!this.world.isSolid(x, y, z)) continue;
          if (axis === 'y') {
            if (amount < 0) {
              resolved = Math.max(resolved, y + 1 + EPS);
              hit = true;
            } else {
              resolved = Math.min(resolved, y - HEIGHT - EPS);
              hit = true;
            }
          } else if (axis === 'x') {
            if (amount > 0) resolved = Math.min(resolved, x - RADIUS - EPS);
            else resolved = Math.max(resolved, x + 1 + RADIUS + EPS);
            hit = true;
          } else if (amount > 0) {
            resolved = Math.min(resolved, z - RADIUS - EPS);
            hit = true;
          } else {
            resolved = Math.max(resolved, z + 1 + RADIUS + EPS);
            hit = true;
          }
        }
      }
    }

    this[axis] = resolved;
    if (axis === 'y') {
      if (hit && amount < 0) {
        this.onGround = true;
        this.vy = 0;
      } else if (hit && amount > 0) {
        this.vy = 0;
      }
    } else if (hit) {
      if (axis === 'x') this.vx = 0;
      else this.vz = 0;
    }
  }

  intersectsBlock(bx, by, bz) {
    return (
      this.x + RADIUS > bx &&
      this.x - RADIUS < bx + 1 &&
      this.y + HEIGHT > by &&
      this.y < by + 1 &&
      this.z + RADIUS > bz &&
      this.z - RADIUS < bz + 1
    );
  }
}
