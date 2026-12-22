import { cityMesh, letterMesh, MATERIAL, Mesh, plantTrees, STRIDE, windowMesh } from './geometry.js';
import { cityFragment, cityVertex, depthFragment, depthVertex, treeFragment, treeVertex, } from './shaders.js';
const TREES = 11000;
const LETTER_DEPTH = 0.06;
const HERE = [0, 0, 0, 1];
function viewMatrix({ x, z, yaw, pitch, scale, left, top }, width, height) {
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    const right = [cy, 0, sy];
    const up = [sp * sy, cp, -sp * cy];
    const toward = [-cp * sy, sp, cp * cy];
    const [kx, ky, kz] = [2 * scale / width, 2 * scale / height, -1 / 9000];
    const along = (axis) => axis[0] * x + axis[2] * z;
    const matrix = new Float32Array([
        right[0] * kx, up[0] * ky, toward[0] * kz, 0,
        right[1] * kx, up[1] * ky, toward[1] * kz, 0,
        right[2] * kx, up[2] * ky, toward[2] * kz, 0,
        2 * left / width - 1 - along(right) * kx, 1 - 2 * top / height - along(up) * ky, -along(toward) * kz, 1,
    ]);
    return { matrix, right, up, toward };
}
function lightMatrix(sun, x, z, radius) {
    const flat = Math.hypot(sun[0], sun[2]) || 1;
    const right = [sun[2] / flat, 0, -sun[0] / flat];
    const up = [
        sun[1] * right[2], sun[2] * right[0] - sun[0] * right[2], -sun[1] * right[0],
    ];
    const [k, kz] = [1 / radius, -1 / 6000];
    const along = (axis) => axis[0] * x + axis[1] * 60 + axis[2] * z;
    const matrix = new Float32Array([
        right[0] * k, up[0] * k, sun[0] * kz, 0,
        right[1] * k, up[1] * k, sun[1] * kz, 0,
        right[2] * k, up[2] * k, sun[2] * kz, 0,
        -along(right) * k, -along(up) * k, -along(sun) * kz, 1,
    ]);
    return { matrix, right, up, toward: sun };
}
function startProgram(gl, vertex, fragment) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    return program;
}
function finish(gl, program) {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw new Error(gl.getProgramInfoLog(program) ?? 'link');
    const uniforms = new Map();
    for (let index = 0; index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); index++) {
        const name = gl.getActiveUniform(program, index).name;
        uniforms.set(name.replace('[0]', ''), gl.getUniformLocation(program, name));
    }
    return { program, at: (name) => uniforms.get(name) ?? null };
}
const breath = () => new Promise((resolve) => { setTimeout(resolve); });
export async function createRenderer(canvas, city) {
    const context = canvas.getContext('webgl2', { powerPreference: 'high-performance' });
    if (!context)
        return null;
    const names = context.getExtension('WEBGL_debug_renderer_info');
    if (names && /swiftshader|llvmpipe|basic render/i.test(String(context.getParameter(names.UNMASKED_RENDERER_WEBGL))))
        return null;
    const gl = context;
    const started = [[cityVertex, cityFragment], [depthVertex, depthFragment], [treeVertex, treeFragment]]
        .map(([vertex, fragment]) => startProgram(gl, vertex, fragment));
    await breath();
    function attribute(location, size, stride, offset) {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    }
    function upload(mesh) {
        const array = gl.createVertexArray();
        gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
        attribute(0, 3, STRIDE, 0);
        attribute(1, 4, STRIDE, 3);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.indices), gl.STATIC_DRAW);
        return { array, count: mesh.indices.length };
    }
    function vehicleMesh(x, z, material) {
        const mesh = new Mesh();
        mesh.prism(0, 0.6, 4.6, [[-x, -z], [x, -z], [x, z], [-x, z]].map(([a, b]) => [a / 2, b / 2]), material);
        return upload(mesh);
    }
    const model = cityMesh(city);
    await breath();
    const buildings = upload(model);
    await breath();
    const windows = upload(windowMesh(city.windows));
    const letters = city.letters.map((letter) => upload(letterMesh(letter, LETTER_DEPTH)));
    await breath();
    const trees = plantTrees(city, TREES);
    await breath();
    const treeArray = gl.createVertexArray();
    gl.bindVertexArray(treeArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    attribute(0, 2, 2, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, trees, gl.STATIC_DRAW);
    attribute(1, 4, 4, 0);
    gl.vertexAttribDivisor(1, 1);
    const cars = {
        blue: vehicleMesh(28, 3, MATERIAL.blueLine),
        gold: vehicleMesh(3, 20, MATERIAL.goldLine),
    };
    const size = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
    const map = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, map);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    for (const [name, value] of [
        [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
        [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE],
        [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
        gl.texParameteri(gl.TEXTURE_2D, name, value);
    const caster = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, caster);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, map, 0);
    gl.drawBuffers([gl.NONE]);
    gl.enable(gl.DEPTH_TEST);
    await breath();
    const [scene, depth, wood] = started.map((program) => finish(gl, program));
    function drawTrees(view, light, { sun, inks }, casting) {
        gl.useProgram(wood.program);
        gl.uniformMatrix4fv(wood.at('view'), false, view.matrix);
        gl.uniformMatrix4fv(wood.at('light'), false, light.matrix);
        gl.uniform3fv(wood.at('right'), view.right);
        gl.uniform3fv(wood.at('up'), view.up);
        gl.uniform3fv(wood.at('toward'), view.toward);
        gl.uniform3fv(wood.at('sun'), sun);
        gl.uniform3fv(wood.at('day'), inks.subarray(MATERIAL.tree * 12, MATERIAL.tree * 12 + 3));
        gl.uniform3fv(wood.at('dusk'), inks.subarray(MATERIAL.tree * 12 + 3, MATERIAL.tree * 12 + 6));
        gl.uniform1f(wood.at('casting'), Number(casting));
        gl.uniform1i(wood.at('shade'), casting ? 1 : 0);
        gl.bindVertexArray(treeArray);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, trees.length / 4);
    }
    function drawSolids(program, places) {
        gl.uniform4fv(program.at('place'), HERE);
        gl.bindVertexArray(buildings.array);
        gl.drawElements(gl.TRIANGLES, buildings.count, gl.UNSIGNED_INT, 0);
        places?.forEach(({ x, y, z, size: em, veil }, index) => {
            gl.uniform4f(program.at('place'), x, y, z, em);
            gl.uniform1f(program.at('veil'), veil);
            gl.bindVertexArray(letters[index].array);
            gl.drawElements(gl.TRIANGLES, letters[index].count, gl.UNSIGNED_INT, 0);
        });
    }
    function drawVehicles(program, fleet) {
        for (const { x, z, line } of fleet) {
            gl.uniform4f(program.at('place'), x, 0, z, 1);
            gl.bindVertexArray(cars[line].array);
            gl.drawElements(gl.TRIANGLES, cars[line].count, gl.UNSIGNED_INT, 0);
        }
    }
    let cast = '';
    function castShadows(view, light, fleet) {
        const { camera } = view;
        const deep = view.height / Math.max(Math.sin(camera.pitch), 0.5);
        const across = view.width / camera.scale;
        const radius = view.letters ? Math.max(620, across * 0.85)
            : Math.min(2400, Math.hypot(across, deep / camera.scale) / 2 + 60);
        const centre = view.letters ? { x: camera.x, z: 0 } : {
            x: camera.x + (view.width / 2 - camera.left) / camera.scale,
            z: camera.z + (view.height / 2 - camera.top) / camera.scale / Math.max(Math.sin(camera.pitch), 0.5),
        };
        const basis = lightMatrix(light.sun, centre.x, centre.z, radius);
        const key = [light.sun, radius, centre.x, centre.z, view.letters?.map(({ x, y, size: em }) => [x, y, em]),
            fleet.map(({ x, z }) => [x, z])].join();
        if (light.sun[1] <= 0 || key === cast)
            return basis;
        cast = key;
        gl.bindFramebuffer(gl.FRAMEBUFFER, caster);
        gl.disable(gl.SCISSOR_TEST);
        gl.viewport(0, 0, size, size);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.POLYGON_OFFSET_FILL);
        gl.polygonOffset(1.5, 2);
        gl.useProgram(depth.program);
        gl.uniformMatrix4fv(depth.at('light'), false, basis.matrix);
        drawSolids(depth, view.letters);
        drawVehicles(depth, fleet);
        gl.disable(gl.POLYGON_OFFSET_FILL);
        drawTrees(basis, basis, light, true);
        return basis;
    }
    function render(views, light, fleet, ratio) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        for (const view of views) {
            const basis = castShadows(view, light, fleet);
            const camera = viewMatrix(view.camera, view.width, view.height);
            const [left, bottom] = [Math.round(view.left * ratio), Math.round(canvas.height - (view.top + view.height) * ratio)];
            const [width, height] = [Math.round(view.width * ratio), Math.round(view.height * ratio)];
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.viewport(left, bottom, width, height);
            gl.enable(gl.SCISSOR_TEST);
            gl.scissor(left, bottom, width, height);
            gl.clearColor(...light.sky, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.useProgram(scene.program);
            gl.uniformMatrix4fv(scene.at('view'), false, camera.matrix);
            gl.uniformMatrix4fv(scene.at('light'), false, basis.matrix);
            gl.uniform3fv(scene.at('ink'), light.inks);
            gl.uniform3fv(scene.at('sun'), light.sun);
            gl.uniform3fv(scene.at('sky'), light.sky);
            gl.uniform1f(scene.at('texel'), 1 / size);
            gl.uniform1i(scene.at('shade'), 0);
            drawSolids(scene, view.letters);
            drawVehicles(scene, fleet);
            if (light.windows) {
                gl.uniform4fv(scene.at('place'), HERE);
                gl.bindVertexArray(windows.array);
                gl.drawElements(gl.TRIANGLES, light.windows * 6, gl.UNSIGNED_INT, 0);
            }
            drawTrees(camera, basis, light, false);
        }
    }
    return { render };
}
