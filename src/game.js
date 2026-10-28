const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const leftJet = document.getElementById('leftJet');
const rightJet = document.getElementById('rightJet');



function Buoy(x, y) {
    this.x = x;
    this.y = y;
    this.deployX = x; // Deployed position: open-chain organization never moves a buoy more than 12px from here
    this.deployY = y;
    this.vx = 0;  // Velocity x
    this.vy = 0;  // Velocity y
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

    // Record which top/bottom thruster fired for a thrust impulse (tx, ty).
    // Exhaust exits opposite the push, so a downward push means the top
    // thruster fired and an upward push means the bottom one did. Render-only.
    this.markThrust = function(tx, ty) {
        const now = Date.now();
        if (ty > THRUST_PUFF_MIN) {
            this.thrustTopAt = now;
        } else if (ty < -THRUST_PUFF_MIN) {
            this.thrustBottomAt = now;
        }
    };

    this.draw = function(ctx) {
        // Draw cylindrical buoy with 3D effect

        // Buoy body color reports chain state (Jun 2025 session rendering
        // guidance): orange while the chain is open, green once it is
        // closed, yellow for the tow target buoy while towing. Towing takes
        // precedence over closed. Render-only: no physics reads this.
        let bodyColor = chainClosed ? 'green' : 'orange';
        if (isTowing && towBuoy === this) {
            bodyColor = 'yellow';
        }
        
        // Bottom ellipse (shadow)
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = this.shadowColor;
        ctx.fill();

        // Link arms: rigid struts protruding from both sides of the body
        // at mid-height, tipped with a hook knob, so neighboring buoys
        // link to each other (from Russ's sketch, the enlarged buoy
        // detail). Drawn before the body so the roots tuck under it.
        // Render-only: collision and chain logic do not read these.
        ctx.fillStyle = '#3a3a42';
        const armLen = 7; // how far each arm sticks out past the body
        const armH = 3; // arm thickness
        ctx.fillRect(this.x - this.radius - armLen, this.y - armH/2, armLen, armH);
        ctx.fillRect(this.x + this.radius, this.y - armH/2, armLen, armH);
        ctx.beginPath();
        ctx.arc(this.x - this.radius - armLen, this.y, 2.2, 0, 2 * Math.PI);
        ctx.arc(this.x + this.radius + armLen, this.y, 2.2, 0, 2 * Math.PI);
        ctx.fill();

        // Main cylinder body
        ctx.fillStyle = bodyColor;
        ctx.fillRect(this.x - this.radius, this.y - this.height/2, this.radius * 2, this.height);
        
        // Top ellipse (highlight)
        ctx.beginPath();
        ctx.ellipse(this.x, this.y - this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = bodyColor;
        ctx.fill();
        
        // Top highlight for 3D effect
        ctx.beginPath();
        ctx.ellipse(this.x, this.y - this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = 'lightblue';
        ctx.fill();

        // Ribbing: horizontal bands across the body, as drawn on the
        // enlarged buoy in Russ's sketch. A translucent dark stroke so
        // the bands read on every state color. Render-only.
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.lineWidth = 1.6;
        for (const ribY of [-this.height/4, 0, this.height/4]) {
            ctx.beginPath();
            ctx.moveTo(this.x - this.radius, this.y + ribY);
            ctx.lineTo(this.x + this.radius, this.y + ribY);
            ctx.stroke();
        }

        // Thruster housings: small triangles at the top and bottom of the
        // buoy (from Russ's sketch), along the buoy's vertical axis.
        const hw = this.radius * 0.55; // half-width of the housing base
        const hh = 7; // housing height
        ctx.fillStyle = '#3a3a42';
        ctx.beginPath();
        ctx.moveTo(this.x - hw, this.y - this.height/2 - 1);
        ctx.lineTo(this.x + hw, this.y - this.height/2 - 1);
        ctx.lineTo(this.x, this.y - this.height/2 - 1 - hh);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(this.x - hw, this.y + this.height/2 + 1);
        ctx.lineTo(this.x + hw, this.y + this.height/2 + 1);
        ctx.lineTo(this.x, this.y + this.height/2 + 1 + hh);
        ctx.closePath();
        ctx.fill();

        // Exhaust puffs: a short puff on the firing side that fades within
        // 200ms after the thruster last fired. Render-only, reads timestamps.
        const now = Date.now();
        let age = now - this.thrustTopAt;
        if (age < 200) {
            const life = 1 - age / 200;
            const tipY = this.y - this.height/2 - 1 - hh;
            const len = 8 + 12 * life;
            ctx.save();
            ctx.globalAlpha = 0.8 * life;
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
            const len = 8 + 12 * life;
            ctx.save();
            ctx.globalAlpha = 0.8 * life;
            ctx.fillStyle = '#ffcf7a';
            ctx.beginPath();
            ctx.moveTo(this.x - hw * 0.7, tipY);
            ctx.lineTo(this.x + hw * 0.7, tipY);
            ctx.lineTo(this.x, tipY + len);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
    };

    this.applyThrusters = function(center, desiredR) {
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
            
            // Apply thrust toward desired position (reduced force)
            const thrustX = (desiredX - this.x) * 0.01; // Reduced from 0.03
            const thrustY = (desiredY - this.y) * 0.01;
            
            // Limit thrust magnitude
            const thrustMag = Math.sqrt(thrustX * thrustX + thrustY * thrustY);
            let effX = thrustX;
            let effY = thrustY;
            if (thrustMag > 0.5) { // Max thrust limit
                const scale = 0.5 / thrustMag;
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
        
        // Apply drag
        this.vx *= 0.95; // Increased drag from 0.97
        this.vy *= 0.95;
        
        // Limit velocity magnitude
        const velMag = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
        if (velMag > 2) { // Max velocity limit
            const scale = 2 / velMag;
            this.vx *= scale;
            this.vy *= scale;
        }
        
        // Update position
        this.x += this.vx;
        this.y += this.vy;
        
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

// New globals for buoy chain mechanics
let chainClosed = false;
let isTowing = false;
let towBuoy = null;
let towLinkLengths = []; // Segment lengths of the closed chain, captured at hook time
const TOW_SPRING_STIFFNESS = 0.3; // Tow spring on the hooked buoy (ChatGPT breakdown, Jun 2025 session)
let lastUnhookTime = 0; // Hook detection pauses briefly after an unhook
let settleCenter = null; // Frozen tidying target for a closed chain
let settleRadius = 0;
let prevBoatDistanceToCenter = 0;
let boatIsInsideCircle = false;

// Mini-cannon ammo and in-flight ball bearings (Russ's Jun 2025 boat
// design). Top-level globals like the rest of the game state so qa/e2e.mjs
// can read them; var at top level also exposes window.ammo/window.bearings.
var ammo = 12; // bearings left in the glass chamber; full is 12
var bearings = []; // in-flight bearings: {x, y, vx, vy, traveled}
const CANNON_FULL_AMMO = 12;
const BEARING_SPEED = 7; // px per frame along the boat's heading
const BEARING_MAX_RANGE = 420; // px of straight travel before despawn

// Garage-door refill hatch (Russ's Jun 2025 boat design): C toggles the
// hatch open, and bearings load through it while the boat is nearly
// stopped. Top-level globals like ammo so qa/e2e.mjs can read them.
var hatchOpen = false; // C toggles this; auto-close on full or speedup
var hatchSlide = 0; // 0 = panel shut over the opening, 1 = panel slid aside
var hatchLoadAcc = 0; // ms accumulated toward the next bearing load
const REFILL_LOAD_MS = 150; // one bearing per 150ms while open and stopped
const REFILL_SPEED_LIMIT = 0.35; // px/frame: below this the boat is nearly stopped
let lastFrameMs = 0; // previous update() timestamp, for frame dt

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
    
    // Clear all buoys
    boat.buoys = [];
    
    // Reset chain and towing state
    chainClosed = false;
    isTowing = false;
    towBuoy = null;
    towLinkLengths = [];
    lastUnhookTime = 0;
    settleCenter = null;
    settleRadius = 0;
    prevBoatDistanceToCenter = 0;
    boatIsInsideCircle = false;
    
    // Reset cannon ammo and clear in-flight bearings
    ammo = CANNON_FULL_AMMO;
    bearings = [];
    
    // Reset the refill hatch: shut, panel closed, load timer zeroed
    hatchOpen = false;
    hatchSlide = 0;
    hatchLoadAcc = 0;
    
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
    
    console.log("Game reset!");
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
function organizeOpenChain(buoys) {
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
        const shift = (g2 - g1) * 0.5 * LAY_SPRING;
        b.vx += ux * shift;
        b.vy += uy * shift;
        // Render-only thruster activity note: records side and time,
        // never alters the velocity above.
        b.markThrust(ux * shift, uy * shift);
    }
    // Drag and integrate, mirroring applyThrusters' stability bounds
    for (let i = 0; i < buoys.length; i++) {
        const b = buoys[i];
        b.vx *= 0.9;
        b.vy *= 0.9;
        const velMag = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
        if (velMag > 0.5) {
            const scale = 0.5 / velMag;
            b.vx *= scale;
            b.vy *= scale;
        }
        b.x += b.vx;
        b.y += b.vy;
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

// Load assets
// Path is relative to index.html (the document), not to this script file.
function loadAssets() {
    waterImage = new Image();
    waterImage.src = 'assets/path_to_water_image.jpeg';
    waterImage.onload = function() {
        drawWater();
    };
}

// Draw the water background only when the image actually loaded.
// A broken image passed to drawImage throws InvalidStateError, which
// killed the whole game loop on the first frame.
function drawWater() {
    if (waterImage && waterImage.complete && waterImage.naturalWidth > 0) {
        ctx.drawImage(waterImage, 0, 0, canvas.width, canvas.height);
    } else {
        ctx.fillStyle = '#2b7f8f';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
}

boat = {
    x: canvas.width / 2,
    y: canvas.height / 2,
    width: 66,   // Smaller width
    height: 72,  // Smaller height
    velocityX: 0,
    velocityY: 0,
    angle: 0,
    
buoys: [],







deployBuoy: function() {
    // Deploy buoy at the back (stern) of the boat
    // The boat's front points in the direction of (angle - PI/2), so back is (angle + PI/2)
    const buoyX = this.x + (this.height / 2) * Math.cos(this.angle + Math.PI / 2);
    const buoyY = this.y + (this.height / 2) * Math.sin(this.angle + Math.PI / 2);
    this.buoys.push(new Buoy(buoyX, buoyY));
},






draw: function() {
        ctx.save();
        ctx.translate(this.x, this.y);
        ctx.rotate(this.angle);
        // White armored hull (Jun 2025 mini battle boat): the same 66x72
        // outline as before, plated white with a dark armor rim.
        ctx.beginPath();
        ctx.moveTo(-this.width / 2, this.height / 2);
        ctx.lineTo(this.width / 2, this.height / 2);
        ctx.lineTo(this.width / 2, -this.height / 2 + 20);
        ctx.lineTo(0, -this.height / 2);
        ctx.lineTo(-this.width / 2, -this.height / 2 + 20);
        ctx.closePath();
        ctx.fillStyle = '#f4f6f8';
        ctx.fill();
        ctx.strokeStyle = '#7d8890';
        ctx.lineWidth = 2.5;
        ctx.stroke();
        // Armored deck: an inset plate with seam lines between armor panels.
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(-this.width / 2 + 5, this.height / 2 - 5);
        ctx.lineTo(this.width / 2 - 5, this.height / 2 - 5);
        ctx.lineTo(this.width / 2 - 5, -this.height / 2 + 24);
        ctx.lineTo(0, -this.height / 2 + 5);
        ctx.lineTo(-this.width / 2 + 5, -this.height / 2 + 24);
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
        // Forward mini-cannon (Jun 2025 boat design): turret at the bow with
        // the barrel running straight up the local -y axis, which is the
        // bow heading fireCannon() fires along (angle minus PI/2).
        ctx.fillStyle = '#39404a';
        ctx.fillRect(-3, -this.height / 2 + 1, 6, 12);
        ctx.fillStyle = '#20252b';
        ctx.fillRect(-4, -this.height / 2 + 1, 8, 3);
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
        // Stern jet exhaust blocks at the hull corners.
        ctx.fillStyle = '#3d444b';
        ctx.fillRect(-this.width / 2, this.height / 2 - 5, 5, 5);
        ctx.fillRect(this.width / 2 - 5, this.height / 2 - 5, 5, 5);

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
    let text = 'Chain: ' + (chainClosed ? 'closed' : 'open') +
        sep + 'Buoys: ' + boat.buoys.length;
    if (chainClosed) {
        text += sep + 'Ring radius: ' + chainRadius(boat.buoys).toFixed(1);
    }
    text += sep + 'Towing: ' + (isTowing ? 'yes' : 'no');
    if (text !== lastHudText) {
        lastHudText = text;
        chainHud.textContent = text;
    }
}

const DEPLOY_DISTANCE = 30;  // Fixed distance from the boat's bow for the first buoy
const BUOY_SPACING = 20;    // Distance between consecutive buoys
const BOAT_DRAG = 0.015;
const ACCELERATION = 0.1;
const MAX_SPEED = 3;
const WATER_RESISTANCE = 0.98;

// Fire one ball bearing from the bow along the boat's heading.
// Each shot spends one ammo; firing at zero does nothing.
function fireCannon() {
    if (ammo <= 0) return;
    ammo--;
    // Bow direction is the boat's forward heading: angle minus PI/2,
    // the same heading updateBoat uses for propulsion.
    const dx = Math.cos(boat.angle - Math.PI / 2);
    const dy = Math.sin(boat.angle - Math.PI / 2);
    bearings.push({
        x: boat.x + (boat.height / 2) * dx,
        y: boat.y + (boat.height / 2) * dy,
        vx: dx * BEARING_SPEED,
        vy: dy * BEARING_SPEED,
        traveled: 0
    });
}

// Bearings fly straight and despawn past max range. They are render and
// physics objects with no gameplay effect on buoys or the boat, kept away
// from the chain and tow logic entirely.
function updateBearings() {
    for (let i = bearings.length - 1; i >= 0; i--) {
        const b = bearings[i];
        b.x += b.vx;
        b.y += b.vy;
        b.traveled += BEARING_SPEED;
        if (b.traveled >= BEARING_MAX_RANGE) {
            bearings.splice(i, 1);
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

function updateBoat() {
    const leftPropulsion = parseInt(leftJet.value, 10) / 100;
    const rightPropulsion = parseInt(rightJet.value, 10) / 100;

    const propulsionDifference = leftPropulsion - rightPropulsion;
    const angularVelocity = propulsionDifference * 0.03;

    boat.angle += angularVelocity;

    // Calculate boat's acceleration and velocity
    const totalPropulsion = (leftPropulsion + rightPropulsion) * 0.5;
    boat.velocityX += Math.cos(boat.angle - Math.PI / 2) * ACCELERATION * totalPropulsion;
    boat.velocityY += Math.sin(boat.angle - Math.PI / 2) * ACCELERATION * totalPropulsion;

    // Apply water resistance
    boat.velocityX *= WATER_RESISTANCE;
    boat.velocityY *= WATER_RESISTANCE;

    // Limit speed
    const speed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);
    if (speed > MAX_SPEED) {
        const ratio = MAX_SPEED / speed;
        boat.velocityX *= ratio;
        boat.velocityY *= ratio;
    }

    // Update boat's position
    boat.x += boat.velocityX;
    boat.y += boat.velocityY;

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

function update() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawWater();
    
    // Frame time for animation and accumulated timers (hatch slide, refill
    // loading). Clamped so a slow first frame does not overshoot.
    const nowMs = performance.now();
    const dt = Math.min(50, lastFrameMs > 0 ? nowMs - lastFrameMs : 16.7);
    lastFrameMs = nowMs;
    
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
                settleRadius = desiredR;
            }
            for (let i = 0; i < boat.buoys.length; i++) {
                boat.buoys[i].applyThrusters(settleCenter, settleRadius);
            }
        }

        // While the chain is open and not towing, buoys self-organize with
        // the lay spring: interior buoys even their neighbor gaps toward
        // their mean. Ends anchor the sailed path. No centroid or ring
        // forces while open.
        if (!chainClosed && !isTowing && boat.buoys.length > 1) {
            organizeOpenChain(boat.buoys);
        }
        
        // Check if chain should close
        if (!chainClosed && boat.buoys.length > 2) {
            const firstBuoy = boat.buoys[0];
            const lastBuoy = boat.buoys[boat.buoys.length - 1];
            const distance = dist(firstBuoy, lastBuoy);
            const threshold = closingThreshold(boat.buoys);
            
            if (distance < threshold) {
                chainClosed = true;
                console.log("Chain closed!");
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
        if (chainClosed && !isTowing && boat.buoys.length > 0 && Date.now() - lastUnhookTime > 1000) {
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
                console.log("Boat exited circle - Started towing!");
            }
        }
        
        prevBoatDistanceToCenter = currentDistanceToCenter;
    }
    
    updateBoat();
    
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
                
                // Push boat and buoy apart based on mass difference
                const pushForce = (collisionDistance - distance) * 0.5;
                
                // Mass-based collision response (buoy = 1/4 boat weight)
                // Boat mass = 4, Buoy mass = 1, Total = 5
                // Boat gets 1/5 = 20% of push, Buoy gets 4/5 = 80% of push
                
                // Move boat away from buoy (lighter push since boat is heavier)
                boat.x += normalX * pushForce * 0.2; // Boat gets 20% of push
                boat.y += normalY * pushForce * 0.2;
                
                // Move buoy away from boat (stronger push since buoy is lighter)
                buoy.x -= normalX * pushForce * 0.8; // Buoy gets 80% of push
                buoy.y -= normalY * pushForce * 0.8;
                
                // Minimal velocity reduction for heavy boat hitting light buoy
                boat.velocityX *= 0.95; // Only 5% velocity loss (was 50%)
                boat.velocityY *= 0.95;
                
            }
        }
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

        const step = SubGeo.springDisplacement(towBuoy, boat, TOW_SPRING_STIFFNESS);
        towBuoy.x += step.x;
        towBuoy.y += step.y;

        const n = boat.buoys.length;
        if (n > 1 && towLinkLengths.length === n) {
            for (let iter = 0; iter < 10; iter++) {
                for (let i = 0; i < n; i++) {
                    const a = boat.buoys[i];
                    const b = boat.buoys[(i + 1) % n];
                    const corr = SubGeo.linkCorrection(a, b, towLinkLengths[i]);
                    if (a === towBuoy) {
                        b.x += corr.b.x * 2;
                        b.y += corr.b.y * 2;
                    } else if (b === towBuoy) {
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
        }

        // Velocity is this frame's actual movement, so the tidying
        // thrusters inherit honest motion when the tow is released.
        for (let i = 0; i < n; i++) {
            boat.buoys[i].vx = boat.buoys[i].x - startX[i];
            boat.buoys[i].vy = boat.buoys[i].y - startY[i];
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

    boat.draw();
    
    // Refill hatch: while open and the boat is nearly stopped, accumulate
    // game-loop time and load one bearing per REFILL_LOAD_MS, never past
    // CANNON_FULL_AMMO. The hatch auto-closes when the chamber fills, when
    // C is pressed again, or when the boat speeds up. The slide amount
    // animates toward 1 while open and 0 while closed.
    const boatSpeed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);
    if (hatchOpen) {
        if (boatSpeed > REFILL_SPEED_LIMIT || ammo >= CANNON_FULL_AMMO) {
            hatchOpen = false; // sped up or chamber full: shut the hatch
        } else {
            hatchLoadAcc += dt;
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
    hatchSlide += (hatchTarget - hatchSlide) * Math.min(1, dt / 120);
    hatchSlide = Math.max(0, Math.min(1, hatchSlide));

    // Draw deployed buoys (in world coordinates, not boat coordinates).
    // Buoy body color reports chain state; draw() picks it per buoy.
    for (let i = 0; i < boat.buoys.length; i++) {
        boat.buoys[i].draw(ctx);
    }
    
    drawChain(boat.buoys);

    // Cannon bearings: straight flight, despawn past max range.
    updateBearings();
    drawBearings();

    updateChainHud();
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
        let leftJetValue = parseInt(leftJet.value, 10);
        let rightJetValue = parseInt(rightJet.value, 10);
        
        // Handle NaN values
        if (isNaN(leftJetValue)) leftJetValue = 0;
        if (isNaN(rightJetValue)) rightJetValue = 0;
        
        const keyboardForce = 3; // How much each key press affects jet power
        
        // Forward/Backward (W/S)
        if (keys.w) {
            leftJetValue = Math.min(100, leftJetValue + keyboardForce);
            rightJetValue = Math.min(100, rightJetValue + keyboardForce);
        }
        if (keys.s) {
            leftJetValue = Math.max(-100, leftJetValue - keyboardForce);
            rightJetValue = Math.max(-100, rightJetValue - keyboardForce);
        }
        
        // Turning (A/D)
        if (keys.a) {
            leftJetValue = Math.max(-100, leftJetValue - keyboardForce);
            rightJetValue = Math.min(100, rightJetValue + keyboardForce);
        }
        if (keys.d) {
            leftJetValue = Math.min(100, leftJetValue + keyboardForce);
            rightJetValue = Math.max(-100, rightJetValue - keyboardForce);
        }
        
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
            lastUnhookTime = Date.now();
            console.log("Unhooked!");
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