const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const leftJet = document.getElementById('leftJet');
const rightJet = document.getElementById('rightJet');



function Buoy(x, y) {
    this.x = x;
    this.y = y;
    this.radius = 10;  // Size of the buoy
    this.color = 'blue';  // Color of the buoy

    this.draw = function(ctx) {
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.radius, 0, 2 * Math.PI, false);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();
    };
}

// Game variables
let boat;
let waterImage;

// Load assets
function loadAssets() {
    waterImage = new Image();
    waterImage.src = 'path_to_water_image.jpeg';
    waterImage.onload = function() {
        ctx.drawImage(waterImage, 0, 0, canvas.width, canvas.height);
    };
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
     
     
    const buoyX = this.x + (this.height / 2) * Math.cos(this.angle) + offset * Math.sin(this.angle);
    const buoyY = this.y + (this.height / 2) * Math.sin(this.angle) - offset * Math.cos(this.angle);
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

// Draw deployed buoys
for (let i = 0; i < this.buoys.length; i++) {
    this.buoys[i].draw(ctx);
}
 // Adjust size and offset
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
    
    ctx.lineTo(buoys[0].x, buoys[0].y);  // Connect the last buoy to the first to close the circle
    ctx.strokeStyle = '#000';  // Color of the chain
    ctx.stroke();
}

function arrangeBuoysInCircle(buoys) {
    const center_x = boat.x;
    const center_y = boat.y;
    const total_buoys = buoys.length;
    const angleBetweenBuoys = 2 * Math.PI / total_buoys;
    
    let currentAngle = 0;
    const radius = total_buoys * BUOY_SPACING;  // Adjusting the radius based on the number of buoys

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
}


document.getElementById('leftJet').addEventListener('input', function() {
    document.getElementById('leftJetValue').innerText = this.value;
});

document.getElementById('rightJet').addEventListener('input', function() {
    document.getElementById('rightJetValue').innerText = this.value;
});

function update() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(waterImage, 0, 0, canvas.width, canvas.height);
    updateBoat();
    boat.draw();
drawChain(boat.buoys);
    requestAnimationFrame(update);
}

function init() {
    loadAssets();
    update();
}

init();



document.addEventListener('keydown', function(event) {
    if (event.key === 'b' || event.key === 'B') {  // Pressing 'B' will deploy a buoy
        boat.deployBuoy();
    }
});