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

    // Centroid of the buoys that sit inside bounds {width, height}.
    // An empty list, or no buoy on screen, falls back to the bounds center.
    function circleCenter(buoys, bounds) {
        if (buoys.length === 0) return { x: bounds.width / 2, y: bounds.height / 2 };

        let sumX = 0, sumY = 0;
        let validBuoys = 0;

        for (let i = 0; i < buoys.length; i++) {
            if (buoys[i].x >= 0 && buoys[i].x <= bounds.width &&
                buoys[i].y >= 0 && buoys[i].y <= bounds.height) {
                sumX += buoys[i].x;
                sumY += buoys[i].y;
                validBuoys++;
            }
        }

        if (validBuoys === 0) return { x: bounds.width / 2, y: bounds.height / 2 };

        return {
            x: sumX / validBuoys,
            y: sumY / validBuoys
        };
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

    // Link correction: the equal and opposite moves that bring the
    // distance between a and b back to restLength, split evenly.
    // Returns {a: {x, y}, b: {x, y}} moves to add to each point.
    // Coincident points have no direction to correct along: no move.
    function linkCorrection(a, b, restLength) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d === 0) return { a: { x: 0, y: 0 }, b: { x: 0, y: 0 } };
        const half = (d - restLength) / d / 2;
        const cx = dx * half + 0; // +0 normalizes a possible -0
        const cy = dy * half + 0;
        return {
            a: { x: cx, y: cy },
            b: { x: -cx + 0, y: -cy + 0 }
        };
    }

    root.SubGeo = {
        dist: dist,
        circleCenter: circleCenter,
        chainRadius: chainRadius,
        closingThreshold: closingThreshold,
        isInsideChain: isInsideChain,
        springDisplacement: springDisplacement,
        linkCorrection: linkCorrection
    };
})(typeof window !== 'undefined' ? window : globalThis);
