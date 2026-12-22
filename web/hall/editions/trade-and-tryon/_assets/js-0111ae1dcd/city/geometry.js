export const MATERIAL = {
    ground: 0, street: 1, freeway: 2, park: 3, low: 4, stone: 5, glass: 6, dark: 7, white: 8, brick: 9,
    tree: 10, letter: 11, lit: 12, blueLine: 13, goldLine: 14, crown: 15,
};
export function readCity(source) {
    const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
    let next = 0;
    let at = [0, 0];
    function unsigned() {
        let value = 0;
        let scale = 1;
        for (;;) {
            const byte = bytes[next++];
            value += (byte & 127) * scale;
            if (byte < 128)
                return value;
            scale *= 128;
        }
    }
    function signed() {
        const value = unsigned();
        return value % 2 ? -(value + 1) / 2 : value / 2;
    }
    function list(read) {
        return Array.from({ length: unsigned() }, read);
    }
    function line(unit = 0.5) {
        let [x, y] = at;
        const points = list(() => {
            x += signed();
            y += signed();
            return [x, y];
        });
        at = points[0];
        return points.map(([a, b]) => [a * unit, b * unit]);
    }
    const solids = list(() => {
        const kind = unsigned();
        const from = signed();
        const to = from + unsigned();
        return { axis: (kind % 4), material: kind >> 2, from: from / 2, to: to / 2, outline: line() };
    });
    const streets = list(() => ({ material: unsigned(), width: unsigned() / 2, line: line() }));
    const parks = list(() => line());
    const blueLine = list(() => line());
    const goldLine = list(() => line());
    let x = 0;
    let z = 0;
    const windows = list(() => {
        const facing = unsigned();
        x += signed();
        const y = unsigned();
        z += signed();
        return { x: x / 2, y: y / 2, z: z / 2, facing };
    });
    const letters = list(() => {
        const letter = String.fromCharCode(unsigned());
        return { letter, contours: list(() => { at = [0, 0]; return line(0.001); }) };
    });
    return { solids, streets, parks, blueLine, goldLine, windows, letters };
}
function signedArea(ring) {
    let sum = 0;
    ring.forEach(([x, y], index) => {
        const [nextX, nextY] = ring[(index + 1) % ring.length];
        sum += x * nextY - nextX * y;
    });
    return sum / 2;
}
function turn(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
function crosses(a, b, c, d) {
    return turn(c, d, a) * turn(c, d, b) < 0 && turn(a, b, c) * turn(a, b, d) < 0;
}
function contains(ring, [x, y]) {
    let inside = false;
    ring.forEach(([ax, ay], index) => {
        const [bx, by] = ring[(index + ring.length - 1) % ring.length];
        if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax)
            inside = !inside;
    });
    return inside;
}
function withoutHoles(outer, holes) {
    const ring = [...outer];
    const right = (hole) => Math.max(...hole.map(([x]) => x));
    for (const hole of [...holes].sort((a, b) => right(b) - right(a))) {
        const start = hole.findIndex(([x]) => x === right(hole));
        const from = hole[start];
        let best = 0;
        let nearest = Infinity;
        ring.forEach((point, index) => {
            const distance = Math.hypot(point[0] - from[0], point[1] - from[1]);
            if (distance >= nearest)
                return;
            const blocked = [ring, hole].some((path) => path.some((a, i) => crosses(from, point, a, path[(i + 1) % path.length])));
            if (!blocked)
                [nearest, best] = [distance, index];
        });
        ring.splice(best + 1, 0, ...hole.slice(start), ...hole.slice(0, start + 1), ring[best]);
    }
    return ring;
}
export function triangulate(outline, holes = []) {
    const outer = signedArea(outline) < 0 ? [...outline].reverse() : outline;
    const ring = holes.length
        ? withoutHoles(outer, holes.map((hole) => signedArea(hole) > 0 ? [...hole].reverse() : hole)) : outer;
    const left = ring.map((_, index) => index);
    const triangles = [];
    while (left.length > 3) {
        const ear = left.findIndex((b, index) => {
            const a = left[(index + left.length - 1) % left.length];
            const c = left[(index + 1) % left.length];
            const [p, q, r] = [ring[a], ring[b], ring[c]];
            const area = turn(p, q, r);
            if (Math.abs(area) < 1e-9)
                return true;
            if (area < 0)
                return false;
            return !left.some((other) => {
                const point = ring[other];
                if ([p, q, r].some(([x, y]) => x === point[0] && y === point[1]))
                    return false;
                return turn(p, q, point) >= 0 && turn(q, r, point) >= 0 && turn(r, p, point) >= 0;
            });
        });
        if (ear < 0)
            break;
        const [a, b, c] = [left[(ear + left.length - 1) % left.length], left[ear], left[(ear + 1) % left.length]];
        if (Math.abs(turn(ring[a], ring[b], ring[c])) >= 1e-9)
            triangles.push(a, b, c);
        left.splice(ear, 1);
    }
    if (left.length === 3)
        triangles.push(...left);
    return { ring, triangles };
}
export const STRIDE = 7;
export class Mesh {
    vertices = [];
    indices = [];
    vertex(place, normal, material) {
        this.vertices.push(...place, ...normal, material);
    }
    quad(corners, normal, material) {
        const first = this.vertices.length / STRIDE;
        for (const corner of corners)
            this.vertex(corner, normal, material);
        this.indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
    }
    flat(outline, y, material) {
        this.cap(outline, [], (point) => [point[0], y, point[1]], [0, 1, 0], material);
    }
    cap(outline, holes, place, normal, material) {
        const { ring, triangles } = triangulate(outline, holes);
        const first = this.vertices.length / STRIDE;
        for (const point of ring)
            this.vertex(place(point), normal, material);
        for (const index of triangles)
            this.indices.push(first + index);
    }
    prism(axis, from, to, outline, material, holes = []) {
        const at = (along) => ([a, b]) => axis === 0 ? [a, along, b] : axis === 1 ? [a, b, along] : [along, b, a];
        const facing = (sign) => axis === 0 ? [0, sign, 0] : axis === 1 ? [0, 0, sign] : [sign, 0, 0];
        this.cap(outline, holes, at(to), facing(1), material);
        if (axis)
            this.cap(outline, holes, at(from), facing(-1), material);
        for (const [index, ring] of [outline, ...holes].entries()) {
            const path = (signedArea(ring) > 0) === (index === 0) ? ring : [...ring].reverse();
            path.forEach((a, corner) => {
                const b = path[(corner + 1) % path.length];
                const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
                if (length < 1e-4)
                    return;
                const [n, m] = [(b[1] - a[1]) / length, (a[0] - b[0]) / length];
                const normal = axis === 0 ? [n, 0, m] : axis === 1 ? [n, m, 0] : [0, m, n];
                this.quad([at(from)(a), at(from)(b), at(to)(b), at(to)(a)], normal, material);
            });
        }
    }
    strip(line, width, y, material) {
        line.slice(1).forEach((b, index) => {
            const a = line[index];
            const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            const [dx, dz] = [(b[0] - a[0]) / length * width / 2, (b[1] - a[1]) / length * width / 2];
            const [ex, ez] = [dx * 0.55, dz * 0.55];
            this.quad([
                [a[0] - ex - dz, y, a[1] - ez + dx], [b[0] + ex - dz, y, b[1] + ez + dx],
                [b[0] + ex + dz, y, b[1] + ez - dx], [a[0] - ex + dz, y, a[1] - ez - dx],
            ], [0, 1, 0], material);
        });
    }
}
export function cityMesh(city) {
    const mesh = new Mesh();
    const [far, back] = [7000, -1750];
    mesh.quad([[-far, -0.3, back], [-far, -0.3, far], [far, -0.3, far], [far, -0.3, back]], [0, 1, 0], MATERIAL.ground);
    mesh.quad([[-far, -900, far], [far, -900, far], [far, -0.3, far], [-far, -0.3, far]], [0, 0, 1], MATERIAL.tree);
    for (const park of city.parks)
        mesh.flat(park, 0, MATERIAL.park);
    for (const { material, width, line } of city.streets)
        mesh.strip(line, width, material * 0.15, material);
    for (const [lines, material] of [[city.blueLine, MATERIAL.blueLine], [city.goldLine, MATERIAL.goldLine]]) {
        for (const line of lines)
            mesh.strip(line.filter(([, z]) => z > back), 3.4, 0.6, material);
    }
    for (const { axis, from, to, outline, material } of city.solids)
        mesh.prism(axis, from, to, outline, material);
    return mesh;
}
export function windowMesh(windows) {
    const mesh = new Mesh();
    const [wide, tall, off] = [1.5, 1.9, 0.35];
    for (const { x, y, z, facing } of windows) {
        if (facing === 0) {
            mesh.quad([[x - wide, y - tall, z + off], [x + wide, y - tall, z + off], [x + wide, y + tall, z + off],
                [x - wide, y + tall, z + off]], [0, 0, 1], MATERIAL.lit);
        }
        else {
            const side = facing === 1 ? 1 : -1;
            mesh.quad([[x + side * off, y - tall, z - wide], [x + side * off, y - tall, z + wide],
                [x + side * off, y + tall, z + wide], [x + side * off, y + tall, z - wide]], [side, 0, 0], MATERIAL.lit);
        }
    }
    return mesh;
}
export function letterMesh({ contours }, depth) {
    const mesh = new Mesh();
    const outer = contours.filter((ring, index) => contours.filter((other, place) => place !== index && contains(other, ring[0])).length % 2 === 0);
    for (const outline of outer) {
        const holes = contours.filter((ring) => !outer.includes(ring) && contains(outline, ring[0]));
        mesh.prism(1, -depth / 2, depth / 2, outline, MATERIAL.letter, holes);
    }
    return mesh;
}
export function plantTrees({ solids, streets, parks }, count) {
    const cell = 5;
    const [side, middle] = [1400, 700];
    const taken = new Uint8Array(side * side);
    const key = (x, z) => (Math.round(x / cell) + middle) * side + Math.round(z / cell) + middle;
    function block(x, z, reach) {
        for (let dx = -reach; dx <= reach; dx += cell)
            for (let dz = -reach; dz <= reach; dz += cell)
                taken[key(x + dx, z + dz)] = 1;
    }
    function along(line, reach, step) {
        line.slice(1).forEach((b, index) => {
            const a = line[index];
            const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
            for (let i = 0; i <= steps; i++)
                block(a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps, reach);
        });
    }
    for (const { axis, outline } of solids) {
        if (axis)
            continue;
        const xs = outline.map(([x]) => x);
        const zs = outline.map(([, z]) => z);
        for (let x = Math.min(...xs) - 5; x <= Math.max(...xs) + 5; x += cell) {
            for (let z = Math.min(...zs) - 5; z <= Math.max(...zs) + 5; z += cell)
                taken[key(x, z)] = 1;
        }
    }
    for (const { line, width } of streets)
        along(line, width / 2 + 4, 6);
    let seed = 704;
    function random() {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    }
    const greens = parks.map((outline) => ({
        outline,
        left: Math.min(...outline.map(([x]) => x)), right: Math.max(...outline.map(([x]) => x)),
        top: Math.min(...outline.map(([, z]) => z)), bottom: Math.max(...outline.map(([, z]) => z)),
    }));
    const trees = [];
    for (let tries = 0; tries < count * 9 && trees.length < count * 4; tries++) {
        const x = -2700 + random() * 5400;
        const z = -1720 + random() * 4200;
        if (taken[key(x, z)])
            continue;
        const green = greens.some(({ outline, left, right, top, bottom }) => x > left && x < right && z > top && z < bottom && contains(outline, [x, z]));
        const uptown = Math.max(Math.abs(x + 60) / 820, Math.abs(z + 40) / 520);
        if (uptown < 1 && !green && random() > 0.12)
            continue;
        const radius = 4 + random() * 4.5;
        block(x, z, green ? 5 : 3);
        trees.push(x, radius * 0.82, z, radius);
    }
    return new Float32Array(trees);
}
