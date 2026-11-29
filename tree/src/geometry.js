// Pure chain math for the Submachines boat game.
// No DOM, no canvas, no game globals: values in, values out.
// Exposed as window.SubGeo (loaded via a script tag before game.js).
// Buoys arrive as plain {x, y} values; game objects with x/y work too.
(function (root) {
    'use strict';

    // Euclidean distance between two {x, y} points.
    function dist(a, b) {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        return Math.sqrt(dx * dx + dy * dy);
    }

    // Least-squares circle center of the buoys that sit inside bounds
    // {width, height}: the Kasa algebraic fit, mean-subtracted so the
    // normal equations stay well conditioned on game coordinates.
    // A plain centroid is wrong here: unevenly spaced buoys on one
    // circle pull the mean toward the denser side, up to tens of px,
    // while the fit recovers the true center. An empty list, or no
    // buoy on screen, falls back to the bounds center. Fewer than 3
    // in-bounds buoys, or a singular fit (collinear or duplicate
    // points), fall back to the centroid of the in-bounds buoys.
    function circleCenter(buoys, bounds) {
        if (buoys.length === 0) return { x: bounds.width / 2, y: bounds.height / 2 };

        let sumX = 0, sumY = 0;
        let validBuoys = 0;
        const pts = [];

        for (let i = 0; i < buoys.length; i++) {
            if (buoys[i].x >= 0 && buoys[i].x <= bounds.width &&
                buoys[i].y >= 0 && buoys[i].y <= bounds.height) {
                sumX += buoys[i].x;
                sumY += buoys[i].y;
                validBuoys++;
                pts.push(buoys[i]);
            }
        }

        if (validBuoys === 0) return { x: bounds.width / 2, y: bounds.height / 2 };

        const centroid = { x: sumX / validBuoys, y: sumY / validBuoys };
        if (validBuoys < 3) return centroid;

        // Centered Kasa fit: solve for D, E, F in
        // x^2 + y^2 + D*x + E*y + F = 0 over centered coordinates,
        // center is (meanX - D/2, meanY - E/2).
        let sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0, sx = 0, sy = 0;
        for (let i = 0; i < pts.length; i++) {
            const x = pts[i].x - centroid.x;
            const y = pts[i].y - centroid.y;
            const z = x * x + y * y;
            sx += x; sy += y;
            sxx += x * x; syy += y * y; sxy += x * y;
            sxz += x * z; syz += y * z; sz += z;
        }
        const n = pts.length;
        const a = [
            [sxx, sxy, sx, -sxz],
            [sxy, syy, sy, -syz],
            [sx, sy, n, -sz],
        ];
        const scale = Math.max(1, sxx + syy);
        for (let c = 0; c < 3; c++) {
            let piv = c;
            for (let r = c + 1; r < 3; r++) {
                if (Math.abs(a[r][c]) > Math.abs(a[piv][c])) piv = r;
            }
            const tmp = a[c]; a[c] = a[piv]; a[piv] = tmp;
            if (Math.abs(a[c][c]) <= 1e-12 * scale) return centroid;
            for (let r = c + 1; r < 3; r++) {
                const f = a[r][c] / a[c][c];
                for (let k = c; k < 4; k++) a[r][k] -= f * a[c][k];
            }
        }
        const sol = [0, 0, 0];
        for (let r = 2; r >= 0; r--) {
            let s = a[r][3];
            for (let k = r + 1; k < 3; k++) s -= a[r][k] * sol[k];
            sol[r] = s / a[r][r];
        }
        const fit = { x: centroid.x - sol[0] / 2, y: centroid.y - sol[1] / 2 };
        if (!Number.isFinite(fit.x) || !Number.isFinite(fit.y)) return centroid;
        return fit;
    }

    // Radius of the circle the chain forms: its perimeter divided by 2 * PI.
    // closed is passed in as a plain boolean (no game global): a closed chain
    // counts the last-to-first segment, an open chain does not.
    function chainRadius(buoys, closed) {
        if (buoys.length < 2) return 0;

        let perimeter = 0;
        for (let i = 1; i < buoys.length; i++) {
            perimeter += dist(buoys[i - 1], buoys[i]);
        }
        if (closed) {
            perimeter += dist(buoys[buoys.length - 1], buoys[0]);
        }

        return perimeter / (2 * Math.PI);
    }

    // The chain closes when the gap between its first and last buoys is
    // smaller than a normal gap in this same chain. minThreshold floors the
    // result so dense chains behave as originally designed.
    function closingThreshold(buoys, minThreshold) {
        if (buoys.length < 2) return minThreshold;

        let total = 0;
        for (let i = 1; i < buoys.length; i++) {
            total += dist(buoys[i - 1], buoys[i]);
        }
        const averageGap = total / (buoys.length - 1);

        return Math.max(minThreshold, averageGap * 0.9);
    }

    // Is a point inside the closed chain? Ray-cast against the buoy polygon,
    // plus a margin at the ring itself: "on the ring" counts as inside.
    const RING_MARGIN = 45;

    function isInsideChain(point, buoys) {
        for (let i = 0; i < buoys.length; i++) {
            if (dist(point, buoys[i]) < RING_MARGIN) return true;
        }

        let inside = false;
        for (let i = 0, j = buoys.length - 1; i < buoys.length; j = i++) {
            const xi = buoys[i].x, yi = buoys[i].y;
            const xj = buoys[j].x, yj = buoys[j].y;
            if ((yi > point.y) !== (yj > point.y) &&
                point.x < (xj - xi) * (point.y - yi) / (yj - yi) + xi) {
                inside = !inside;
            }
        }
        return inside;
    }

    // Tow spring displacement: how far a spring of the given stiffness
    // pulls point a toward point b in one step. A fraction of the gap,
    // so the pull eases as a closes in and never overshoots.
    function springDisplacement(a, b, stiffness) {
        return {
            x: (b.x - a.x) * stiffness,
            y: (b.y - a.y) * stiffness
        };
    }

    // Scalar core of the link correction, shared by linkCorrection
    // and ropeStepArrays so the formula lives in exactly one place:
    // given the link delta (dx, dy) and its rest length, the share of
    // the delta each end moves by (half the relative stretch).
    // Coincident points have no direction to correct along: share 0.
    function linkHalf(dx, dy, restLength) {
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d === 0) return 0;
        return (d - restLength) / d / 2;
    }

    // Link correction: the equal and opposite moves that bring the
    // distance between a and b back to restLength, split evenly.
    // Returns {a: {x, y}, b: {x, y}} moves to add to each point.
    // Coincident points have no direction to correct along: no move.
    function linkCorrection(a, b, restLength) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const half = linkHalf(dx, dy, restLength);
        const cx = dx * half + 0; // +0 normalizes a possible -0
        const cy = dy * half + 0;
        return {
            a: { x: cx, y: cy },
            b: { x: -cx + 0, y: -cy + 0 }
        };
    }

    // Rope step: one verlet constraint solve over a chain of positions.
    // Copies the input positions, then runs iterations passes; each pass
    // walks the links in order and applies linkCorrection for that link.
    // The link count is n for a closed chain and n - 1 for an open one.
    // The anchor point (anchorIndex, or -1 for none) does not move: its
    // link partner takes the full correction (its half times 2). On the
    // guard conditions (n under 2, or a rest length count that does not
    // match the link count) it returns an unchanged copy. Values in,
    // values out: the input array and its points are never mutated.
    function ropeStep(positions, restLengths, closed, anchorIndex, iterations) {
        const out = [];
        for (let i = 0; i < positions.length; i++) {
            out.push({ x: positions[i].x, y: positions[i].y });
        }
        const n = out.length;
        if (n < 2) return out;
        const linkCount = closed ? n : n - 1;
        if (restLengths.length !== linkCount) return out;
        for (let iter = 0; iter < iterations; iter++) {
            for (let i = 0; i < linkCount; i++) {
                const a = out[i];
                const b = out[(i + 1) % n];
                const corr = linkCorrection(a, b, restLengths[i]);
                if (anchorIndex === i) {
                    b.x += corr.b.x * 2;
                    b.y += corr.b.y * 2;
                } else if (anchorIndex === (i + 1) % n) {
                    a.x += corr.a.x * 2;
                    a.y += corr.a.y * 2;
                } else {
                    a.x += corr.a.x;
                    a.y += corr.a.y;
                    b.x += corr.b.x;
                    b.y += corr.b.y;
                }
            }
        }
        return out;
    }

    // Rope step over flat arrays: the same solve as ropeStep, with
    // positions as interleaved x, y values in Float64Arrays. xy holds
    // the n input positions (length 2n) and out (also length 2n)
    // receives the result: xy is copied into out, then the same
    // link-order passes run on out in place, with the same anchor
    // rule (the anchor point does not move, its link partner takes
    // the full correction) and the same guards (n under 2, or a rest
    // length count that does not match the link count, returns out
    // as a plain copy of xy). The per-link math is the shared
    // linkHalf core above. No object allocation inside: the only
    // values created are numbers. Returns out, the instance passed in.
    function ropeStepArrays(xy, n, restLengths, closed, anchorIndex, iterations, out) {
        for (let i = 0; i < 2 * n; i++) {
            out[i] = xy[i];
        }
        if (n < 2) return out;
        const linkCount = closed ? n : n - 1;
        if (restLengths.length !== linkCount) return out;
        for (let iter = 0; iter < iterations; iter++) {
            for (let i = 0; i < linkCount; i++) {
                const ai = i * 2;
                const bi = ((i + 1) % n) * 2;
                const dx = out[bi] - out[ai];
                const dy = out[bi + 1] - out[ai + 1];
                const half = linkHalf(dx, dy, restLengths[i]);
                const cx = dx * half;
                const cy = dy * half;
                if (anchorIndex === i) {
                    out[bi] += -cx * 2;
                    out[bi + 1] += -cy * 2;
                } else if (anchorIndex === (i + 1) % n) {
                    out[ai] += cx * 2;
                    out[ai + 1] += cy * 2;
                } else {
                    out[ai] += cx;
                    out[ai + 1] += cy;
                    out[bi] += -cx;
                    out[bi + 1] += -cy;
                }
            }
        }
        return out;
    }

    // Circle collision impulse: two bodies a and b, each {x, y, vx, vy,
    // mass}, meet as circles. Returns the post-collision velocities
    // {a: {vx, vy}, b: {vx, vy}} for a restitution in [0, 1]: the normal
    // component of the relative velocity reverses scaled by restitution,
    // the tangential component is unchanged, and momentum is conserved.
    // Coincident bodies have no collision normal, and bodies already
    // separating along the normal keep their velocities: both return
    // the input velocities unchanged.
    function collisionImpulse(a, b, restitution) {
        const keepA = { vx: a.vx, vy: a.vy };
        const keepB = { vx: b.vx, vy: b.vy };
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d === 0) return { a: keepA, b: keepB };
        const nx = dx / d;
        const ny = dy / d;
        // Relative velocity of b with respect to a, along the normal.
        const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rvn >= 0) return { a: keepA, b: keepB };
        const invA = 1 / a.mass;
        const invB = 1 / b.mass;
        const j = -(1 + restitution) * rvn / (invA + invB);
        return {
            a: { vx: a.vx - j * invA * nx, vy: a.vy - j * invA * ny },
            b: { vx: b.vx + j * invB * nx, vy: b.vy + j * invB * ny }
        };
    }

    // Dt scaling for rates that were tuned per reference step (one 60Hz
    // frame). scale is how many reference steps one simulation step spans
    // (SIM_DT times 60 in game.js): 0.5 for a 120Hz step. A decay factor
    // applied scale times compounds: factor to the power scale.
    function scaleDecay(factor, scale) {
        return Math.pow(factor, scale);
    }

    // A fractional stiffness (the share of a gap closed per reference
    // step) compounds the same way: after one scaled step the unclosed
    // share is (1 - stiffness) to the power scale, so the share closed
    // in the step is 1 minus that.
    function scaleStiffness(stiffness, scale) {
        return 1 - Math.pow(1 - stiffness, scale);
    }

    // Jet spool: one step of a jet's actual thrust easing toward its
    // target. The share of the gap closed compounds through
    // scaleStiffness, so the spool time is the same at any step rate.
    // Spooling up (thrust magnitude growing toward the target: same
    // sign, or current is 0, and |target| above |current|) uses the
    // up stiffness, tuned so 0 to full reaches 90 percent in 0.35s.
    // Everything else is spooling down, tuned so full to 10 percent
    // remaining takes 0.30s.
    const SPOOL_UP_STIFFNESS = 0.104;
    const SPOOL_DOWN_STIFFNESS = 0.12;

    function spoolStep(current, target, stepScale) {
        const growing = (current === 0 || Math.sign(current) === Math.sign(target)) &&
            Math.abs(target) > Math.abs(current);
        const stiffness = growing ? SPOOL_UP_STIFFNESS : SPOOL_DOWN_STIFFNESS;
        const share = scaleStiffness(stiffness, stepScale);
        return current + (target - current) * share;
    }

    // Steering: one angular step. Differential thrust accelerates the
    // rotation, water damps it, and the steering effect fades as
    // forward speed builds. Constants are per tuned 60Hz frame and
    // convert through stepScale and scaleDecay like the other rates.
    const ANGULAR_ACCELERATION = 0.008;
    const ANGULAR_DAMPING = 0.85;
    const MAX_ANGULAR_SPEED = 0.07;
    const STEER_SPEED_SENSITIVITY = 0.45;

    function steeringStep(angularVelocity, angle, diff, forwardSpeed, stepScale) {
        const steerEffect = 1 / (1 + Math.abs(forwardSpeed) * STEER_SPEED_SENSITIVITY);
        const decay = scaleDecay(ANGULAR_DAMPING, stepScale);
        // Exact compound of the tuned step: at stepScale 1 this is
        // exactly (angularVelocity + drive) * ANGULAR_DAMPING, with
        // drive = diff * ANGULAR_ACCELERATION * steerEffect. For a
        // fractional step the drive share is (1 - decay) over
        // (1 - ANGULAR_DAMPING), so substeps land on the same
        // trajectory as full steps instead of drifting with the rate.
        const drive = diff * ANGULAR_ACCELERATION * steerEffect *
            ANGULAR_DAMPING * (1 - decay) / (1 - ANGULAR_DAMPING);
        let nextAngularVelocity = angularVelocity * decay + drive;
        if (nextAngularVelocity > MAX_ANGULAR_SPEED) nextAngularVelocity = MAX_ANGULAR_SPEED;
        if (nextAngularVelocity < -MAX_ANGULAR_SPEED) nextAngularVelocity = -MAX_ANGULAR_SPEED;
        const nextAngle = angle + nextAngularVelocity * stepScale;
        return { angularVelocity: nextAngularVelocity, angle: nextAngle };
    }

    // Velocity: one step of the boat velocity split along its heading.
    // The part along the heading is forward motion; the part across it
    // is lateral drift. Thrust adds forward, forward water drag coasts
    // the boat down, and the stronger lateral decay grips the drift
    // away after a brief slide, instead of the velocity snapping to
    // the heading. Heading convention: the forward axis is
    // (cos(angle - PI/2), sin(angle - PI/2)) and the lateral axis is
    // (-forwardY, forwardX). Constants are per tuned 60Hz frame and
    // the decays compound through scaleDecay like the other rates.
    // Returns {vx, vy, forward, lateral} with forward and lateral the
    // post-step components along the heading. The speed clamp and the
    // position integration stay in game.js.
    const ACCELERATION = 0.09;
    const WATER_RESISTANCE = 0.976; // forward water drag (coast-down rate)
    const LATERAL_RESISTANCE = 0.92; // lateral grip: sideways velocity decays faster than forward

    // Forward drag: one step of the forward velocity decay. The
    // WATER_RESISTANCE share for the step compounds through
    // scaleDecay, so the coast-down time is the same at any step
    // rate and a negative forward speed decays toward zero
    // symmetrically.
    function dragStep(forward, stepScale) {
        return forward * scaleDecay(WATER_RESISTANCE, stepScale);
    }

    function velocityStep(vx, vy, angle, totalPropulsion, stepScale) {
        const fx = Math.cos(angle - Math.PI / 2);
        const fy = Math.sin(angle - Math.PI / 2);
        let forwardSpeed = vx * fx + vy * fy;
        let lateralSpeed = vx * (-fy) + vy * fx;
        const a = ACCELERATION * totalPropulsion;
        const d = WATER_RESISTANCE;
        const fStar = a * d / (1 - d);
        forwardSpeed = fStar + (forwardSpeed - fStar) * scaleDecay(d, stepScale);
        lateralSpeed *= scaleDecay(LATERAL_RESISTANCE, stepScale);
        return {
            vx: fx * forwardSpeed + (-fy) * lateralSpeed,
            vy: fy * forwardSpeed + fx * lateralSpeed,
            forward: forwardSpeed,
            lateral: lateralSpeed
        };
    }

    // Keyboard input map: adjust the jet slider values (percent, -100 to
    // 100) for one sim step. keys is {w, a, s, d} booleans, sliders is
    // {left, right} in percent, stepScale is the sim step span. Returns
    // {leftTarget, rightTarget} in percent. Adjustments apply in w, s,
    // a, d order, each moving 3 * stepScale with clamps at -100 and 100:
    // w raises both, s lowers both, a lowers left and raises right, d
    // raises left and lowers right. A NaN slider input is treated as 0.
    function inputTargets(keys, sliders, stepScale) {
        let left = sliders.left;
        let right = sliders.right;
        if (isNaN(left)) left = 0;
        if (isNaN(right)) right = 0;
        const keyboardForce = 3 * stepScale;
        if (keys.w) {
            left = Math.min(100, left + keyboardForce);
            right = Math.min(100, right + keyboardForce);
        }
        if (keys.s) {
            left = Math.max(-100, left - keyboardForce);
            right = Math.max(-100, right - keyboardForce);
        }
        if (keys.a) {
            left = Math.max(-100, left - keyboardForce);
            right = Math.min(100, right + keyboardForce);
        }
        if (keys.d) {
            left = Math.min(100, left + keyboardForce);
            right = Math.max(-100, right - keyboardForce);
        }
        return { leftTarget: left, rightTarget: right };
    }

    // Isometric projection: 2:1 diamonds, elevation 26.57 degrees,
    // world rotated 45 degrees. A unit world square maps to a diamond
    // twice as wide as it is tall. World physics is unchanged: this
    // is render only, plus the inverse for pointer aim. Values in,
    // values out, no DOM.
    function toIso(x, y) {
        return { sx: x - y, sy: (x + y) / 2 };
    }

    function fromIso(sx, sy) {
        return { x: sx / 2 + sy, y: sy - sx / 2 };
    }

    // Iso depth key: in iso space screen depth grows with x + y, so
    // an object with a larger key sits lower on screen and draws
    // later in painter order. Plain sum, nothing more.
    function depthKey(x, y) {
        return x + y;
    }

    // Damped vertical spring step, semi-implicit Euler.
    function verticalSpringStep(z, vz, k, c, dt) {
        vz += (-k * z - c * vz) * dt;
        z += vz * dt;
        return [z, vz];
    }

    // Split thrust into top/bottom one-sided forces by sign of ty.
    // ty == 0 goes to the top side.
    function splitThrusters(tx, ty, cap) {
        const m = Math.sqrt(tx * tx + ty * ty);
        const s = m > cap ? cap / m : 1;
        const x = tx * s, y = ty * s;
        return y >= 0 ? { top: [x, y], bottom: [0, 0] } : { top: [0, 0], bottom: [x, y] };
    }

    // Hull pentagon rotated by angle.
    function hullOutline(w, h, angle) {
        const cs = Math.cos(angle), sn = Math.sin(angle);
        return [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2 + 20], [0, -h / 2], [-w / 2, -h / 2 + 20]].map(function(p) {
            return [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs];
        });
    }

    root.SubGeo = {
        dist: dist,
        circleCenter: circleCenter,
        chainRadius: chainRadius,
        closingThreshold: closingThreshold,
        isInsideChain: isInsideChain,
        springDisplacement: springDisplacement,
        linkCorrection: linkCorrection,
        ropeStep: ropeStep,
        ropeStepArrays: ropeStepArrays,
        collisionImpulse: collisionImpulse,
        scaleDecay: scaleDecay,
        scaleStiffness: scaleStiffness,
        spoolStep: spoolStep,
        steeringStep: steeringStep,
        dragStep: dragStep,
        velocityStep: velocityStep,
        inputTargets: inputTargets,
        toIso: toIso,
        fromIso: fromIso,
        depthKey: depthKey,
        verticalSpringStep: verticalSpringStep,
        splitThrusters: splitThrusters,
        hullOutline: hullOutline,
    };
})(typeof window !== 'undefined' ? window : globalThis);
