const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const leftJet = document.getElementById('leftJet');
const rightJet = document.getElementById('rightJet');



function Buoy(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;  // Velocity x
    this.vy = 0;  // Velocity y
    this.radius = 8;   // Width of the cylinder
    this.height = 16;  // Height of the cylinder
    this.color = 'blue';
    this.shadowColor = 'darkblue';
    this.deployTime = Date.now(); // Track when buoy was deployed
    this.collisionImmunity = 1000; // 1 second of collision immunity

    this.draw = function(ctx) {
        // Draw cylindrical buoy with 3D effect
        
        // Bottom ellipse (shadow)
        ctx.beginPath();
        ctx.ellipse(this.x, this.y + this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = this.shadowColor;
        ctx.fill();
        
        // Main cylinder body
        ctx.fillStyle = this.color;
        ctx.fillRect(this.x - this.radius, this.y - this.height/2, this.radius * 2, this.height);
        
        // Top ellipse (highlight)
        ctx.beginPath();
        ctx.ellipse(this.x, this.y - this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = this.color;
        ctx.fill();
        
        // Top highlight for 3D effect
        ctx.beginPath();
        ctx.ellipse(this.x, this.y - this.height/2, this.radius, this.radius/3, 0, 0, 2 * Math.PI);
        ctx.fillStyle = 'lightblue';
        ctx.fill();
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
            if (thrustMag > 0.5) { // Max thrust limit
                const scale = 0.5 / thrustMag;
                this.vx += thrustX * scale;
                this.vy += thrustY * scale;
            } else {
                this.vx += thrustX;
                this.vy += thrustY;
            }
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
let lastUnhookTime = 0; // Hook detection pauses briefly after an unhook
let settleCenter = null; // Frozen tidying target for a closed chain
let settleRadius = 0;
let prevBoatDistanceToCenter = 0;
let boatIsInsideCircle = false;

// Keyboard state tracking
let keys = {
    w: false,
    a: false,
    s: false,
    d: false
};

// Helper functions
function dist(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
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
    lastUnhookTime = 0;
    settleCenter = null;
    settleRadius = 0;
    prevBoatDistanceToCenter = 0;
    boatIsInsideCircle = false;
    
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
    if (buoys.length === 0) return { x: canvas.width / 2, y: canvas.height / 2 };
    
    let sumX = 0, sumY = 0;
    let validBuoys = 0;
    
    for (let i = 0; i < buoys.length; i++) {
        // Only include buoys that are on screen
        if (buoys[i].x >= 0 && buoys[i].x <= canvas.width && 
            buoys[i].y >= 0 && buoys[i].y <= canvas.height) {
            sumX += buoys[i].x;
            sumY += buoys[i].y;
            validBuoys++;
        }
    }
    
    if (validBuoys === 0) return { x: canvas.width / 2, y: canvas.height / 2 };

    return {
        x: sumX / validBuoys,
        y: sumY / validBuoys
    };
}

// Radius of the circle the chain forms: its perimeter divided by 2 * PI.
// (The old code used buoys.length * BUOY_SPACING directly as the radius,
// which is 2 * PI times too large and grew past the canvas size.)
function chainRadius(buoys) {
    if (buoys.length < 2) return 0;

    let perimeter = 0;
    for (let i = 1; i < buoys.length; i++) {
        perimeter += dist(buoys[i - 1], buoys[i]);
    }
    if (chainClosed) {
        perimeter += dist(buoys[buoys.length - 1], buoys[0]);
    }

    return perimeter / (2 * Math.PI);
}

// Is a point inside the closed chain? Ray-cast against the buoy polygon,
// plus a 45px margin at the ring itself: the boat deploys the closing buoy
// from the ring (its center is always ~36px from the buoy it just dropped),
// so "on the ring" must count as inside or the tow hook never arms.
function isInsideChain(point, buoys) {
    for (let i = 0; i < buoys.length; i++) {
        if (dist(point, buoys[i]) < 45) return true;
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

// The chain closes when the gap between its first and last buoys is
// smaller than a normal gap in this same chain. Segment length depends
// on boat speed and how often the player deploys, so a fixed threshold
// (the original BUOY_SPACING * 1.5 = 30) was tighter than the boat's own
// collision footprint and unreachable in real play. Floor stays at 30 so
// dense, slow chains behave as originally designed.
function closingThreshold(buoys) {
    if (buoys.length < 2) return BUOY_SPACING * 1.5;

    let total = 0;
    for (let i = 1; i < buoys.length; i++) {
        total += dist(buoys[i - 1], buoys[i]);
    }
    const averageGap = total / (buoys.length - 1);

    return Math.max(BUOY_SPACING * 1.5, averageGap * 0.9);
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
        ctx.beginPath();
        ctx.moveTo(-this.width / 2, this.height / 2);
        ctx.lineTo(this.width / 2, this.height / 2);
        ctx.lineTo(this.width / 2, -this.height / 2 + 20);  // Adjust offset
        ctx.lineTo(0, -this.height / 2);
        ctx.lineTo(-this.width / 2, -this.height / 2 + 20); // Adjust offset
        ctx.closePath();
        ctx.fillStyle = 'brown';
        ctx.fill();
        ctx.fillStyle = 'gray';
        ctx.fillRect(-this.width / 2, this.height / 2 - 5, 5, 5);   // Adjust size and offset
        ctx.fillRect(this.width / 2 - 5, this.height / 2 - 5, 5, 5);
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

function arrangeBuoysInCircle(buoys) {
    const center_x = boat.x;
    const center_y = boat.y;
    const total_buoys = buoys.length;
    const angleBetweenBuoys = 2 * Math.PI / total_buoys;
    
    let currentAngle = 0;
    const radius = total_buoys * BUOY_SPACING / (2 * Math.PI);  // Circumference / 2PI, so neighbours sit BUOY_SPACING apart

    for (let i = 0; i < total_buoys; i++) {
        buoys[i].x = center_x + radius * Math.cos(currentAngle);
        buoys[i].y = center_y + radius * Math.sin(currentAngle);
        currentAngle += angleBetweenBuoys;
    }
}

const DEPLOY_DISTANCE = 30;  // Fixed distance from the boat's bow for the first buoy
const BUOY_SPACING = 20;    // Distance between consecutive buoys
const BOAT_DRAG = 0.015;
const ACCELERATION = 0.1;
const MAX_SPEED = 3;
const WATER_RESISTANCE = 0.98;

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
    
    // Towing logic - pull entire chain
    if (isTowing && towBuoy) {
        const dx = boat.x - towBuoy.x;
        const dy = boat.y - towBuoy.y;
        
        // Dynamic towing based on boat speed and distance
        const towDistance = Math.sqrt(dx * dx + dy * dy);
        const boatSpeed = Math.sqrt(boat.velocityX * boat.velocityX + boat.velocityY * boat.velocityY);
        
        // Adjust towing force based on distance and boat movement
        let pullForce = 0.03; // Base pull force
        if (towDistance > 80) pullForce = 0.08; // Stronger pull if far away
        if (boatSpeed > 1) pullForce += boatSpeed * 0.02; // More responsive to fast boat movement
        
        const pullForceX = dx * pullForce;
        const pullForceY = dy * pullForce;
        
        // Move entire chain together (responsive to boat maneuvers)
        for (let i = 0; i < boat.buoys.length; i++) {
            boat.buoys[i].x += pullForceX;
            boat.buoys[i].y += pullForceY;
            
            // Add slight velocity to buoys for smoother following
            boat.buoys[i].vx = pullForceX * 5;
            boat.buoys[i].vy = pullForceY * 5;
        }
    }
    
    boat.draw();
    
    // Draw deployed buoys (in world coordinates, not boat coordinates)
    for (let i = 0; i < boat.buoys.length; i++) {
        const buoy = boat.buoys[i];
        
        // Highlight entire chain when towing (subtle color change)
        if (isTowing) {
            const originalColor = buoy.color;
            buoy.color = 'lightblue'; // Subtle highlight for entire chain
            buoy.draw(ctx);
            buoy.color = originalColor;
        } else {
            buoy.draw(ctx);
        }
    }
    
    drawChain(boat.buoys);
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