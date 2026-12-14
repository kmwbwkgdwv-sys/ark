// 接地期は移動と逆方向へ同じ速さで足を送り、遊脚期に速度が連続する曲線で戻す。
const TAU = Math.PI * 2;
const limit = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = u => u * u * (3 - 2 * u);
function step(t, duty) {
  t -= Math.floor(t);
  const u = limit((t - duty) / (1 - duty)), h = Math.sin(Math.PI * u);
  return { z: duty * .5 - t + ease(u), up: h * h, toe: h * (.17 + .35 * Math.cos(Math.PI * u)) };
}

// 股関節から足首までの二節を解く。動物の前肢は肘が逆方向に曲がる。
function solve(rig, u, l, f, drop, z, tilt, reverse, side = 0) {
  const R = rig.rot, a = rig.b[l].o, b = rig.b[f].o;
  const la = Math.hypot(a[1], a[2]), lb = Math.hypot(b[1], b[2]);
  const a0 = Math.atan2(-a[2], -a[1]), b0 = Math.atan2(-b[2], -b[1]);
  const k = (reverse ? -1 : 1) * Math.acos(limit((drop*drop + z*z + side*side - la*la - lb*lb) / (2*la*lb), -.94, .999));
  const roll = Math.asin(limit(side / la, -.92, .92));
  const thigh = Math.atan2(-z, drop) - Math.atan2(lb * Math.sin(k), la * Math.cos(roll) + lb * Math.cos(k)) - a0 - R[0];
  const knee = k + a0 - b0;
  R[u*3] += thigh; R[l*3] += knee; R[f*3] += tilt - R[0] - thigh - knee;
  R[u*3+2] += roll; R[f*3+2] -= roll + R[2];
}

export function humanCycle(speed, height, crouch) {
  const v = speed / height;
  return height * (crouch ? 1.19 : Math.min(3.84, 1.04 + .345 * v));
}

export function humanStride(rig, phase, amp, T, dt, opts, cr, hold, weight) {
  const b = opts.body, pos = b?.pos || b, h = b?.look?.h || 1;
  const speed = b?.moving ?? b?.spd ?? amp * 4, yaw = b?.yaw ?? b?.ry ?? 0;
  const R = rig.rot, O = rig.off, move = limit(amp * 1.75) * weight;
  const cycle = humanCycle(speed, h, cr > .5);
  const run = limit((speed/h - 1.7) / 4.5) * (1 - cr);
  const duty = .552 - .30 * Math.sqrt(run), sy = Math.sin(yaw), cy = Math.cos(yaw);
  let dx = b?.vel?.x ?? (pos ? pos.x - (rig._x ?? pos.x) : 0);
  let dz = b?.vel?.z ?? (pos ? pos.z - (rig._z ?? pos.z) : 1);
  if (pos) { rig._x = pos.x; rig._z = pos.z; }
  if (opts.remote) {
    rig._phase = (rig._phase ?? phase) + TAU * dt * speed / cycle;
    phase = rig._phase;
  }
  const n = Math.hypot(dx, dz), k = 1 - Math.exp(-dt * 18);
  const forward = n > .0001 ? (dx * sy + dz * cy) / n : (rig._forward ?? 1);
  const lateral = n > .0001 ? (dx * cy - dz * sy) / n : (rig._lateral ?? 0);
  const fw = rig._forward = (rig._forward ?? forward) * (1-k) + forward*k;
  const lat = rig._lateral = (rig._lateral ?? lateral) * (1-k) + lateral*k;
  const flight = b?.onGround === false && weight > .9;
  if (rig._flight && !flight) rig._land = limit(-(rig._vy || 0) / 8);
  rig._flight = flight; rig._vy = b?.vel?.y || 0;
  const land = rig._land = (rig._land || 0) * Math.exp(-dt*9);
  const air = rig._air = (rig._air || 0) * (1-k) + (flight ? k : 0);
  const swing = Math.cos(phase + .22) * move * fw, sway = Math.sin(phase) * move;
  const br = Math.sin(T * 1.53 + .17 * Math.sin(.49*T)), idle = (1-move)*weight;
  // 腰と肩は逆向き、首は胸の傾きを打ち消す。着地直後は膝で衝撃を吸収する。
  O[0] += .028*sway + .018*Math.sin(T*.69)*idle;
  O[1] += (-.026 - .32*cr - .14*land)*weight - (.064 + .038*run + (.035-.084*run)*Math.cos(phase*2-.55))*move + .004*br*idle;
  R[1] -= .09*swing; R[2] -= .032*sway;
  R[3] += .025 + .26*cr + .22*run*move*fw + .17*land + .018*br;
  R[4] += .205*swing; R[5] += .048*sway - .11*lat*move;
  R[6] += -.68*R[3] + .025*Math.sin(T*.92)*idle;
  R[7] += -.105*swing + .115*Math.sin(T*.41)*idle;
  R[8] -= R[5] * .77;
  const blink = (T + .49*Math.sin(.81*T)) % 4.27;
  const close = opts.ko ? 1 : ease(1 - limit(Math.abs(blink-2.18)/.129));
  O[55] = -.013 * close;
  O[56] = .003 * close;
  O[59] = -.006 * close;
  O[57] = .0016 * Math.tanh(4*Math.sin(T*1.07)) * idle;
  for (let i=0; i<2; ++i) {
    const sign = i ? -1 : 1, u=8+i*2, f=16+i, arm=12+i*6;
    const stride = step(phase/TAU + i*.5, duty);
    const travel = stride.z * cycle/h * move * (1-.5*Math.abs(lat));
    const x = travel*lat - O[0] + .02*sign*cr, z = travel*fw + sign*.11*R[1];
    let floor=0, tilt=0;
    if (b?.groundAt && weight>.8 && air<.6) {
      const wx = pos.x + h*((x+sign*.11)*cy+z*sy), wz = pos.z + h*(z*cy-(x+sign*.11)*sy);
      floor = limit((b.groundAt(wx,wz,pos.y)-pos.y)/h,-.18,.22);
      tilt = limit((floor-(b.groundAt(wx+.15*h*sy,wz+.15*h*cy,pos.y)-pos.y)/h)/.15,-.48,.48);
    }
    const floors = rig._sole || (rig._sole=[0,0,0,0]);
    floors[i] += (floor-floors[i])*k; floors[i+2] += (tilt-floors[i+2])*k;
    const lift = (.145+.19*run)*stride.up*move + air*(i ? .23 : .1);
    const drop = .866 + O[1] + R[2]*sign*.11 - lift - floors[i];
    solve(rig,u,u+1,f,drop,z*(1-air)+air*sign*.19,floors[i+2]*(1-stride.up)+stride.toe*move*fw+.38*air,false,x);
    R[u*3] *= weight; R[(u+1)*3] *= weight; R[f*3] *= weight;
    const pump = move*(.37+.46*run)*(1-(i ? .78*hold : .18*hold));
    R[arm] += .11 + sign*pump*Math.cos(phase-.07)*fw - .095*run*move;
    R[arm+2] += sign*(.09 + .07*run + .31*air + .016*br);
    R[arm+3] -= .22 + .89*run*move + .21*pump*(1-sign*Math.cos(phase-.4)) + .14*air;
  }
}

export function animalStride(c, m, sc, dt, ground, turnStep, stomp) {
  const A=c.anim, rig=c.rig, R=rig.rot, O=rig.off, M=m.meta.map, p=m.p;
  const h=p.hip-p.bh*(M.biped ? .15 : .3), run=A.gait, move=Math.max(A.drive, turnStep*.55);
  const duty = (M.biped ? .592 : .644) - run*(M.biped ? .31 : .23);
  const cy=Math.cos(c.ry), sy=Math.sin(c.ry), t=A.ph/TAU;
  const near = c.area==='s' && c.dist2<3600 && Math.abs(c.y-ground.groundH(c.x,c.z))<.45;
  const sway=Math.sin(A.ph)*move, bounce=Math.cos(2*A.ph-.47)*move;
  O[0] += h*sway*(M.biped ? .042 : .018);
  O[1] -= h * ((M.biped ? .056 : .043) + (.045+.014*run)*move + (.026-.044*run)*bounce);
  R[1] -= sway*.036; R[2] -= sway*.022;
  R[3] += .024*bounce - .035*run*move; R[6] -= .019*bounce;
  const cache = A.feet || (A.feet=[]);
  for (let i=0;i<M.legs.length;i++) {
    const L=M.legs[i], o=m.bones[L.u].o, front=M.quad && i<2;
    const offset = L.ph/TAU + (front ? .25*(1-run) : 0);
    const ph=t+offset, stride=step(ph,duty), contact=Math.floor(ph);
    if (A.st[i]!=null && A.st[i]<contact && move>.25 && !front) stomp();
    A.st[i]=contact;
    const z = stride.z*A.length*move + o[0]*R[1] - (M.biped ? (.032+(p.mass||0)*(.093-.056*move))*h : 0);
    const lx=(o[0]+(p.sprawl?m.bones[L.l].o[0]+m.bones[L.f].o[0]:0))*sc, lz=(o[2]+z)*sc;
    let floor=0, angle=0;
    if (near) {
      const x=c.x+lx*cy+lz*sy, w=c.z-lx*sy+lz*cy, y=ground.groundH(x,w);
      floor=limit((y-c.y-(A.dy||0)-lz*Math.sin(A.pitch||0)-lx*Math.sin(A.sroll||0))/sc,-.18*h,.26*h);
      const e=Math.max(.12,h*.19*sc);
      angle=limit((y-ground.groundH(x+sy*e,w+cy*e))/e+(A.pitch||0),-.46,.46);
    }
    const f=cache[i] || (cache[i]={floor,angle}), k=1-Math.exp(-dt*17);
    f.floor+=(floor-f.floor)*k; f.angle+=(angle-f.angle)*k;
    const lift=h*stride.up*move*((M.biped ? .155 : .125)+.12*run);
    const drop=h-L.sole+O[1]+o[0]*(R[2]+(A.roll||0))-o[2]*R[0]-lift-f.floor;
    solve(rig,L.u,L.l,L.f,drop,z,f.angle*(1-stride.up)+stride.toe*move*(p.id&&p.sprawl?.42:p.id&&p.bird?.57:1),front);
  }
}
