import {
  AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial,
  PerspectiveCamera, PointLight, Points, PointsMaterial, Scene, Shape, SRGBColorSpace, TorusGeometry, WebGLRenderer,
} from "three";

/** Une feuille du logo : deux coins ronds opposés, deux coins vifs. */
function leaf(width: number, height: number) {
  const shape = new Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0, height, width * 0.52, height);
  shape.lineTo(width, height);
  shape.quadraticCurveTo(width, 0, width * 0.48, 0);
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.34, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.07, bevelSegments: 5, curveSegments: 22 });
  geometry.center();
  return geometry;
}

/** La face d'une pièce : une feuille gravée. */
function coinFace() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#ffc24f";
  pen.fillRect(0, 0, 128, 128);
  pen.strokeStyle = "#c97f0c";
  pen.lineWidth = 6;
  pen.beginPath();
  pen.arc(64, 64, 50, 0, Math.PI * 2);
  pen.stroke();
  pen.fillStyle = "#c97f0c";
  pen.font = "800 52px sans-serif";
  pen.textAlign = "center";
  pen.textBaseline = "middle";
  pen.fillText("DH", 64, 68);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const backOut = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

/** Le logo en 3D avec ses pièces d'or. On le tourne au doigt, il s'arrête quand on ne le voit plus. */
export function startLogo3d(host: HTMLElement, onReady: () => void): () => void {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const scene = new Scene();
  const camera = new PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.z = 11.4;
  scene.add(new AmbientLight("#cfcaff", 1.5));
  const sun = new DirectionalLight("#ffffff", 3.4);
  sun.position.set(-3, 5, 6);
  const rose = new PointLight("#ff5b9a", 40, 20);
  rose.position.set(4, -3, 3);
  const blue = new PointLight("#6f6bff", 60, 20);
  blue.position.set(-5, 0, 2);
  scene.add(sun, rose, blue);

  const trash: { dispose: () => void }[] = [renderer];
  const keep = <T extends { dispose: () => void }>(item: T) => { trash.push(item); return item; };

  const logo = new Group();
  const leaves = [
    { color: "#fdbc44", width: 3.1, x: 0.75, y: 1.25, from: 9 },
    { color: "#ffffff", width: 3.8, x: -0.35, y: 0, from: -9 },
    { color: "#fa3970", width: 3.1, x: 0.75, y: -1.25, from: 9 },
  ].map((item) => {
    const mesh = new Mesh(keep(leaf(item.width, 1.02)), keep(new MeshStandardMaterial({ color: item.color, roughness: 0.28, metalness: 0.12 })));
    logo.add(mesh);
    return { mesh, ...item };
  });

  const face = keep(coinFace());
  const gold = keep(new MeshStandardMaterial({ color: "#f0a92c", roughness: 0.25, metalness: 0.45 }));
  const front = keep(new MeshStandardMaterial({ map: face, roughness: 0.32, metalness: 0.3 }));
  const disc = keep(new CylinderGeometry(0.42, 0.42, 0.1, 36));
  const rim = keep(new TorusGeometry(0.42, 0.055, 10, 36));
  const coins = Array.from({ length: 6 }, (_, index) => {
    const coin = new Group();
    const body = new Mesh(disc, [gold, front, front]);
    body.rotation.x = Math.PI / 2;
    coin.add(body, new Mesh(rim, gold));
    scene.add(coin);
    return { coin, turn: (index / 6) * Math.PI * 2, lift: [0.5, -0.7, 0.9, -0.3, 0.2, -1][index] };
  });
  scene.add(logo);

  const dots = new Float32Array(150);
  for (let index = 0; index < dots.length; index += 3) {
    dots[index] = Math.sin(index * 12.9) * 5;
    dots[index + 1] = Math.sin(index * 7.3) * 3.6;
    dots[index + 2] = Math.sin(index * 3.1) * 3 - 2;
  }
  const dust = keep(new BufferGeometry());
  dust.setAttribute("position", new BufferAttribute(dots, 3));
  const stars = new Points(dust, keep(new PointsMaterial({ color: "#ffe3ad", size: 0.06, transparent: true, opacity: 0.8 })));
  scene.add(stars);

  let spin = 0;
  let speed = 0;
  let dragging: { x: number; at: number; moved: number } | null = null;
  const down = (event: PointerEvent) => { dragging = { x: event.clientX, at: performance.now(), moved: 0 }; };
  const move = (event: PointerEvent) => {
    if (!dragging) return;
    const delta = event.clientX - dragging.x;
    dragging = { ...dragging, x: event.clientX, moved: dragging.moved + Math.abs(delta) };
    spin += delta * 0.012;
    speed = delta * 0.35;
  };
  const up = () => {
    if (dragging && dragging.moved < 6 && performance.now() - dragging.at < 400) speed = 15;
    dragging = null;
  };
  host.addEventListener("pointerdown", down);
  window.addEventListener("pointermove", move, { passive: true });
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  const sizes = new ResizeObserver(resize);
  sizes.observe(host);
  resize();

  let frame = 0;
  let clock = 0;
  let last = 0;
  let shown = false;
  const draw = (now: number) => {
    frame = requestAnimationFrame(draw);
    const step = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    last = now;
    clock += step;
    leaves.forEach(({ mesh, x, y, from }, index) => {
      const t = Math.min(1, Math.max(0, (clock - index * 0.16) / 1.1));
      const near = backOut(t);
      mesh.position.set(x + from * (1 - near), y + Math.sin(clock * 1.3 + index) * 0.05, Math.sin(clock * 1.1 + index * 2) * 0.16);
      mesh.rotation.x = (1 - t) * 4;
    });
    // Le ressort ramène toujours le logo de face : il reste lisible.
    if (!dragging) {
      spin += speed * step;
      speed *= Math.exp(-1.6 * step);
      const rest = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
      if (Math.abs(speed) < 3) spin += (rest - spin) * Math.min(1, step * 2.4);
    }
    logo.rotation.set(Math.sin(clock * 0.8) * 0.12 - 0.08, spin + Math.sin(clock * 0.6) * 0.5, 0);
    const grow = Math.min(1, Math.max(0, (clock - 0.7) / 0.9));
    coins.forEach(({ coin, turn, lift }, index) => {
      const angle = turn + clock * 0.55 + spin * 0.5;
      coin.position.set(Math.cos(angle) * 3.2, lift + Math.sin(angle) * 0.75 + Math.sin(clock * 1.7 + index) * 0.12, Math.sin(angle) * 2.5);
      coin.rotation.set(0.2, clock * 1.8 + index, 0.15);
      coin.scale.setScalar(Math.max(0.001, backOut(grow)));
    });
    stars.rotation.y = clock * 0.05;
    renderer.render(scene, camera);
    if (!shown) { shown = true; onReady(); }
  };
  let visible = false;
  const wake = () => {
    cancelAnimationFrame(frame);
    last = 0;
    if (visible && !document.hidden) frame = requestAnimationFrame(draw);
  };
  const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake(); });
  watch.observe(host);
  document.addEventListener("visibilitychange", wake);
  host.appendChild(renderer.domElement);

  return () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    sizes.disconnect();
    document.removeEventListener("visibilitychange", wake);
    host.removeEventListener("pointerdown", down);
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", up);
    trash.forEach((item) => item.dispose());
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
