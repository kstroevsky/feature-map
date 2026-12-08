import assert from "node:assert/strict";

export async function measurePan(page) {
  const canvas = await page.eval(`(() => {
      const canvas = [...document.querySelectorAll("canvas")].find(node => node.clientWidth > 200 && node.clientHeight > 160);
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const camera = FeatureMapPanel.ws.graph.getCanvas().getCamera();
      return {
        x: rect.x + rect.width * 0.6,
        y: rect.y + rect.height * 0.6,
        camera: {
          position: Array.from(camera.getPosition()),
          focalPoint: Array.from(camera.getFocalPoint()),
          zoom: camera.getZoom()
        }
      };
    })()`);
  assert.ok(
    canvas,
    "the Workspace graph canvas should exist for pan measurement",
  );
  await page.eval(`(() => {
      window.phase0Frames = [];
      window.phase0PanActive = true;
      function frame(time) {
        window.phase0Frames.push(time);
        if (window.phase0PanActive) requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })()`);
  await page.mouse("down", canvas.x, canvas.y);
  for (let point = 1; point <= 24; point++) {
    await page.mouse("move", canvas.x + point * 2, canvas.y + point);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await page.mouse("up", canvas.x + 48, canvas.y + 24);
  return page.eval(`(() => {
      window.phase0PanActive = false;
      const frames = window.phase0Frames;
      const frameCount = frames.length;
      const elapsedMs = frameCount > 1 ? frames[frameCount - 1] - frames[0] : 0;
      const beforeCamera = ${JSON.stringify(canvas.camera)};
      const camera = FeatureMapPanel.ws.graph.getCanvas().getCamera();
      const afterCamera = {
        position: Array.from(camera.getPosition()),
        focalPoint: Array.from(camera.getFocalPoint()),
        zoom: camera.getZoom()
      };
      const cameraMoved = beforeCamera.position.some((value, index) => Math.abs(value - afterCamera.position[index]) > 0.001)
        || beforeCamera.focalPoint.some((value, index) => Math.abs(value - afterCamera.focalPoint[index]) > 0.001);
      return {
        frameCount,
        elapsedMs,
        panFramesPerSecond: elapsedMs > 0 ? +(1000 * (frameCount - 1) / elapsedMs).toFixed(1) : null,
        cameraMoved,
        beforeCamera,
        afterCamera
      };
    })()`);
}
