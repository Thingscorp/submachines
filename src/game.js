const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Iso view (T11c): toIso spans sx -600 to 800, sy 0 to 700 for
// this 800 by 600 world; scale min(800/1400, 600/700) = 4/7.
const ISO_SCALE = 4 / 7;
const ISO_OFF_X = 2400 / 7;
const ISO_OFF_Y = 100;

// Perspective toggle (T key): 'iso' or 'top'. Render-only;
// physics, world coordinates, and sim state are untouched.
// Top-down maps the 800 by 600 world 1:1 onto the canvas.
let perspective = 'iso';

const leftJet = document.getElementById('leftJet');
const rightJet = document.getElementById('rightJet');



// Render-only sequence for buoy bobbing phases: each buoy gets its own
// phase spread from the next, so deployed buoys do not bob in unison.
// Written once at construction, read only by Buoy.draw.
let buoyBobSeq = 0;

// O2 sprite pre-render: the static buoy art is baked once per body
// color into an offscreen canvas (see buoySprite below), and the
// per-frame buoy draw is one drawImage plus the time-based thruster
// puffs. drawBuoyArt is the single copy of the art: the bake runs it
// onto the sprite canvas, and nothing else calls it.
const buoySprites = {};
function drawBuoyArt(ctx, x, y, radius, height, shadowColor, bodyColor) {
    // Bottom ellipse (shadow)
    ctx.beginPath();
    ctx.ellipse(x, y + height/2, radius, radius/3, 0, 0, 2 * Math.PI);
    ctx.fillStyle = shadowColor;
    ctx.fill();

    // Link arms: rigid struts protruding from both sides of the body
    // at mid-height, tipped with a hook knob, so neighboring buoys
    // link to each other (from Russ's sketch, the enlarged buoy
    // detail). Drawn before the body so the roots tuck under it.
    // Render-only: collision and chain logic do not read these.
    ctx.fillStyle = '#3a3a42';
    const armLen = 7; // how far each arm sticks out past the body
    const armH = 3; // arm thickness
    ctx.fillRect(x - radius - armLen, y - armH/2, armLen, armH);
    ctx.fillRect(x + radius, y - armH/2, armLen, armH);
    ctx.beginPath();
    ctx.arc(x - radius - armLen, y, 2.2, 0, 2 * Math.PI);
    ctx.arc(x + radius + armLen, y, 2.2, 0, 2 * Math.PI);
    ctx.fill();

    // Main cylinder body
    ctx.fillStyle = bodyColor;
    ctx.fillRect(x - radius, y - height/2, radius * 2, height);
    
    // Top ellipse (highlight)
    ctx.beginPath();
    ctx.ellipse(x, y - height/2, radius, radius/3, 0, 0, 2 * Math.PI);
    ctx.fillStyle = bodyColor;
    ctx.fill();
    
    // Top highlight for 3D effect
    ctx.beginPath();
    ctx.ellipse(x, y - height/2, radius, radius/3, 0, 0, 2 * Math.PI);
    ctx.fillStyle = 'lightblue';
    ctx.fill();

    // Ribbing: horizontal bands across the body, as drawn on the
    // enlarged buoy in Russ's sketch. A translucent dark stroke so
    // the bands read on every state color. Render-only.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.lineWidth = 1.6;
    for (const ribY of [-height/4, 0, height/4]) {
        ctx.beginPath();
        ctx.moveTo(x - radius, y + ribY);
        ctx.lineTo(x + radius, y + ribY);
        ctx.stroke();
    }

    // Thruster housings: small triangles at the top and bottom of the
    // buoy (from Russ's sketch), along the buoy's vertical axis.
    const hw = radius * 0.55; // half-width of the housing base
    const hh = 7; // housing height
    ctx.fillStyle = '#3a3a42';
    ctx.beginPath();
    ctx.moveTo(x - hw, y - height/2 - 1);
    ctx.lineTo(x + hw, y - height/2 - 1);
    ctx.lineTo(x, y - height/2 - 1 - hh);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - hw, y + height/2 + 1);
    ctx.lineTo(x + hw, y + height/2 + 1);
    ctx.lineTo(x, y + height/2 + 1 + hh);
    ctx.closePath();
    ctx.fill();
}
function buoySprite(bodyColor, radius, height, shadowColor) {
    let spr = buoySprites[bodyColor];
    if (spr) return spr;
    const armLen = 7; // how far each arm sticks out past the body
    const hh = 7; // thruster housing height
    const cx = radius + armLen + 2.2 + 2; // knob reach plus padding
    const cy = height / 2 + 1 + hh + 2; // housing reach plus padding
    const cv = document.createElement('canvas');
    cv.width = Math.ceil(cx * 2);
    cv.height = Math.ceil(cy * 2);
    drawBuoyArt(cv.getContext('2d'), cx, cy, radius, height, shadowColor, bodyColor);
    spr = { canvas: cv, cx: cx, cy: cy };
    buoySprites[bodyColor] = spr;
    return spr;
}

function Buoy(x, y) {
    this.x = x;
    this.y = y;
    this.deployX = x; // Deployed position: open-chain organization never moves a buoy more than 12px from here
    this.deployY = y;
    this.vx = 0;  // Velocity x
    this.vy = 0;  // Velocity y
    this.mass = 1; // Physical body mass; the boat is 4, so a buoy is 1/4 boat weight
    this.radius = 8;   // Width of the cylinder
    this.height = 16;  // Height of the cylinder
    this.color = 'blue';
    this.shadowColor = 'darkblue';
    this.deployTime = Date.now(); // Track when buoy was deployed
    this.collisionImmunity = 1000; // 1 second of collision immunity
    // Thruster activity, render-only: timestamps of the last firing of the
    // top and bottom thrusters. Written by the physics paths, read by draw.
    // Never feeds back into any force, so physics is unchanged.
    this.thrustTopAt = 0;
    this.thrustBottomAt = 0;
    // Normalized thrust magnitude (0 to 1) of the last firing per side,
    // so the drawn puff scales with how hard the thruster actually
    // pushed. Render-only, like the timestamps above.
    this.thrustTopMag = 0;
    this.thrustBottomMag = 0;
    // Bobbing phase for this buoy only (render-only draw offset).
    this.bobPhase = buoyBobSeq * 2.1;
    buoyBobSeq++;

    // Record which top/bottom thruster fired for a thrust impulse (tx, ty).
    // Exhaust exits opposite the push, so a downward push means the top
    // thruster fired and an upward push means the bottom one did. Render-only.
    this.markThrust = function(tx, ty) {
        const now = Date.now();
        const mag = Math.min(1, Math.abs(ty) / 0.08);
        if (ty > THRUST_PUFF_MIN) {
            this.thrustTopAt = now;
            this.thrustTopMag = mag;
        } else if (ty < -THRUST_PUFF_MIN) {
            this.thrustBottomAt = now;
            this.thrustBottomMag = mag;
        }
    };

    this.draw = function(ctx) {
        // Draw cylindrical buoy with 3D effect

        // Iso: a buoy is a vertical cylinder, so its sprite
        // stands upright here, not sheared with the ground.
        // Rebase so world (x, y) lands on its iso screen point.
        ctx.save();
        if (perspective === 'iso') {
            const sx = ISO_OFF_X + ISO_SCALE * (this.x - this.y);
            const sy = ISO_OFF_Y + ISO_SCALE * 0.5 * (this.x + this.y);
            ctx.setTransform(ISO_SCALE, 0, 0, ISO_SCALE,
                sx - this.x * ISO_SCALE, sy - this.y * ISO_SCALE);
        }

        // Bobbing: the whole drawing rides a small sine offset with this
        // buoy's own phase. Draw-only: the simulated x and y never move,
        // only the canvas origin for this draw call shifts, and it is
        // restored before the next buoy draws.
        ctx.save();
        ctx.translate(0, Math.sin(simTimeMs / 550 + this.bobPhase) * 3);

        // Buoy body color reports chain state (Jun 2025 session rendering
        // guidance): orange while the chain is open, green once it is
        // closed, yellow for the tow target buoy while towing. Towing takes
        // precedence over closed. Render-only: no physics reads this.
        let bodyColor = chainClosed ? 'green' : 'orange';
        if (isTowing && towBuoy === this) {
            bodyColor = 'yellow';
        }
        
        const spr = buoySprite(bodyColor, this.radius, this.height, this.shadowColor);
        ctx.drawImage(spr.canvas, this.x - spr.cx, this.y - spr.cy);

        // Thruster housing reach, used by the exhaust puffs below.
        const hw = this.radius * 0.55; // half-width of the housing base
        const hh = 7; // housing height

        // Exhaust puffs: a short puff on the firing side that fades within
        // 200ms after the thruster last fired. Render-only, reads timestamps.
        const now = Date.now();
        let age = now - this.thrustTopAt;
        if (age < 200) {
            const life = 1 - age / 200;
            const tipY = this.y - this.height/2 - 1 - hh;
            const len = 8 + 10 * life + 14 * this.thrustTopMag;
            ctx.save();
            ctx.globalAlpha = (0.45 + 0.4 * this.thrustTopMag) * life;
            ctx.fillStyle = '#ffcf7a';
            ctx.beginPath();
            ctx.moveTo(this.x - hw * 0.7, tipY);
            ctx.lineTo(this.x + hw * 0.7, tipY);
            ctx.lineTo(this.x, tipY - len);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        age = now - this.thrustBottomAt;
        if (age < 200) {
            const life = 1 - age / 200;
            const tipY = this.y + this.height/2 + 1 + hh;
            const len = 8 + 10 * life + 14 * this.thrustBottomMag;
            ctx.save();
            ctx.globalAlpha = (0.45 + 0.4 * this.thrustBottomMag) * life;
            ctx.fillStyle = '#ffcf7a';
            ctx.beginPath();
            ctx.moveTo(this.x - hw * 0.7, tipY);
            ctx.lineTo(this.x + hw * 0.7, tipY);
            ctx.lineTo(this.x, tipY + len);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        ctx.restore(); // undo the bobbing translate
    };

    this.applyThrusters = function(center, desiredR, stepScale) {
        // stepScale: how many tuned 60Hz frames one fixed sim step spans
        // (0.5 at 120Hz). Velocity changes scale linearly with it, drag
        // compounds through SubGeo.scaleDecay, positions integrate with it.
        if (stepScale === undefined) stepScale = 1;
        // Calculate current distance and angle from center
        const dx = this.x - center.x;
        const dy = this.y - center.y;
        const currentDist = Math.sqrt(dx * dx + dy * dy);
        
        if (currentDist > 0.1) { // Avoid division by very small numbers
            // Normalize direction vector
            const dirX = dx / currentDist;
            const dirY = dy / currentDist;
            
            // Calculate desired position
            const desiredX = center.x + dirX * desiredR;
            const desiredY = center.y + dirY * desiredR;
            
            // Apply thrust toward desired position (reduced force), as a
            // dt-scaled velocity change: the per-step cap scales with it.
            const thrustX = (desiredX - this.x) * 0.01 * stepScale; // Reduced from 0.03
            const thrustY = (desiredY - this.y) * 0.01 * stepScale;
            
            // Limit thrust magnitude
            const thrustMag = Math.sqrt(thrustX * thrustX + thrustY * thrustY);
            const maxThrust = 0.5 * stepScale;
            let effX = thrustX;
            let effY = thrustY;
            if (thrustMag > maxThrust) { // Max thrust limit
                const scale = maxThrust / thrustMag;
                this.vx += thrustX * scale;
                this.vy += thrustY * scale;
                effX = thrustX * scale;
                effY = thrustY * scale;
            } else {
                this.vx += thrustX;
                this.vy += thrustY;
            }
            // Render-only thruster activity note: records side and time,
            // never alters the force above.
            this.markThrust(effX, effY);
        }
        
        // Apply drag (0.95 per tuned frame, compounded for the step span)
        const buoyDrag = SubGeo.scaleDecay(0.95, stepScale); // Increased drag from 0.97
        this.vx *= buoyDrag;
        this.vy *= buoyDrag;
        
        // Limit velocity magnitude (velocity units stay per tuned frame)
        const velMag = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (velMag > 2) { // Max velocity limit
            const scale = 2 / velMag;
            this.vx *= scale;
            this.vy *= scale;
        }
        
        // Update position
        this.x += this.vx * stepScale;
        this.y += this.vy * stepScale;
        
        // Keep buoys on screen (safety bounds)
        if (this.x < 0) this.x = 0;
        if (this.x > canvas.width) this.x = canvas.width;
        if (this.y < 0) this.y = 0;
        if (this.y > canvas.height) this.y = canvas.height;
    };
}

// Game variables
let boat;
let waterImage;
let drawPool = []; // Reused T11b depth draw entries {key, obj}; grows on demand, never shrinks

// New globals for buoy chain mechanics
let chainClosed = false;
let isTowing = false;
let towBuoy = null;
let towLinkLengths = []; // Segment lengths of the closed chain, captured at hook time
let ropeLinkLengths = []; // Segment lengths of the closed ring, frozen when settling starts
const ROPE_ITERATIONS = 3; // Constraint passes per sim step for the rope solver
// Tow rope passes per sim step. The tow anchor moves every step, so the
// pull has to propagate around the whole ring before the boat moves
// again: 3 passes left up to 8.7 percent stretch on randomized tows
// (U11 measured 4.479 percent worst on seed 20261128), while 16 passes
// hold every randomized tow at or under the 1.782 percent T8 bound.
// The settle solve keeps ROPE_ITERATIONS: its ring does not move.
const TOW_ROPE_ITERATIONS = 16;
const TOW_SPRING_STIFFNESS = 0.3; // Tow spring on the hooked buoy (ChatGPT breakdown, Jun 2025 session)
let lastUnhookTime = 0; // Sim ms of the last unhook; hook detection pauses 1000 sim ms after it
let settleCenter = null; // Frozen tidying target for a closed chain
let settleRadius = 0;
let prevBoatDistanceToCenter = 0;
let boatIsInsideCircle = false;

// Mini-cannon ammo and in-flight ball bearings (Russ's Jun 2025 boat
// design). Top-level globals like the rest of the game state so qa/e2e.mjs
// can read them; var at top level also exposes window.ammo/window.bearings.
var ammo = 12; // bearings left in the glass chamber; full is 12
var bearings = []; // in-flight bearings: {x, y, vx, vy, traveled}
// Bearing object pool (O1 flat-data): 16 preallocated slot objects
// cycle through the bearings array, so firing and despawning never
// allocate a bearing object. bearingFree holds the slots that are
// not in flight; a finished bearing returns its slot there, and
// firing at a full pool reuses the oldest in-flight slot instead.
const BEARING_POOL_SIZE = 16;
var bearingPool = [];
var bearingFree = [];
for (let poolI = 0; poolI < BEARING_POOL_SIZE; poolI++) {
    const slot = { x: 0, y: 0, vx: 0, vy: 0, traveled: 0 };
    bearingPool.push(slot);
    bearingFree.push(slot);
}
const CANNON_FULL_AMMO = 12;
const BEARING_SPEED = 7; // px per tuned 60Hz frame along the cannon angle
const BEARING_MAX_RANGE = 420; // px of straight travel before despawn

// Cannon swivel (Russ, Mini battle boat sprites session: "the front
// mini-cannon swivels fully on the front"). The cannon has its own
// angle, independent of the boat heading. cannonAngle uses the same
// convention as boat.angle: the firing direction is the angle minus
// PI/2. Top-level vars like the rest of the game state so qa/e2e.mjs
// can read them. Until the pointer first moves over the canvas, the
// cannon rests at the boat heading, so firing behaves exactly as
// before a player aims. After that, the target angle is the direction
// from the boat to the pointer (the ASSUMED pointer aim recorded in
// .ralph/concepts.md), and the cannon slews toward it at a fixed rate
// in the fixed-step simulation: fast, but never an instant snap.
var cannonAngle = 0; // current turret angle; rests at boat.angle until aimed
var cannonTargetAngle = 0; // angle the turret is slewing toward
var pointerX = 0; // last pointer position over the canvas, world coords
var pointerY = 0;
var pointerAimActive = false; // true once the pointer first moves over the canvas
const CANNON_SLEW_RATE = 6.5; // rad per second: a 180 degree turn takes about 0.48s

// Garage-door refill hatch (Russ's Jun 2025 boat design): C toggles the
// hatch open, and bearings load through it while the boat is nearly
// stopped. Top-level globals like ammo so qa/e2e.mjs can read them.
var hatchOpen = false; // C toggles this; auto-close on full or speedup
var hatchSlide = 0; // 0 = panel shut over the opening, 1 = panel slid aside
var hatchLoadAcc = 0; // ms accumulated toward the next bearing load

// Mechanical top cover (Russ, Mini battle boat sprites session: two
// sprites, cover on and cover removed; the Session 1 blueprint is
// labelled TOP DOWN VIEW (MECHANICAL COVER REMOVED)). Top-level var
// like the rest of the game state so qa/e2e.mjs can read it. Render
// only: this flag is read only by the boat draw code, the V key
// handler, and resetGame. No physics, ammo, refill, or firing code
// reads it, so behavior is identical in both states. Default off:
// the shipped look (chamber, bearings, and hatch visible) on load.
var coverOn = false; // V toggles this; false is the cover removed look

// Rear hooking slider (Russ, Mini battle boat sprites session: "The
// slider on the back is part of a buoy hooking mechanism that slides
// back and forth on the track"). No distinct hooking slider existed
// in the drawing: the stern slider panel is the C key refill hatch
// (its slide is the refill mechanic), and the cover plate carries a
// static track block that shows only with the cover on. So the
// hooking slider is drawn on its own short track at the stern,
// separate from the hatch panel, and this position animates it.
// Render and animation only: hookSliderPos is written by
// updateHookSlider and resetGame, read only by the boat draw code,
// and no physics, hook detection, towing, or refill code reads it.
// A top-level var like the rest of the game state so qa/e2e.mjs can
// read it. 0 is the unlatched end of the track, 1 the latched end.
var hookSliderPos = 0; // 0 = unlatched end, 1 = latched end
const HOOK_SLIDER_RATE = 3.2; // track traversals per second: a full slide takes about 0.31s
const REFILL_LOAD_MS = 150; // one bearing per 150ms while open and stopped
const REFILL_SPEED_LIMIT = 0.35; // px/frame: below this the boat is nearly stopped
let lastFrameMs = 0; // previous update() timestamp, for frame dt

// Fixed timestep simulation (phase 2, Bar A): the simulation advances in
// SIM_DT steps from an accumulator fed by the render frame time, so the
// physics outcome depends on simulated time, not on the display rate.
// Every physics constant in this file was tuned per 60Hz frame; one sim
// step spans SIM_STEP_SCALE of those frames, and rates convert through it
// (linear rates multiply, decays and stiffness compound in SubGeo).
const SIM_DT = 1 / 120; // seconds per simulation step
const SIM_STEP_SCALE = SIM_DT * 60; // 0.5: sim steps per tuned 60Hz frame
const MAX_FRAME_DT = 0.25; // seconds; longer frame gaps are clamped
const MAX_SIM_STEPS = 32; // per render frame; drops any deeper backlog
let simAccumulator = 0; // unconsumed frame time, in seconds

// Bob clock in sim time (W2): simulated milliseconds since reset,
// advanced one SIM_DT step at a time in stepSimulation. Buoy.draw
// reads this instead of Date.now, so the bob is deterministic in
// sim time and testable. Milliseconds, so the old Date.now() / 550
// rate is unchanged and nothing visible moves differently.
let simTimeMs = 0;

// Juice and feedback state (phase 2, Bar A). Render-only: these values
// are written and read only inside render() and its draw helpers, and
// no simulation code reads them, so they can never change a physics
// outcome. Wake points remember where the stern was and how fast the
// boat was moving; ripples remember where a deploy or hook happened.
// Flat stores (O1 flat-data): wake points and ripple rings live in
// preallocated typed arrays inside one store object each, so the
// render paths never allocate per frame. Top-level vars like
// bearings, so qa probes can read the stores from the page.
// Wake: a ring buffer of capacity 64 holding at most 60 live points
// (the old cap); head is the oldest live slot and count the live
// count, and drawing iterates oldest first from head. Ripple: live
// slots are 0 to count - 1 of capacity 128; the rgb strings ride in
// a preallocated plain array alongside the numeric fields.
const WAKE_CAPACITY = 64;
const WAKE_MAX_POINTS = 60;
var wakeTrail = {
    x: new Float64Array(WAKE_CAPACITY),
    y: new Float64Array(WAKE_CAPACITY),
    born: new Float64Array(WAKE_CAPACITY),
    speed: new Float64Array(WAKE_CAPACITY),
    angle: new Float64Array(WAKE_CAPACITY),
    head: 0,
    count: 0,
    capacity: WAKE_CAPACITY
};
const RIPPLE_CAPACITY = 128;
var rippleRings = {
    x: new Float64Array(RIPPLE_CAPACITY),
    y: new Float64Array(RIPPLE_CAPACITY),
    born: new Float64Array(RIPPLE_CAPACITY),
    maxR: new Float64Array(RIPPLE_CAPACITY),
    rgb: new Array(RIPPLE_CAPACITY),
    count: 0,
    capacity: RIPPLE_CAPACITY
};
let juicePrevBuoyCount = 0; // buoy count at the previous render
let juicePrevTowing = false; // towing flag at the previous render
let juicePrevBoatX = null; // boat position at the previous render
let juicePrevBoatY = null;
const WAKE_LIFE_MS = 1400; // a wake point widens and fades over this span
const WAKE_MIN_SPEED = 0.4; // px per tuned frame; below this no wake forms
const RIPPLE_LIFE_MS = 950; // a ripple ring expands and fades over this span

// Keyboard state tracking
let keys = {
    w: false,
    a: false,
    s: false,
    d: false
};

// Helper functions: thin aliases over the pure math in src/geometry.js
// (loaded via a script tag before game.js). The names stay as page globals
// because qa/e2e.mjs reads dist, circleCenter and chainRadius from the page.
function dist(a, b) {
    return SubGeo.dist(a, b);
}

function resetGame() {
    // Reset boat position and state
    boat.x = canvas.width / 2;
    boat.y = canvas.height / 2;
    boat.velocityX = 0;
    boat.velocityY = 0;
    boat.angle = 0;
    boat.angularVelocity = 0;
    boat.leftThrust = 0;
    boat.rightThrust = 0;
    
    // Clear all buoys
    boat.buoys = [];
    
    // Reset chain and towing state
    chainClosed = false;
    isTowing = false;
    towBuoy = null;
    towLinkLengths = [];
    ropeLinkLengths = [];
    lastUnhookTime = 0;
    settleCenter = null;
    settleRadius = 0;
    prevBoatDistanceToCenter = 0;
    boatIsInsideCircle = false;
    
    // Reset cannon ammo and clear in-flight bearings. The bearings
    // array instance is kept (the gate reads it across resets): only
    // its length goes to 0, and every pool slot becomes free again.
    ammo = CANNON_FULL_AMMO;
    bearings.length = 0;
    bearingFree.length = 0;
    for (let i = 0; i < bearingPool.length; i++) {
        bearingFree.push(bearingPool[i]);
    }

    // Reset the cannon swivel: no pointer aim yet, turret rests at the
    // boat heading (boat.angle was reset to 0 above).
    cannonAngle = boat.angle;
    cannonTargetAngle = boat.angle;
    pointerAimActive = false;
    
    // Reset the refill hatch: shut, panel closed, load timer zeroed
    hatchOpen = false;
    hatchSlide = 0;
    hatchLoadAcc = 0;

    // Reset the mechanical cover to its default: removed (off)
    coverOn = false;

    // Reset the rear hooking slider to the unlatched end of its track
    hookSliderPos = 0;

    // Drop any unconsumed frame time so a reset starts the clock clean
    simAccumulator = 0;
    simTimeMs = 0; // W2: a reset restarts the bob clock with the frame clock

    // Clear the visual stores with the clock restart. A ripple or wake
    // point born before the reset keeps its old born timestamp, so after
    // the restart now minus born goes negative and drawRipples computes
    // a negative radius, which ctx.arc rejects. The store instances are
    // kept (probes read them across resets): only the counts go to 0.
    rippleRings.count = 0;
    wakeTrail.head = 0;
    wakeTrail.count = 0;
    
    // Reset controls
    if (leftJet && rightJet) {
        leftJet.value = 0;
        rightJet.value = 0;
        const leftDisplay = document.getElementById('leftJetValue');
        const rightDisplay = document.getElementById('rightJetValue');
        if (leftDisplay) leftDisplay.innerText = '0';
        if (rightDisplay) rightDisplay.innerText = '0';
    }
    
    // Reset keyboard state
    keys.w = false;
    keys.a = false;
    keys.s = false;
    keys.d = false;
    
}

function circleCenter(buoys) {
    return SubGeo.circleCenter(buoys, { width: canvas.width, height: canvas.height });
}

function chainRadius(buoys) {
    return SubGeo.chainRadius(buoys, chainClosed);
}

function isInsideChain(point, buoys) {
    return SubGeo.isInsideChain(point, buoys);
}

function closingThreshold(buoys) {
    return SubGeo.closingThreshold(buoys, BUOY_SPACING * 1.5);
}

// Open-chain organization (Russ's Jun 3 2025 spec: buoys self-organize
// while the chain is laid, without wrecking the sailed path).
const LAY_SPRING = 0.025; // gentle gap-evening gain; damped below for stability
const LAY_MAX_OFFSET = 12; // px from the deployed position, the open-chain contract
const THRUST_PUFF_MIN = 0.004; // vertical impulse below this shows no puff; render-only filter

// Even each interior buoy's two neighbor gaps toward their mean. Ends keep
// their deployed spots: they anchor the sailed path, so the single-neighbor
// ends get no spring of their own. No centroid or ring forces here.
function organizeOpenChain(buoys, stepScale) {
    if (stepScale === undefined) stepScale = 1;
    for (let i = 1; i < buoys.length - 1; i++) {
        const b = buoys[i];
        const prev = buoys[i - 1];
        const next = buoys[i + 1];
        const g1 = dist(b, prev);
        const g2 = dist(b, next);
        // Unit vector along the chain from the previous to the next buoy.
        // Shifting the buoy along it by (g2 - g1) / 2 grows g1 and shrinks
        // g2 by the same amount, evening both toward their mean.
        let ux = next.x - prev.x;
        let uy = next.y - prev.y;
        const ul = Math.sqrt(ux * ux + uy * uy);
        if (ul < 0.001) continue;
        ux /= ul;
        uy /= ul;
        const shift = (g2 - g1) * 0.5 * LAY_SPRING * stepScale;
        b.vx += ux * shift;
        b.vy += uy * shift;
        // Render-only thruster activity note: records side and time,
        // never alters the velocity above.
        b.markThrust(ux * shift, uy * shift);
    }
    // Drag and integrate, mirroring applyThrusters' stability bounds
    const layDrag = SubGeo.scaleDecay(0.9, stepScale);
    for (let i = 0; i < buoys.length; i++) {
        const b = buoys[i];
        b.vx *= layDrag;
        b.vy *= layDrag;
        const velMag = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        if (velMag > 0.5) {
            const scale = 0.5 / velMag;
            b.vx *= scale;
            b.vy *= scale;
        }
        b.x += b.vx * stepScale;
        b.y += b.vy * stepScale;
    }
}

// Clamp a buoy's total offset from its deployed position. Runs after all
// forces so neither the spring nor a collision shove can break the contract.
function clampBuoyToDeployed(buoy) {
    const dx = buoy.x - buoy.deployX;
    const dy = buoy.y - buoy.deployY;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > LAY_MAX_OFFSET) {
        const scale = LAY_MAX_OFFSET / d;
        buoy.x = buoy.deployX + dx * scale;
        buoy.y = buoy.deployY + dy * scale;
        // Kill outward velocity so the buoy does not fight the clamp
        const nx = dx / d;
        const ny = dy / d;
        const outward = buoy.vx * nx + buoy.vy * ny;
        if (outward > 0) {
            buoy.vx -= outward * nx;
            buoy.vy -= outward * ny;
        }
    }
}

// Integrate a loose buoy that no chain path owns this step (a single
// deployed buoy has no neighbors to organize against and no ring to
// tidy). Water drag as a dt-based rate, the tidying velocity cap, then
// position, mirroring the stability bounds in applyThrusters. This is
// what carries a deploy-inherited velocity (D8) or a collision knock
// on a lone buoy; the open-chain clamp bounds the total travel after.
function integrateLooseBuoy(buoy, stepScale) {
    if (stepScale === undefined) stepScale = 1;
    const drag = SubGeo.scaleDecay(BUOY_WATER_DRAG, stepScale);
    buoy.vx *= drag;
    buoy.vy *= drag;
    const velMag = Math.sqrt(buoy.vx * buoy.vx + buoy.vy * buoy.vy);
    if (velMag > BUOY_MAX_SPEED) {
        const scale = BUOY_MAX_SPEED / velMag;
        buoy.vx *= scale;
        buoy.vy *= scale;
    }
    buoy.x += buoy.vx * stepScale;
    buoy.y += buoy.vy * stepScale;
    if (buoy.x < 0) buoy.x = 0;
    if (buoy.x > canvas.width) buoy.x = canvas.width;
    if (buoy.y < 0) buoy.y = 0;
    if (buoy.y > canvas.height) buoy.y = canvas.height;
}

// Buoy-buoy soft separation for loose buoys (open chain only; the caller
// checks). Overlapping pairs ease apart toward the sum of their radii:
// each step applies a dt-scaled share of the SubGeo.linkCorrection that
// would restore that distance, so buoys drift apart instead of snapping
// or stacking. Positional only; velocities are left to the drag paths.
function separateLooseBuoys(buoys, stepScale) {
    if (stepScale === undefined) stepScale = 1;
    const share = BUOY_SEPARATION_SHARE * stepScale;
    for (let i = 0; i < buoys.length; i++) {
        for (let j = i + 1; j < buoys.length; j++) {
            const a = buoys[i];
            const b = buoys[j];
            const minDist = a.radius + b.radius;
            if (dist(a, b) < minDist) {
                const corr = SubGeo.linkCorrection(a, b, minDist);
                a.x += corr.a.x * share;
                a.y += corr.a.y * share;
                b.x += corr.b.x * share;
                b.y += corr.b.y * share;
            }
        }
    }
}

// Segment lengths of a buoy chain, in link order. A closed chain also
// counts its closing segment (last buoy back to first); an open chain
// counts only the neighbor segments.
function segmentLengths(buoys, closed) {
    const lengths = [];
    const count = closed ? buoys.length : buoys.length - 1;
    for (let i = 0; i < count; i++) {
        lengths.push(dist(buoys[i], buoys[(i + 1) % buoys.length]));
    }
    return lengths;
}

// The verlet rope solver: one job, restore every link in the chain to
// its rest length. Each pass walks the links in order and applies the
// SubGeo.linkCorrection for that link, ROPE_ITERATIONS passes per sim
// step, so a pull on one buoy propagates through its neighbors in the
// same step instead of through per-case springs. The corrections are
// positional (verlet style): callers that track velocity read it back
// from the actual displacement after the solve. An anchor buoy (the
// tow hook) does not move: its link partner takes the full correction,
// so the solve never undoes the hook spring step that moved it. A rest
// length list that does not match the link count means the chain
// changed shape since capture: the solve is skipped, never guessed.
// Preallocated flat buffers for the rope solve (O1 flat-data): the
// buoy positions move into ropePositions as interleaved x, y values,
// SubGeo.ropeStepArrays solves into ropeOut, and the results write
// back onto the buoy objects, so the solve allocates nothing per
// step. Capacity is in buoys and starts at 512; it grows once, to
// the next doubling, only if a chain ever exceeds it.
let ropeCapacity = 512;
let ropePositions = new Float64Array(ropeCapacity * 2);
let ropeOut = new Float64Array(ropeCapacity * 2);

function ensureRopeCapacity(n) {
    if (n <= ropeCapacity) return;
    let next = ropeCapacity;
    while (next < n) next *= 2;
    ropePositions = new Float64Array(next * 2);
    ropeOut = new Float64Array(next * 2);
    ropeCapacity = next;
}

function solveRopeConstraints(buoys, restLengths, closed, anchor, iterations) {
    if (iterations === undefined) iterations = ROPE_ITERATIONS;
    const anchorIndex = anchor ? buoys.indexOf(anchor) : -1;
    const n = buoys.length;
    ensureRopeCapacity(n);
    for (let i = 0; i < n; i++) {
        ropePositions[i * 2] = buoys[i].x;
        ropePositions[i * 2 + 1] = buoys[i].y;
    }
    SubGeo.ropeStepArrays(ropePositions, n, restLengths, closed, anchorIndex, iterations, ropeOut);
    for (let i = 0; i < n; i++) {
        buoys[i].x = ropeOut[i * 2];
        buoys[i].y = ropeOut[i * 2 + 1];
    }
}

// Load assets
// Path is relative to index.html (the document), not to this script file.
function loadAssets() {
    waterImage = new Image();
    waterImage.src = 'assets/path_to_water_image.jpeg';
    waterImage.onload = function() {
        drawWater();
    };
}

// O3 static layer cache: the water and the faint grid never
// change, so they are baked once into an offscreen canvas in
// world space (800 by 600, identity transform). Per frame
// drawWater is one drawImage of that layer, inside the iso
// transform where the water drew before. If the water image
// loads after a fallback bake, the next drawWater rebakes.
const staticLayer = document.createElement('canvas');
staticLayer.width = 800;
staticLayer.height = 600;
const staticCtx = staticLayer.getContext('2d');
let staticBaked = false;
let staticUsedImage = false;

function bakeStaticLayer() {
    // The old drawWater body, moved faithfully: the loaded image
    // over the world rect, or the fallback fill. A broken image
    // passed to drawImage throws InvalidStateError, so the image
    // is drawn only when it actually loaded.
    staticUsedImage = !!(waterImage && waterImage.complete && waterImage.naturalWidth > 0);
    if (staticUsedImage) {
        staticCtx.drawImage(waterImage, 0, 0, 800, 600);
    } else {
        staticCtx.fillStyle = '#2b7f8f';
        staticCtx.fillRect(0, 0, 800, 600);
    }
    // Faint diamond grid: world lines every 100px, one path, the
    // same lines render() used to stroke every frame.
    staticCtx.beginPath();
    for (let g = 0; g <= 800; g += 100) { staticCtx.moveTo(g, 0); staticCtx.lineTo(g, 600); }
    for (let g = 0; g <= 600; g += 100) { staticCtx.moveTo(0, g); staticCtx.lineTo(800, g); }
    staticCtx.strokeStyle = 'rgba(255,255,255,0.07)';
    staticCtx.stroke();
    staticBaked = true;
}

function drawWater() {
    const imageReady = !!(waterImage && waterImage.complete && waterImage.naturalWidth > 0);
    if (!staticBaked || (imageReady && !staticUsedImage)) bakeStaticLayer();
    ctx.drawImage(staticLayer, 0, 0);
}

// O2 sprite pre-render: the static hull art (hull outline, armored
// deck plate and seams, stern jet exhaust blocks) is baked once per
// rotation bucket, 64 buckets over the full turn, into a 104 by 104
// offscreen canvas. Per frame the hull is one drawImage with no
// ctx.rotate; only the dynamic overlays still draw rotated.
// drawBoatHull is the single copy of the static art.
const boatHullSprites = new Array(64).fill(null);
function drawBoatHull(ctx, width, height) {
    // White armored hull (Jun 2025 mini battle boat): the same 66x72
    // outline as before, plated white with a dark armor rim.
    ctx.beginPath();
    ctx.moveTo(-width / 2, height / 2);
    ctx.lineTo(width / 2, height / 2);
    ctx.lineTo(width / 2, -height / 2 + 20);
    ctx.lineTo(0, -height / 2);
    ctx.lineTo(-width / 2, -height / 2 + 20);
    ctx.closePath();
    ctx.fillStyle = '#f4f6f8';
    ctx.fill();
    ctx.strokeStyle = '#7d8890';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Armored deck: an inset plate with seam lines between armor panels.
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-width / 2 + 5, height / 2 - 5);
    ctx.lineTo(width / 2 - 5, height / 2 - 5);
    ctx.lineTo(width / 2 - 5, -height / 2 + 24);
    ctx.lineTo(0, -height / 2 + 5);
    ctx.lineTo(-width / 2 + 5, -height / 2 + 24);
    ctx.closePath();
    ctx.fillStyle = '#e3e8ed';
    ctx.fill();
    ctx.strokeStyle = '#b9c2c9';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    // Deck plate seams split the deck into three armor plates.
    ctx.beginPath();
    ctx.moveTo(-28, -14);
    ctx.lineTo(28, -14);
    ctx.moveTo(-28, 24);
    ctx.lineTo(28, 24);
    ctx.strokeStyle = '#c3ccd3';
    ctx.lineWidth = 1;
    ctx.stroke();
    // Stern jet exhaust blocks at the hull corners.
    ctx.fillStyle = '#3d444b';
    ctx.fillRect(-width / 2, height / 2 - 5, 5, 5);
    ctx.fillRect(width / 2 - 5, height / 2 - 5, 5, 5);
}
function boatHullSprite(bucket, width, height) {
    let cv = boatHullSprites[bucket];
    if (cv) return cv;
    cv = document.createElement('canvas');
    cv.width = 104;
    cv.height = 104;
    const c = cv.getContext('2d');
    c.translate(52, 52);
    c.rotate(bucket * (2 * Math.PI) / 64);
    drawBoatHull(c, width, height);
    boatHullSprites[bucket] = cv;
    return cv;
}

boat = {
    x: canvas.width / 2,
    y: canvas.height / 2,
    width: 66,   // Smaller width
    height: 72,  // Smaller height
    velocityX: 0,
    velocityY: 0,
    mass: 4, // Physical body mass; a buoy is 1 (1/4 boat weight)
    angle: 0,
    angularVelocity: 0, // rad per tuned frame; damped, never set directly by input
    leftThrust: 0, // spooled thrust of the left jet, -1 to 1 (see updateBoat)
    rightThrust: 0, // spooled thrust of the right jet, -1 to 1
    
buoys: [],







deployBuoy: function() {
    // Deploy buoy at the back (stern) of the boat
    // The boat's front points in the direction of (angle - PI/2), so back is (angle + PI/2)
    const buoyX = this.x + (this.height / 2) * Math.cos(this.angle + Math.PI / 2);
    const buoyY = this.y + (this.height / 2) * Math.sin(this.angle + Math.PI / 2);
    const buoy = new Buoy(buoyX, buoyY);
    // D8 (transcript audit, ChatGPT Session 1): a newly deployed buoy
    // inherits the boat's current velocity at the moment of deploy.
    // The buoy physics paths (lay organization, tidying thrusters, the
    // loose-buoy integrator) then drag and cap it like any buoy motion,
    // and the open-chain clamp still bounds it to 12px from here.
    buoy.vx = this.velocityX;
    buoy.vy = this.velocityY;
    this.buoys.push(buoy);
},






draw: function() {
        ctx.save();
        ctx.translate(this.x, this.y);
        const hullBucket = ((Math.round(this.angle / (2 * Math.PI) * 64) % 64) + 64) % 64;
        // Iso: the sheared sprite is the top face, but it has no
        // sides, so the boat reads flat. Skirt extrudes the hull
        // outline straight down on screen (world (H,H) is screen
        // (0,H) under the iso matrix), drawn under the sprite.
        if (perspective === 'iso') {
            const H = 12; // hull side height, world px
            const rot = hullBucket * (2 * Math.PI) / 64;
            const cs = Math.cos(rot), sn = Math.sin(rot);
            const outline = [
                [-this.width / 2, this.height / 2],
                [this.width / 2, this.height / 2],
                [this.width / 2, -this.height / 2 + 20],
                [0, -this.height / 2],
                [-this.width / 2, -this.height / 2 + 20]
            ].map(function(p) {
                return [p[0] * cs - p[1] * sn, p[0] * sn + p[1] * cs];
            });
            ctx.fillStyle = '#8d979e';
            for (let i = 0; i < outline.length; i++) {
                const a = outline[i], b = outline[(i + 1) % outline.length];
                ctx.beginPath();
                ctx.moveTo(a[0], a[1]);
                ctx.lineTo(b[0], b[1]);
                ctx.lineTo(b[0] + H, b[1] + H);
                ctx.lineTo(a[0] + H, a[1] + H);
                ctx.closePath();
                ctx.fill();
            }
        }
        ctx.drawImage(boatHullSprite(hullBucket, this.width, this.height), -52, -52);
        ctx.rotate(this.angle);
        // Forward mini-cannon (Jun 2025 boat design): turret at the bow.
        // The barrel swivels at its own angle (cannonAngle), not the boat
        // angle: this draw call is already rotated by boat.angle, so the
        // barrel is drawn around the turret centre with the extra
        // rotation cannonAngle minus boat.angle, running along the local
        // -y axis of that rotated frame. fireCannon() fires along the
        // same cannonAngle (direction angle minus PI/2). The turret base
        // circles below are rotation invariant and stay in boat frame.
        ctx.save();
        ctx.translate(0, -23);
        ctx.rotate(cannonAngle - this.angle);
        ctx.fillStyle = '#39404a';
        ctx.fillRect(-3, -13, 6, 13);
        ctx.fillStyle = '#20252b';
        ctx.fillRect(-4, -13, 8, 3);
        ctx.restore();
        ctx.beginPath();
        ctx.arc(0, -23, 8, 0, 2 * Math.PI);
        ctx.fillStyle = '#39404a';
        ctx.fill();
        ctx.strokeStyle = '#20252b';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, -23, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#5d6670';
        ctx.fill();
        // Jet exhaust puffs (render-only): one plume per stern jet,
        // scaled by that jet's actual spooled thrust from updateBoat
        // (leftThrust and rightThrust), so a jet at full spool throws a
        // long plume and an idle jet throws none. Forward thrust throws
        // the plume astern (local +y); reverse thrust throws it ahead.
        // The length flickers slightly so the plume reads as spray.
        const exhaustNow = Date.now();
        const jetPlumes = [
            { cx: -this.width / 2 + 2.5, thrust: this.leftThrust, phase: 0 },
            { cx: this.width / 2 - 2.5, thrust: this.rightThrust, phase: 1.9 }
        ];
        for (const plume of jetPlumes) {
            const mag = Math.abs(plume.thrust);
            if (mag < 0.05) continue;
            const dir = plume.thrust >= 0 ? 1 : -1;
            const flick = 0.85 + 0.15 * Math.sin(exhaustNow / 40 + plume.phase);
            const len = (6 + 26 * mag) * flick;
            const baseY = this.height / 2;
            const halfW = 2 + 3.5 * mag;
            ctx.save();
            ctx.globalAlpha = 0.25 + 0.5 * mag;
            ctx.fillStyle = '#dff4fa';
            ctx.beginPath();
            ctx.moveTo(plume.cx - halfW, baseY);
            ctx.lineTo(plume.cx + halfW, baseY);
            ctx.lineTo(plume.cx, baseY + dir * len);
            ctx.closePath();
            ctx.fill();
            ctx.beginPath();
            ctx.ellipse(plume.cx, baseY + dir * len, halfW * 1.5, Math.max(2, len * 0.22), 0, 0, 2 * Math.PI);
            ctx.globalAlpha = (0.25 + 0.5 * mag) * 0.6;
            ctx.fill();
            ctx.restore();
        }

        // Glass ammo chamber on deck (Russ's Jun 2025 boat design): a
        // translucent rounded box holding one small circle per bearing left.
        // Spent slots stay as faint outlines so the chamber visibly depletes.
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(-22, -12, 44, 36, 6);
        ctx.fillStyle = 'rgba(170, 215, 235, 0.35)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(80, 120, 140, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        const slotX = [-15, -5, 5, 15];
        const slotY = [-5, 5, 15];
        for (let row = 0; row < 3; row++) {
            for (let col = 0; col < 4; col++) {
                const idx = row * 4 + col;
                const sx = slotX[col], sy = slotY[row];
                if (idx < ammo) {
                    ctx.beginPath();
                    ctx.arc(sx, sy, 3.5, 0, 2 * Math.PI);
                    ctx.fillStyle = '#4a4a55';
                    ctx.fill();
                    ctx.beginPath();
                    ctx.arc(sx - 1, sy - 1, 1.2, 0, 2 * Math.PI);
                    ctx.fillStyle = '#a9a9b5';
                    ctx.fill();
                } else {
                    ctx.beginPath();
                    ctx.arc(sx, sy, 3.5, 0, 2 * Math.PI);
                    ctx.strokeStyle = 'rgba(80, 120, 140, 0.25)';
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            }
        }
        ctx.restore();

        // Refill hatch on deck (Russ's Jun 2025 boat design): a garage-door
        // slider panel at the stern, just aft of the glass chamber. hatchSlide
        // 0 covers the opening; hatchSlide 1 slides the panel aside to
        // reveal it.
        const hatchW = 40, hatchH = 10, hatchX = -20, hatchY = 26;
        ctx.fillStyle = '#1d2b33';
        ctx.fillRect(hatchX, hatchY, hatchW, hatchH);
        ctx.strokeStyle = 'rgba(60, 90, 105, 0.8)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(hatchX, hatchY, hatchW, hatchH);
        const hatchPanelX = hatchX + hatchSlide * hatchW;
        ctx.fillStyle = '#8d8d96';
        ctx.fillRect(hatchPanelX, hatchY, hatchW, hatchH);
        ctx.strokeStyle = '#5c5c66';
        ctx.lineWidth = 1;
        ctx.strokeRect(hatchPanelX, hatchY, hatchW, hatchH);
        for (let s = 1; s < 3; s++) {
            const slatY = hatchY + (hatchH / 3) * s;
            ctx.beginPath();
            ctx.moveTo(hatchPanelX, slatY);
            ctx.lineTo(hatchPanelX + hatchW, slatY);
            ctx.stroke();
        }

        // Rear hooking slider on its own track at the stern: a short
        // recessed slot across the stern between the glass chamber and
        // the refill hatch panel, separate from the hatch. The block
        // rides the slot by hookSliderPos: at the port end (local -x)
        // while unlatched, at the starboard end while latched, with a
        // small working jitter under tow load once it sits latched.
        // Drawn after the hatch and before the cover plate, so the
        // cover hides it along with the chamber and hatch. Render
        // only: the position is drawn here and read nowhere else.
        const hookSlotX = -27, hookSlotY = 20, hookSlotW = 54, hookSlotH = 7;
        ctx.fillStyle = '#22303a';
        ctx.fillRect(hookSlotX, hookSlotY, hookSlotW, hookSlotH);
        ctx.strokeStyle = '#10181e';
        ctx.lineWidth = 1;
        ctx.strokeRect(hookSlotX, hookSlotY, hookSlotW, hookSlotH);
        ctx.strokeStyle = 'rgba(190, 215, 225, 0.55)';
        ctx.beginPath();
        ctx.moveTo(hookSlotX + 2, hookSlotY + hookSlotH / 2);
        ctx.lineTo(hookSlotX + hookSlotW - 2, hookSlotY + hookSlotH / 2);
        ctx.stroke();
        let hookJitter = 0;
        if (isTowing && hookSliderPos >= 1) {
            hookJitter = Math.sin(Date.now() / 43) * 0.8;
        }
        const hookBlockCx = -19 + hookSliderPos * 38 + hookJitter;
        ctx.fillStyle = '#d97b26';
        ctx.fillRect(hookBlockCx - 6, hookSlotY - 1, 12, hookSlotH + 2);
        ctx.strokeStyle = '#5e3a10';
        ctx.lineWidth = 1;
        ctx.strokeRect(hookBlockCx - 6, hookSlotY - 1, 12, hookSlotH + 2);
        ctx.beginPath();
        ctx.arc(hookBlockCx, hookSlotY + hookSlotH / 2, 1.6, 0, 2 * Math.PI);
        ctx.fillStyle = '#5e3a10';
        ctx.fill();

        // Mechanical top cover, cover ON state only: an armored deck
        // plate over the mid-deck, drawn after the chamber and hatch
        // above so it covers both. The plate spans y -14 to 36 and
        // x -26 to 26: the cannon turret at y -23 sits forward of it
        // and stays fully visible, and the stern corners stay clear.
        // Render only: nothing here changes any simulated value.
        if (coverOn) {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(-26, -14, 52, 50, 4);
            ctx.fillStyle = '#969ea6';
            ctx.fill();
            ctx.strokeStyle = '#4e565e';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-26, 11);
            ctx.lineTo(26, 11);
            ctx.strokeStyle = '#767f87';
            ctx.lineWidth = 1;
            ctx.stroke();
            // Rear slider track on the plate at the stern: two rails
            // running across the rear of the plate, visible with the
            // cover on even though the hatch under the plate is not.
            ctx.strokeStyle = '#3f464d';
            ctx.lineWidth = 2;
            for (const trackY of [29, 33]) {
                ctx.beginPath();
                ctx.moveTo(-18, trackY);
                ctx.lineTo(18, trackY);
                ctx.stroke();
            }
            ctx.fillStyle = '#59616a';
            ctx.fillRect(-5, 27, 10, 8);
            // 8 screw heads: six on the plate (corners and mid sides)
            // and two on the hull rim beside the plate, per the
            // blueprint deck detail. Small circles with a slot line.
            const screwHeads = [
                [-22, -10], [22, -10],
                [-22, 11], [22, 11],
                [-22, 32], [22, 32],
                [-30, 24], [30, 24]
            ];
            for (const screw of screwHeads) {
                ctx.beginPath();
                ctx.arc(screw[0], screw[1], 2.2, 0, 2 * Math.PI);
                ctx.fillStyle = '#6b747c';
                ctx.fill();
                ctx.strokeStyle = '#343a40';
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(screw[0] - 1.4, screw[1]);
                ctx.lineTo(screw[0] + 1.4, screw[1]);
                ctx.stroke();
            }
            ctx.restore();
        }

        // Handle lever from the blueprint: a small deck detail at the
        // starboard deck edge, drawn in both cover states (after the
        // cover plate, so it stays visible with the cover on). Its
        // function was never stated, so it is visual only: no input,
        // physics, ammo, or refill code reads or moves it.
        ctx.save();
        ctx.beginPath();
        ctx.arc(25, 6, 3, 0, 2 * Math.PI);
        ctx.fillStyle = '#39404a';
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(25, 6);
        ctx.lineTo(28, -3);
        ctx.strokeStyle = '#39404a';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(28, -3, 2.5, 0, 2 * Math.PI);
        ctx.fillStyle = '#c8552e';
        ctx.fill();
        ctx.restore();

        ctx.restore();
    }    
};


function drawChain(buoys) {
    if (buoys.length < 2) return;  // We need at least two buoys to draw a chain

    ctx.beginPath();
    ctx.moveTo(buoys[0].x, buoys[0].y);

    for (let i = 1; i < buoys.length; i++) {
        ctx.lineTo(buoys[i].x, buoys[i].y);
    }
    
    // Only connect back to origin if chain is closed
    if (chainClosed) {
        ctx.lineTo(buoys[0].x, buoys[0].y);
    }
    
    // Green when closed, red when open
    ctx.strokeStyle = chainClosed ? 'green' : 'red';
    ctx.lineWidth = 2;
    ctx.stroke();
}

// HUD readout of chain state. Updates the page text only when the values
// change, so the game loop does not churn the DOM every frame.
const chainHud = document.getElementById('chainHud');
let lastHudText = '';

function updateChainHud() {
    if (!chainHud) return;
    const sep = ' · ';
    let text = 'R.O.P.E.: ' + (chainClosed ? 'CLOSED' : 'OPEN') +
        sep + 'Buoys: ' + boat.buoys.length;
    if (chainClosed) {
        text += sep + 'Ring radius: ' + chainRadius(boat.buoys).toFixed(1);
    }
    text += sep + 'Towing: ' + (isTowing ? 'yes' : 'no');
    text += sep + 'View: ' + (perspective === 'iso' ? 'ISO' : 'TOP');
    if (text !== lastHudText) {
        lastHudText = text;
        chainHud.textContent = text;
    }
}

const DEPLOY_DISTANCE = 30;  // Fixed distance from the boat's bow for the first buoy
const BUOY_SPACING = 20;    // Distance between consecutive buoys
const BOAT_DRAG = 0.015;
const MAX_SPEED = 3;
// Buoy dynamics (phase 2, Bar A): buoys are physical bodies with velocity
// and mass (boat 4, buoy 1). Boat-buoy contact is a circle impulse
// collision (SubGeo.collisionImpulse) with this restitution, so the boat
// knocks a buoy and loses a little speed instead of passing through or
// stopping dead. Loose buoys also feel water drag as a dt-based rate and
// a soft buoy-buoy separation that restores the sum of their radii.
const BUOY_RESTITUTION = 0.35; // bounciness of a boat-buoy impulse
const BUOY_WATER_DRAG = 0.95; // loose-buoy velocity decay per tuned frame, the tidying drag rate
const BUOY_MAX_SPEED = 2; // px per tuned frame, the tidying velocity cap
const BUOY_SEPARATION_SHARE = 0.25; // share of a buoy-buoy overlap correction applied per tuned frame: soft, not a snap

// Wrap an angle difference to the range -PI to PI, so the cannon
// always slews the short way around. Minimal local helper: this item
// does not touch src/geometry.js.
function wrapAngleDiff(diff) {
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return diff;
}

// Advance the cannon swivel for one fixed simulation step (dtSec is
// SIM_DT). Until the pointer first aims, the cannon rests at the boat
// heading. Once aiming, the target is the pointer direction from the
// boat, recomputed each step so it tracks a moving boat too, and the
// cannon turns toward it at CANNON_SLEW_RATE: the turn is simulated
// in dt, not snapped per render frame.
function updateCannonAngle(dtSec) {
    if (!pointerAimActive) {
        cannonAngle = boat.angle;
        cannonTargetAngle = boat.angle;
        return;
    }
    cannonTargetAngle = Math.atan2(pointerY - boat.y, pointerX - boat.x) + Math.PI / 2;
    const diff = wrapAngleDiff(cannonTargetAngle - cannonAngle);
    const maxStep = CANNON_SLEW_RATE * dtSec;
    if (Math.abs(diff) <= maxStep) {
        cannonAngle = cannonTargetAngle;
    } else {
        cannonAngle += Math.sign(diff) * maxStep;
    }
}

// Advance the rear hooking slider for one fixed simulation step
// (dtSec is SIM_DT). The target is the hook state and nothing else:
// latched while towing, unlatched otherwise. The position moves
// toward the target at HOOK_SLIDER_RATE in simulated time, the same
// dt-based style as the cannon slew above, so the slider slides to
// the latched end when the hook engages, sits latched while towing,
// and slides back on unhook, at the same speed at any display rate.
// No manual control moves it: no key was ever stated for it.
function updateHookSlider(dtSec) {
    const target = isTowing ? 1 : 0;
    const maxStep = HOOK_SLIDER_RATE * dtSec;
    if (hookSliderPos < target) {
        hookSliderPos = Math.min(target, hookSliderPos + maxStep);
    } else if (hookSliderPos > target) {
        hookSliderPos = Math.max(target, hookSliderPos - maxStep);
    }
}

// Pointer aim: records the pointer position in world coordinates
// (canvas pixel back through the iso view via SubGeo.fromIso) and
// starts the swivel tracking it. The slew runs in stepSimulation.
function recordPointerAim(event) {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const px = (event.clientX - rect.left) * (canvas.width / rect.width);
    const py = (event.clientY - rect.top) * (canvas.height / rect.height);
    let w;
    if (perspective === 'iso') {
        w = SubGeo.fromIso((px - ISO_OFF_X) / ISO_SCALE, (py - ISO_OFF_Y) / ISO_SCALE);
    } else {
        w = { x: px, y: py };
    }
    pointerX = w.x;
    pointerY = w.y;
    pointerAimActive = true;
}
canvas.addEventListener('mousemove', recordPointerAim);
canvas.addEventListener('pointermove', recordPointerAim);

// Fire one ball bearing from the turret along the cannon angle.
// Each shot spends one ammo; firing at zero does nothing.
function fireCannon() {
    if (ammo <= 0) return;
    ammo--;
    // Fire direction is the cannon's own angle: cannonAngle minus PI/2,
    // the same convention the barrel is drawn with. Before the pointer
    // first aims, cannonAngle rests at the boat heading, so this is
    // the old bow heading shot until then.
    const dx = Math.cos(cannonAngle - Math.PI / 2);
    const dy = Math.sin(cannonAngle - Math.PI / 2);
    // Spawn at the turret: the bow position (23px ahead of centre along
    // the boat heading, where the turret is drawn) plus the barrel
    // length along the cannon direction. With the cannon at rest this
    // lands 37px ahead of centre, matching the old 36px bow spawn.
    const fx = Math.cos(boat.angle - Math.PI / 2);
    const fy = Math.sin(boat.angle - Math.PI / 2);
    // Take a slot from the bearing pool: a free slot when one is
    // free, otherwise the oldest in-flight slot (bearings[0], moved
    // out by hand so the array instance and order of the rest hold).
    let slot;
    if (bearingFree.length > 0) {
        slot = bearingFree.pop();
    } else {
        slot = bearings[0];
        for (let i = 1; i < bearings.length; i++) {
            bearings[i - 1] = bearings[i];
        }
        bearings.length--;
    }
    slot.x = boat.x + 23 * fx + 14 * dx;
    slot.y = boat.y + 23 * fy + 14 * dy;
    slot.vx = dx * BEARING_SPEED;
    slot.vy = dy * BEARING_SPEED;
    slot.traveled = 0;
    bearings.push(slot);
}

// Bearings fly straight and despawn past max range. They are render and
// physics objects with no gameplay effect on buoys or the boat, kept away
// from the chain and tow logic entirely.
function updateBearings(stepScale) {
    if (stepScale === undefined) stepScale = 1;
    for (let i = bearings.length - 1; i >= 0; i--) {
        const b = bearings[i];
        b.x += b.vx * stepScale;
        b.y += b.vy * stepScale;
        b.traveled += BEARING_SPEED * stepScale;
        if (b.traveled >= BEARING_MAX_RANGE) {
            // Remove by swapping the last element into this place,
            // and return the finished slot to the bearing pool.
            const last = bearings.length - 1;
            bearings[i] = bearings[last];
            bearings.length--;
            bearingFree.push(b);
        }
    }
}

function drawBearings() {
    for (let i = 0; i < bearings.length; i++) {
        const b = bearings[i];
        ctx.beginPath();
        ctx.arc(b.x, b.y, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#4a4a55';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(b.x - 1, b.y - 1, 1.5, 0, 2 * Math.PI);
        ctx.fillStyle = '#a9a9b5';
        ctx.fill();
    }
}

function updateBoat(stepScale) {
    if (stepScale === undefined) stepScale = 1;
    const leftTarget = parseInt(leftJet.value, 10) / 100;
    const rightTarget = parseInt(rightJet.value, 10) / 100;

    // Jet spool: each jet's actual thrust eases toward its slider target
    // through SubGeo.spoolStep, which closes a dt-scaled share of the
    // remaining gap per step, spooling up slower than it winds down.
    // Thrust ramps up when a jet is opened and winds down when it is
    // cut, so the boat never gains or reverses thrust instantly. The
    // two jets spool independently.
    boat.leftThrust = SubGeo.spoolStep(boat.leftThrust, leftTarget, stepScale);
    boat.rightThrust = SubGeo.spoolStep(boat.rightThrust, rightTarget, stepScale);

    // Forward speed along the current heading, before this step's turn.
    // Steering effect is judged on it below.
    const preFx = Math.cos(boat.angle - Math.PI / 2);
    const preFy = Math.sin(boat.angle - Math.PI / 2);
    const preForward = boat.velocityX * preFx + boat.velocityY * preFy;

    // Angular dynamics: differential thrust accelerates the rotation,
    // water damps it, and the steering effect fades as forward speed
    // builds (less twitchy at speed; at low speed the differential is
    // undiminished, which is what turns the boat in place).
    const propulsionDifference = boat.leftThrust - boat.rightThrust;
    const steering = SubGeo.steeringStep(boat.angularVelocity, boat.angle, propulsionDifference, preForward, stepScale);
    boat.angularVelocity = steering.angularVelocity;
    boat.angle = steering.angle;

    // Velocity along the new heading: the pure step in geometry.js
    // splits forward and lateral, adds thrust, applies forward drag
    // and lateral grip, and recomposes the velocity.
    const totalPropulsion = (boat.leftThrust + boat.rightThrust) * 0.5;
    const velocity = SubGeo.velocityStep(boat.velocityX, boat.velocityY, boat.angle, totalPropulsion, stepScale);
    boat.velocityX = velocity.vx;
    boat.velocityY = velocity.vy;

    // Limit speed (velocity units stay per tuned frame)
    const speed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);
    if (speed > MAX_SPEED) {
        const ratio = MAX_SPEED / speed;
        boat.velocityX *= ratio;
        boat.velocityY *= ratio;
    }

    // Update boat's position
    boat.x += boat.velocityX * stepScale;
    boat.y += boat.velocityY * stepScale;

    // Keep the boat on screen (same safety bounds the buoys already have)
    if (boat.x < 0) boat.x = 0;
    if (boat.x > canvas.width) boat.x = canvas.width;
    if (boat.y < 0) boat.y = 0;
    if (boat.y > canvas.height) boat.y = canvas.height;
}


document.getElementById('leftJet').addEventListener('input', function() {
    document.getElementById('leftJetValue').innerText = this.value;
});

document.getElementById('rightJet').addEventListener('input', function() {
    document.getElementById('rightJetValue').innerText = this.value;
});

// One fixed simulation step of SIM_DT seconds. stepScale converts every
// rate that was tuned per 60Hz frame to this step (see the SIM_DT block).
// All gameplay physics lives here; rendering lives in render() and reads
// the state this leaves behind.
function stepSimulation(dtSec) {
    const stepScale = dtSec * 60;
    const dtMs = dtSec * 1000; // simulated milliseconds, for hatch timing
    simTimeMs += dtMs; // W2: the bob clock advances with the sim, never with wall time
    
    // Update jets from keyboard input (only if keys are pressed)
    if (keys.w || keys.a || keys.s || keys.d) {
        updateJetsFromKeyboard();
    }
    
    // Buoy physics and chain logic
    if (boat.buoys.length > 0) {
        const ctr = circleCenter(boat.buoys);
        const desiredR = chainRadius(boat.buoys);

        // While the chain is open, buoys hold the position where they were
        // deployed: the chain is the shape the player sailed. Once the chain
        // closes, the thrusters tidy it into an even circle, never while
        // towing. The tidying target is frozen when settling starts:
        // springing toward the live center and radius feeds back on itself
        // (buoys move out, perimeter and radius grow, buoys move out again)
        // and the ring ballooned to the canvas edges.
        if (chainClosed && !isTowing) {
            if (!settleCenter) {
                settleCenter = ctr;
                // Frozen target radius is the mean buoy distance from
                // the frozen center: the circle the ring actually
                // forms. chainRadius (perimeter over 2pi) is always
                // smaller than that circle for a polygon, so it
                // dragged a settled ring inward until thrust balanced
                // the rope solver (U9 measured 0.003% over 5s).
                let totalR = 0;
                for (let i = 0; i < boat.buoys.length; i++) {
                    totalR += dist(boat.buoys[i], settleCenter);
                }
                settleRadius = totalR / boat.buoys.length;
                // Freeze the ring's segment lengths with the settle
                // target. The rope solver below holds the ring to these
                // lengths, never to a live recomputed length, so the
                // ring cannot feed back on itself and balloon.
                ropeLinkLengths = segmentLengths(boat.buoys, true);
            }
            if (ropeLinkLengths.length !== boat.buoys.length) {
                // The ring gained a buoy since the freeze (a deploy
                // while closed): recapture once for the new ring.
                ropeLinkLengths = segmentLengths(boat.buoys, true);
            }
            const startX = boat.buoys.map(b => b.x);
            const startY = boat.buoys.map(b => b.y);
            for (let i = 0; i < boat.buoys.length; i++) {
                boat.buoys[i].applyThrusters(settleCenter, settleRadius, stepScale);
            }
            // Rope solve: the closed ring is a loop of links, so after
            // the thrusters integrate each buoy by its velocity, the
            // constraints restore every segment to its frozen length.
            // The ring shape and radius then hold from the links
            // themselves, not from the radial spring alone.
            solveRopeConstraints(boat.buoys, ropeLinkLengths, true, null);
            // Verlet read-back: velocity is this step's actual movement
            // (thruster step plus constraint correction), expressed per
            // tuned frame and capped like the thrusters cap it, so a
            // constraint push plays out as honest motion next step.
            for (let i = 0; i < boat.buoys.length; i++) {
                const b = boat.buoys[i];
                b.vx = (b.x - startX[i]) / stepScale;
                b.vy = (b.y - startY[i]) / stepScale;
                const velMag = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
                if (velMag > BUOY_MAX_SPEED) {
                    const scale = BUOY_MAX_SPEED / velMag;
                    b.vx *= scale;
                    b.vy *= scale;
                }
            }
        }

        // While the chain is open and not towing, buoys self-organize with
        // the lay spring: interior buoys even their neighbor gaps toward
        // their mean. Ends anchor the sailed path. No centroid or ring
        // forces while open.
        if (!chainClosed && !isTowing && boat.buoys.length > 1) {
            organizeOpenChain(boat.buoys, stepScale);
            // No rope solve while the chain is open, measured call: a
            // constraint pass on the open links (rest length set to the
            // mean gap, 3 iterations) evened the gaps during the deploy
            // sequence itself and then pinned buoys against the 12px
            // clamp, so the lay gap spread stopped shrinking (gate lay
            // check: spread 32.0 at deploy, 32.0 after 3s idle, LAY
            // FAIL). The lay spring above keeps shrinking the spread
            // through the whole idle window, so per the rope item rule
            // (replace a per-case spring only where constraints prove
            // equivalent or better) the open chain keeps its spring.
            // The rope solver owns the closed ring and the tow below,
            // where it measured better (see qa/rope.mjs).
        }

        // A lone loose buoy has no chain path to integrate it: give it
        // the plain body integration (drag, cap, move) so deploy
        // inheritance and collision knocks play out on it too.
        if (!chainClosed && !isTowing && boat.buoys.length === 1) {
            integrateLooseBuoy(boat.buoys[0], stepScale);
        }
        
        // Check if chain should close
        if (!chainClosed && boat.buoys.length > 2) {
            const firstBuoy = boat.buoys[0];
            const lastBuoy = boat.buoys[boat.buoys.length - 1];
            const distance = dist(firstBuoy, lastBuoy);
            const threshold = closingThreshold(boat.buoys);
            
            if (distance < threshold) {
                chainClosed = true;
            }
        }
        
        // Store previous distance for hook detection
        const currentDistanceToCenter = dist(boat, ctr);
        
        // Track if boat is inside or outside the circle. For a closed
        // chain, test the actual buoy polygon (plus a margin at the ring
        // itself, where the closing deploy happens): a single radius from
        // the center misjudges irregular loops, which made the tow hook
        // a coin flip depending on where the boat sat at closing time.
        const wasInsideCircle = boatIsInsideCircle;
        if (chainClosed && boat.buoys.length >= 3) {
            boatIsInsideCircle = isInsideChain(boat, boat.buoys);
        } else {
            boatIsInsideCircle = currentDistanceToCenter < desiredR;
        }
        
        // Hook detection - only when boat exits closed circle.
        // Skipped for 1s after an unhook (same immunity idea as buoy
        // collisions), otherwise a boat still drifting out re-hooks
        // on the same exit the player just unhooked from.
        if (chainClosed && !isTowing && boat.buoys.length > 0 && simTimeMs - lastUnhookTime > 1000) {
            // Check if boat just exited the circle (was inside, now outside)
            if (wasInsideCircle && !boatIsInsideCircle) {
                // Find nearest buoy to tow
                let nearestBuoy = boat.buoys[0];
                let minDist = dist(boat, nearestBuoy);
                
                for (let i = 1; i < boat.buoys.length; i++) {
                    const d = dist(boat, boat.buoys[i]);
                    if (d < minDist) {
                        minDist = d;
                        nearestBuoy = boat.buoys[i];
                    }
                }
                
                towBuoy = nearestBuoy;
                isTowing = true;
                // Capture the closed chain's segment lengths (including
                // the closing segment) so the tow spring's pull on the
                // hooked buoy propagates through the links at the shape
                // the chain had when it was hooked.
                towLinkLengths = [];
                for (let i = 0; i < boat.buoys.length; i++) {
                    towLinkLengths.push(dist(boat.buoys[i], boat.buoys[(i + 1) % boat.buoys.length]));
                }
                settleCenter = null; // Re-freeze at the drop-off point after unhook
            }
        }
        
        prevBoatDistanceToCenter = currentDistanceToCenter;
    }
    
    updateBoat(stepScale);

    // Cannon swivel, in the fixed step, after the boat has moved: while
    // unaimed it re-rests on the new heading, while aimed it slews a
    // dt-sized step toward the pointer.
    updateCannonAngle(dtSec);

    // Rear hooking slider animation, in the fixed step: a pure
    // function of the hook state (isTowing), written here and read
    // only by the draw code, so it can never feed back into physics.
    updateHookSlider(dtSec);

    // Collision detection between boat and buoys
    for (let i = 0; i < boat.buoys.length; i++) {
        const buoy = boat.buoys[i];
        
        // Skip collision if buoy was just deployed (collision immunity)
        const timeSinceDeployment = Date.now() - buoy.deployTime;
        if (timeSinceDeployment < buoy.collisionImmunity) {
            continue; // Skip this buoy
        }
        
        // Skip collision if boat is inside a closed circle (diving under)
        if (chainClosed && boatIsInsideCircle) {
            continue; // Boat can dive under buoys when inside circle
        }
        
        const collisionDistance = (boat.width / 2) + buoy.radius + 5; // 5 pixel buffer
        
        if (dist(boat, buoy) < collisionDistance) {
            // Calculate collision response
            const dx = boat.x - buoy.x;
            const dy = boat.y - buoy.y;
            const distance = Math.sqrt(dx * dx + dy * dy);
            
            if (distance > 0) {
                // Normalize collision vector
                const normalX = dx / distance;
                const normalY = dy / distance;
                
                // Push boat and buoy apart based on mass difference. The
                // positional push is a per-step move, so it scales with
                // the step span like every other position change. The
                // shares come from the masses (boat 4, buoy 1): each body
                // takes the share the other body's mass earns it, so the
                // boat gets 1/5 = 20% of the push and the buoy 4/5 = 80%.
                const invBoat = 1 / boat.mass;
                const invBuoy = 1 / buoy.mass;
                const invSum = invBoat + invBuoy;
                const pushForce = (collisionDistance - distance) * 0.5 * stepScale;
                
                // Move boat away from buoy (lighter push since boat is heavier)
                boat.x += normalX * pushForce * (invBoat / invSum);
                boat.y += normalY * pushForce * (invBoat / invSum);
                
                // Move buoy away from boat (stronger push since buoy is lighter)
                buoy.x -= normalX * pushForce * (invBuoy / invSum);
                buoy.y -= normalY * pushForce * (invBuoy / invSum);
                
                // Impulse collision (SubGeo.collisionImpulse, restitution
                // BUOY_RESTITUTION): the velocity exchange itself, not a
                // drag fudge. A head-on hit at speed 2 knocks the buoy to
                // 2.16 and drops the boat to 1.46; a glancing hit trades
                // only the normal component, and a separating contact
                // trades nothing. The buoy's gained velocity then plays
                // out through its normal path (lay organization while
                // open, tidying thrusters while closed, the loose
                // integrator when alone), bounded by the 12px open-chain
                // clamp and the frozen settle target respectively.
                const hit = SubGeo.collisionImpulse(
                    { x: boat.x, y: boat.y, vx: boat.velocityX, vy: boat.velocityY, mass: boat.mass },
                    { x: buoy.x, y: buoy.y, vx: buoy.vx, vy: buoy.vy, mass: buoy.mass },
                    BUOY_RESTITUTION
                );
                boat.velocityX = hit.a.vx;
                boat.velocityY = hit.a.vy;
                const deltaX = hit.b.vx - buoy.vx;
                const deltaY = hit.b.vy - buoy.vy;
                if (chainClosed && boat.buoys.length >= 3 && (deltaX !== 0 || deltaY !== 0)) {
                    // A buoy in the closed chain transfers the push into
                    // the chain: it keeps half of the gained velocity and
                    // each ring neighbor takes a quarter, so the total
                    // gained velocity (equal buoy masses) is conserved
                    // and the ring, not one buoy, absorbs the hit. The
                    // neighbors' tidying thrusters then settle the ring
                    // back onto its frozen target.
                    const n = boat.buoys.length;
                    const prev = boat.buoys[(i - 1 + n) % n];
                    const next = boat.buoys[(i + 1) % n];
                    buoy.vx += deltaX * 0.5;
                    buoy.vy += deltaY * 0.5;
                    prev.vx += deltaX * 0.25;
                    prev.vy += deltaY * 0.25;
                    next.vx += deltaX * 0.25;
                    next.vy += deltaY * 0.25;
                } else {
                    buoy.vx = hit.b.vx;
                    buoy.vy = hit.b.vy;
                }
            }
        }
    }

    // Buoy-buoy soft separation for loose buoys: overlapping open-chain
    // buoys ease apart toward touching distance. Runs before the clamp,
    // so separation can never push a buoy past its 12px contract either.
    if (!chainClosed && boat.buoys.length > 1) {
        separateLooseBuoys(boat.buoys, stepScale);
    }
    
    // Towing logic - spring on the hooked buoy, links carry the chain.
    // The spring (stiffness 0.3, from ChatGPT's breakdown of the Jun 2025
    // session) pulls only the hooked buoy toward the boat. The buoys are
    // an interconnected chain, so link corrections then restore each
    // segment to the length it had at hook time; the pull propagates
    // around the ring instead of translating it rigidly. The hooked
    // buoy is the spring's anchor during correction: its link partner
    // takes the full correction so the spring step is not undone.
    if (isTowing && towBuoy) {
        const startX = boat.buoys.map(b => b.x);
        const startY = boat.buoys.map(b => b.y);

        // TOW_SPRING_STIFFNESS is the share closed per tuned frame; the
        // per-step share compounds through SubGeo.scaleStiffness so the
        // spring closes the same share per second at any step rate.
        const stepStiffness = SubGeo.scaleStiffness(TOW_SPRING_STIFFNESS, stepScale);
        const step = SubGeo.springDisplacement(towBuoy, boat, stepStiffness);
        towBuoy.x += step.x;
        towBuoy.y += step.y;

        const n = boat.buoys.length;
        if (n > 1 && towLinkLengths.length === n) {
            // The tow is the rope solver with the hooked buoy as the
            // anchor: TOW_ROPE_ITERATIONS passes per step at 120 steps per
            // second carry the spring's pull around the ring.
            solveRopeConstraints(boat.buoys, towLinkLengths, true, towBuoy, TOW_ROPE_ITERATIONS);
        }

        // Velocity is this step's actual movement, expressed per tuned
        // frame (divided by the step span), so the tidying thrusters
        // inherit honest motion when the tow is released.
        for (let i = 0; i < n; i++) {
            boat.buoys[i].vx = (boat.buoys[i].x - startX[i]) / stepScale;
            boat.buoys[i].vy = (boat.buoys[i].y - startY[i]) / stepScale;
        }
    }

    // Clamp open-chain buoys to their deployed positions after all forces:
    // organization must never move a buoy more than 12px from where the
    // player put it.
    if (!chainClosed) {
        for (let i = 0; i < boat.buoys.length; i++) {
            clampBuoyToDeployed(boat.buoys[i]);
        }
    }

    // Refill hatch: while open and the boat is nearly stopped, accumulate
    // simulated time and load one bearing per REFILL_LOAD_MS, never past
    // CANNON_FULL_AMMO. The hatch auto-closes when the chamber fills, when
    // C is pressed again, or when the boat speeds up. The slide amount
    // animates toward 1 while open and 0 while closed, at a rate set by
    // the simulated step time so it animates in simulated seconds.
    const boatSpeed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);
    if (hatchOpen) {
        if (boatSpeed > REFILL_SPEED_LIMIT || ammo >= CANNON_FULL_AMMO) {
            hatchOpen = false; // sped up or chamber full: shut the hatch
        } else {
            hatchLoadAcc += dtMs;
            while (hatchLoadAcc >= REFILL_LOAD_MS && ammo < CANNON_FULL_AMMO) {
                hatchLoadAcc -= REFILL_LOAD_MS;
                ammo++;
            }
            if (ammo >= CANNON_FULL_AMMO) {
                hatchOpen = false; // just filled: shut the hatch
            }
        }
    }
    const hatchTarget = hatchOpen ? 1 : 0;
    hatchSlide += (hatchTarget - hatchSlide) * Math.min(1, dtMs / 120);
    hatchSlide = Math.max(0, Math.min(1, hatchSlide));

    // Cannon bearings: straight flight, despawn past max range.
    updateBearings(stepScale);
}

// Spawn one expanding ripple ring (render-only). Writes the next
// slot of the flat ripple store; when the store is full, the oldest
// live slot (smallest born) is overwritten instead.
function spawnRipple(x, y, maxR, rgb) {
    let idx;
    if (rippleRings.count < rippleRings.capacity) {
        idx = rippleRings.count;
        rippleRings.count++;
    } else {
        idx = 0;
        for (let i = 1; i < rippleRings.count; i++) {
            if (rippleRings.born[i] < rippleRings.born[idx]) idx = i;
        }
    }
    rippleRings.x[idx] = x;
    rippleRings.y[idx] = y;
    rippleRings.born[idx] = simTimeMs;
    rippleRings.maxR[idx] = maxR;
    rippleRings.rgb[idx] = rgb;
}

// Watch for the two events that raise ripples, seen from the render
// side: a new buoy appearing (deploy) and the towing flag flipping on
// (hook engaged). Detection lives here, not in the simulation, so the
// physics code stays untouched by the visuals.
function detectJuiceEvents() {
    if (boat.buoys.length > juicePrevBuoyCount) {
        for (let i = juicePrevBuoyCount; i < boat.buoys.length; i++) {
            spawnRipple(boat.buoys[i].x, boat.buoys[i].y, 36, '225, 245, 255');
        }
    }
    if (isTowing && !juicePrevTowing) {
        if (towBuoy) {
            spawnRipple(towBuoy.x, towBuoy.y, 58, '255, 214, 90');
        }
        spawnRipple(boat.x, boat.y, 46, '255, 214, 90');
    }
    juicePrevBuoyCount = boat.buoys.length;
    juicePrevTowing = isTowing;
}

// Record and draw the wake. A new point drops at the stern whenever the
// boat has moved a few pixels since the last one and is moving fast
// enough to raise a wake. Each point then widens and fades with age,
// scaled by the speed the boat had when the point was laid, so a fast
// pass leaves a broad, long trail and a slow drift leaves a faint one.
function drawWake() {
    // W3: the wake clock is sim time, not wall time. born is stamped
    // with simTimeMs and expiry compares against simTimeMs, so the
    // wake is deterministic in sim time and testable. Same 1400ms
    // life, same emission rule, nothing visible changes.
    const now = simTimeMs;
    const speed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);

    // A teleport (reset) starts a fresh trail instead of streaking the
    // wake across the jump: the ring buffer just empties, the store
    // and its arrays are never replaced.
    if (juicePrevBoatX !== null) {
        const jump = Math.sqrt((boat.x - juicePrevBoatX) * (boat.x - juicePrevBoatX) +
            (boat.y - juicePrevBoatY) * (boat.y - juicePrevBoatY));
        if (jump > 120) {
            wakeTrail.head = 0;
            wakeTrail.count = 0;
        }
    }
    juicePrevBoatX = boat.x;
    juicePrevBoatY = boat.y;

    if (speed > WAKE_MIN_SPEED) {
        const fx = Math.cos(boat.angle - Math.PI / 2);
        const fy = Math.sin(boat.angle - Math.PI / 2);
        const sternX = boat.x - fx * (boat.height / 2);
        const sternY = boat.y - fy * (boat.height / 2);
        let hasLast = false;
        let lastX = 0;
        let lastY = 0;
        if (wakeTrail.count > 0) {
            const lastIdx = (wakeTrail.head + wakeTrail.count - 1) % wakeTrail.capacity;
            hasLast = true;
            lastX = wakeTrail.x[lastIdx];
            lastY = wakeTrail.y[lastIdx];
        }
        if (!hasLast || Math.sqrt((sternX - lastX) * (sternX - lastX) + (sternY - lastY) * (sternY - lastY)) > 6) {
            let idx;
            if (wakeTrail.count < WAKE_MAX_POINTS) {
                idx = (wakeTrail.head + wakeTrail.count) % wakeTrail.capacity;
                wakeTrail.count++;
            } else {
                // At the cap the new point goes just past the tail
                // and the head advances, so the live window stays
                // a contiguous ring and the newest point is kept.
                idx = (wakeTrail.head + wakeTrail.count) % wakeTrail.capacity;
                wakeTrail.head = (wakeTrail.head + 1) % wakeTrail.capacity;
            }
            wakeTrail.x[idx] = sternX;
            wakeTrail.y[idx] = sternY;
            wakeTrail.born[idx] = now;
            wakeTrail.speed[idx] = speed;
            wakeTrail.angle[idx] = boat.angle;
        }
    }
    while (wakeTrail.count > 0 && now - wakeTrail.born[wakeTrail.head] > WAKE_LIFE_MS) {
        wakeTrail.head = (wakeTrail.head + 1) % wakeTrail.capacity;
        wakeTrail.count--;
    }

    for (let k = 0; k < wakeTrail.count; k++) {
        const idx = (wakeTrail.head + k) % wakeTrail.capacity;
        const px = wakeTrail.x[idx];
        const py = wakeTrail.y[idx];
        const pSpeed = wakeTrail.speed[idx];
        const pAngle = wakeTrail.angle[idx];
        const ageFrac = (now - wakeTrail.born[idx]) / WAKE_LIFE_MS;
        const halfW = 5 + pSpeed * 2.5 + ageFrac * 30;
        ctx.save();
        ctx.globalAlpha = (1 - ageFrac) * 0.34;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(px, py, halfW, halfW * 0.68, pAngle, 0, 2 * Math.PI);
        ctx.fill();
        ctx.restore();
    }
}

// Draw the ripple rings: each expands from its spawn point to its max
// radius while its stroke fades and thins, then it is dropped.
function drawRipples() {
    const now = simTimeMs;
    // Expiry removes a slot by swapping the last live slot into its
    // place, in the store itself: no filtered copy is ever built.
    let i = 0;
    while (i < rippleRings.count) {
        if (now - rippleRings.born[i] >= RIPPLE_LIFE_MS) {
            const last = rippleRings.count - 1;
            rippleRings.x[i] = rippleRings.x[last];
            rippleRings.y[i] = rippleRings.y[last];
            rippleRings.born[i] = rippleRings.born[last];
            rippleRings.maxR[i] = rippleRings.maxR[last];
            rippleRings.rgb[i] = rippleRings.rgb[last];
            rippleRings.count--;
        } else {
            i++;
        }
    }
    for (let j = 0; j < rippleRings.count; j++) {
        const ageFrac = (now - rippleRings.born[j]) / RIPPLE_LIFE_MS;
        const radius = 6 + ageFrac * rippleRings.maxR[j];
        ctx.save();
        ctx.globalAlpha = (1 - ageFrac) * 0.75;
        ctx.strokeStyle = 'rgba(' + rippleRings.rgb[j] + ', 1)';
        ctx.lineWidth = 2.5 * (1 - ageFrac) + 0.5;
        ctx.beginPath();
        ctx.arc(rippleRings.x[j], rippleRings.y[j], radius, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(rippleRings.x[j], rippleRings.y[j], radius * 0.62, 0, 2 * Math.PI);
        ctx.globalAlpha = (1 - ageFrac) * 0.45;
        ctx.stroke();
        ctx.restore();
    }
}

// Render the latest simulated state. Runs once per animation frame,
// however many sim steps the accumulator consumed for that frame.
function render() {
    // Deep water fills the whole canvas in screen space, so the
    // area outside the iso diamond is not blank.
    ctx.fillStyle = '#06222e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Iso view: fit the diamond, then the toIso matrix. All world
    // drawing below runs unchanged in world coordinates. Top-down
    // uses the identity transform: the 800 by 600 world maps 1:1
    // onto the canvas, so nothing is applied here.
    ctx.save();
    if (perspective === 'iso') {
        ctx.translate(ISO_OFF_X, ISO_OFF_Y);
        ctx.scale(ISO_SCALE, ISO_SCALE);
        ctx.transform(1, 0.5, -1, 0.5, 0, 0);
    }
    drawWater();

    // Juice layer: event ripples and the wake sit on the water, under
    // the boat and buoys. All of it is drawn from state, never fed back.
    detectJuiceEvents();
    drawRipples();
    drawWake();

    // Painter order: the boat and the deployed buoys draw far to
    // near by iso depth, keyed by SubGeo.depthKey(x, y) ascending
    // (larger x + y sits lower on screen and draws later). Buoy body
    // color reports chain state; draw() picks it per buoy. The list
    // lives in the reused drawPool: fill order is boat first, then
    // buoys in order, and the insertion sort is stable, so equal
    // keys keep that order, matching the old per-frame list sort.
    const drawCount = boat.buoys.length + 1;
    while (drawPool.length < drawCount) drawPool.push({ key: 0, obj: null });
    drawPool[0].key = SubGeo.depthKey(boat.x, boat.y);
    drawPool[0].obj = boat;
    for (let i = 0; i < boat.buoys.length; i++) {
        drawPool[i + 1].key = SubGeo.depthKey(boat.buoys[i].x, boat.buoys[i].y);
        drawPool[i + 1].obj = boat.buoys[i];
    }
    for (let i = 1; i < drawCount; i++) {
        const entry = drawPool[i];
        let j = i - 1;
        while (j >= 0 && drawPool[j].key > entry.key) {
            drawPool[j + 1] = drawPool[j];
            j--;
        }
        drawPool[j + 1] = entry;
    }
    for (let i = 0; i < drawCount; i++) {
        if (drawPool[i].obj === boat) {
            boat.draw();
        } else {
            drawPool[i].obj.draw(ctx);
        }
    }

    drawChain(boat.buoys);

    drawBearings();

    updateChainHud();
    ctx.restore();
}

// The render loop: feed the real frame time into the accumulator, run as
// many whole SIM_DT steps as it holds, then render the latest state. A
// slow frame runs more steps, a fast frame may run none, and the
// simulated outcome depends only on total simulated time.
function update(nowMs) {
    if (typeof nowMs !== 'number') nowMs = performance.now();
    if (lastFrameMs <= 0) lastFrameMs = nowMs;
    let frameDtSec = (nowMs - lastFrameMs) / 1000;
    lastFrameMs = nowMs;
    if (frameDtSec < 0) frameDtSec = 0;
    if (frameDtSec > MAX_FRAME_DT) frameDtSec = MAX_FRAME_DT;

    simAccumulator += frameDtSec;
    let steps = 0;
    while (simAccumulator >= SIM_DT && steps < MAX_SIM_STEPS) {
        stepSimulation(SIM_DT);
        simAccumulator -= SIM_DT;
        steps++;
    }
    if (steps >= MAX_SIM_STEPS) simAccumulator = 0; // drop an unpayable backlog

    render();
    requestAnimationFrame(update);
}

function init() {
    loadAssets();
    update();
}

init();



function updateJetsFromKeyboard() {
    // Safety check - make sure DOM elements exist
    if (!leftJet || !rightJet) return;
    
    try {
        // The one input reader: read the DOM sliders and the keys global,
        // let the pure input map do the math, write the targets back.
        // Per tuned frame; the caller runs once per sim step, so pass the
        // step span to keep the jet ramp rate per second unchanged.
        const targets = SubGeo.inputTargets(
            keys,
            { left: parseInt(leftJet.value, 10), right: parseInt(rightJet.value, 10) },
            SIM_STEP_SCALE
        );
        const leftJetValue = targets.leftTarget;
        const rightJetValue = targets.rightTarget;

        // Update sliders and display
        leftJet.value = leftJetValue;
        rightJet.value = rightJetValue;

        const leftDisplay = document.getElementById('leftJetValue');
        const rightDisplay = document.getElementById('rightJetValue');
        if (leftDisplay) leftDisplay.innerText = leftJetValue;
        if (rightDisplay) rightDisplay.innerText = rightJetValue;
    } catch (error) {
        console.error("Error in updateJetsFromKeyboard:", error);
    }
}

document.addEventListener('keydown', function(event) {
    const key = event.key.toLowerCase();
    
    if (key === ' ') {  // Space key
        event.preventDefault(); // Prevent page scroll
        
        if (isTowing) {
            // Unhook
            isTowing = false;
            towBuoy = null;
            towLinkLengths = [];
            lastUnhookTime = simTimeMs;
        } else {
            // Deploy buoy
            boat.deployBuoy();
        }
    }
    
    if (key === 'r') {  // Reset key
        event.preventDefault();
        resetGame();
    }
    
    if (key === 'f') {  // Fire the mini-cannon
        fireCannon();
    }
    
    if (key === 'c') {  // Toggle the refill hatch
        hatchOpen = !hatchOpen;
        if (hatchOpen) {
            hatchLoadAcc = 0;
        }
    }

    if (key === 'v') {  // Toggle the mechanical top cover (render only)
        coverOn = !coverOn;
    }

    if (key === 't') {  // Toggle perspective iso / top-down (render only)
        perspective = perspective === 'iso' ? 'top' : 'iso';
    }
    
    // WASD controls
    if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
        event.preventDefault();
        keys[key] = true;
    }
});

document.addEventListener('keyup', function(event) {
    const key = event.key.toLowerCase();
    
    // WASD controls
    if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
        keys[key] = false;
    }
});